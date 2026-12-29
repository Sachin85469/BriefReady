/**
 * Pure, zero-mutation S4 One-Reply Comparison module.
 *
 * Compares a single client reply against the proper baseline snapshot
 * (`sent_snapshot` -> `last_copy` -> `no_previous_copy`) without ever inferring
 * sent status or letting unsent draft edits overwrite `sentSnapshot` values.
 *
 * Every Evidence produced here strictly satisfies:
 *   reply.originalText.slice(evidence.start, evidence.end) === evidence.quote
 *
 * ID safety for Khushi's `SUBMIT_REPLY` reducer:
 * - `result.clauses` contains ONLY the reply's new clauses.
 * - `result.findings` contains ONLY genuinely NEW reply findings with globally
 *   unique `findingId`s that never collide with `currentProject.findings`.
 * - Conflicts and revisions against existing findings are reported in
 *   `result.changes` (with `linkedFindingId`), `result.updatedFindings`, and
 *   `result.invalidatedFindingIds`.
 */

import {
  MAX_REQUEST_LENGTH,
  type Clause,
  type Evidence,
  type Finding,
  type FindingKind,
  type OpenDecision,
  type OwnerParty,
  type Project,
  type ReleaseScope,
  type ReplyChangeItem,
  type Snapshot,
  type Source,
} from '../contracts';
import type { QuestionField } from '../questions/questionBank';
import { canonicalizeAccessTerm } from './extractors';
import {
  QUANTITY_TOKEN_PATTERN_STR,
  extractQuantityTokens,
  hasQuantityDifference,
  parseQuantityNumber,
} from './quantity';
import { createEvidenceFromRange, indexSource } from './sourceIndex';
import {
  ALLOWED_CHECKS,
  canonicalizeFieldName,
  isQuestionField,
  type BaselineKind,
  type ReplyComparisonResult,
} from './types';

const MAX_DECISION_ID_LENGTH = 200;
const LICENCES_DECISION_PREFIX = 'd-licences-';

function shortHashHex(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function clampLicencesFallbackDecisionId(priorDecisionId: string): string {
  const raw = `${LICENCES_DECISION_PREFIX}${priorDecisionId}`;
  if (raw.length <= MAX_DECISION_ID_LENGTH) {
    return raw;
  }
  const suffix = `-${shortHashHex(priorDecisionId)}`;
  let cut =
    MAX_DECISION_ID_LENGTH - LICENCES_DECISION_PREFIX.length - suffix.length;
  if (
    cut > 0 &&
    cut < priorDecisionId.length &&
    priorDecisionId.charCodeAt(cut - 1) >= 0xd800 &&
    priorDecisionId.charCodeAt(cut - 1) <= 0xdbff &&
    priorDecisionId.charCodeAt(cut) >= 0xdc00 &&
    priorDecisionId.charCodeAt(cut) <= 0xdfff
  ) {
    cut -= 1;
  }
  return `${LICENCES_DECISION_PREFIX}${priorDecisionId.slice(0, cut)}${suffix}`;
}

const LAST_COPY_WARNING =
  'No brief has been marked sent yet. Comparing against your last copied brief — confirm which version the client actually received.';

const NO_PREVIOUS_COPY_WARNING =
  'No previous copy or sent brief exists. Comparing against the current draft only — confirm the baseline before resolving changes.';

const BARE_ACK_PATTERN =
  /^(?:ok|okay|sure|yes|sounds\s+good|thanks|thank\s+you|agreed|got\s+it|fine|alright|great)[.!,;\s]*$/i;

const MULTI_CLAUSE_GREETING_PATTERN =
  /^\s*(?:hi|hello|hey|dear|good\s+(?:morning|afternoon|evening)|thanks?|thank\s+you|regards|best(?:\s+regards)?|cheers|sincerely|ok(?:ay)?|got\s+it|noted|sure|sounds\s+good)(?:[\s,!.]*(?:team|all|everyone|there|again|so\s+much|a\s+lot))?[\s,!.]*$/i;

const NEGATION_PATTERN =
  /\b(?:still\s+)?no\b|\bwithout\b|\bexclude\b|\bskip\b|\bomit\b|\bdon['\u2019]?t\s+(?:include|add|build|need|want)\b|\bdo\s+not\s+(?:include|add|build|need|want)\b|\bnot\s+(?:at|for)\s+launch\b/i;

const NON_SCOPE_NEGATION_FILTER_PATTERN =
  /\b(?:no\s+(?:problem|worries|rush|doubt|issues?|hurry)|not\s+only)\b/gi;

const TENTATIVE_PATTERN =
  /\b(?:maybe|possibly|might|perhaps|could\s+add|nice\s+to\s+have|if\s+we\s+have\s+(?:time|budget))\b/i;

const LATER_RELEASE_PATTERN =
  /\b(?:later|phase\s*2|v2|version\s*2|future|eventually|next\s+phase|after\s+launch|post[\s-]?launch)\b/i;

const LAUNCH_RELEASE_PATTERN =
  /\b(?:at\s+launch|for\s+launch|for\s+the\s+launch|in\s+v1|go\s+live|launch\s+version|launch|v1|mvp|initial\s+release|first\s+release)\b/i;

const CONDITION_PATTERN =
  /\b(only\s+if\s+[^,.;!?]+|unless\s+[^,.;!?]+|subject\s+to\s+[^,.;!?]+|pending\s+approval(?:\s+from\s+[^,.;!?]+)?|depending\s+on\s+[^,.;!?]+|provided\s+(?:that\s+)?[^,.;!?]+|if\s+(?:(?:finance|management|legal|the\s+client|the\s+team|the\s+board|leadership|we|they)\s+)?(?:approves?|approved|confirms?|confirmed|agrees?|delayed|needed|required|budget\s+is\s+approved|possible))\b/i;

const ORDER_SCOPE_PATTERN =
  /\b(?:see|view|check|review|track|show|browse|access)\s+(?:their\s+|past\s+|previous\s+|old\s+|customer\s+)?(?:orders?|order\s+history|past\s+purchases?|purchase\s+history)\b|\border\s+history\b|\bpast\s+purchases?\b/i;

const CLIENT_SUPPLY_PATTERN = new RegExp(
  `\\b(?:we|i|client|clients|they|our\\s+team|(?:the|our)\\s+photographer)(?:['\u2019]ll|['\u2019]re\\s+going\\s+to|\\s+(?:will|shall|can|should|are\\s+going\\s+to|need(?:s)?\\s+to|want(?:s)?\\s+to|plan(?:s)?\\s+to|intend(?:s)?\\s+to))?\\s+(?:also\\s+)?(?:send|supply|supplies|provide|provides|share|shares|deliver|delivers|furnish|furnishes|give|gives)(?:\\s+over)?\\s+(?:the\\s+|all\\s+|our\\s+|some\\s+|final\\s+|updated\\s+)?(?:(${QUANTITY_TOKEN_PATTERN_STR})\\s+)?(?:new\\s+|custom\\s+|hero\\s+|additional\\s+)?(product\\s+shots?|product\\s+photos?|product\\s+images?|stock\\s+photos?|stock\\s+images?|banner\\s+images?|banners?|hero\\s+images?|photos?|images?|pictures?|recipes?|copy|text|content|assets?)\\b`,
  'gi',
);

const FREELANCER_ASSET_SOURCING_PATTERN = new RegExp(
  `\\b(?:please\\s+)?(?:also\\s+)?(?:find|source|create|design|supply|provide|add|include|make|need|want|get|change\\s+(?:it\\s+)?to)\\s+(?:us\\s+|it\\s+)?(?:another\\s+|more\\s+)?(${QUANTITY_TOKEN_PATTERN_STR})\\s+(?:new\\s+|custom\\s+|hero\\s+|additional\\s+)?(banner\\s+images?|banners?|hero\\s+images?|stock\\s+photos?|stock\\s+images?|images?|photos?)\\b`,
  'gi',
);

const CLIENT_GOVERNED_VERB_START_PATTERN =
  /^(?:please\s+)?(?:also\s+)?(?:supply|provide|send|share|deliver|give|include|includes|feature|features|require|requires|need|want|has)\b/i;

const CLIENT_SUBJECT_TAIL_PATTERN =
  /\b(?:we|i|client|clients|they|our\s+team|(?:the|our)\s+photographer)(?:['\u2019]ll|['\u2019]re\s+going\s+to|\s+(?:will|shall|can|should|are\s+going\s+to|need(?:s)?\s+to|want(?:s)?\s+to|plan(?:s)?\s+to|intend(?:s)?\s+to))?\s+(?:also\s+)?$/i;

const ACCESS_TERM_GLOBAL_PATTERN =
  /(?<![\p{L}\p{N}])(?:log[\s-]?ins?|logged[\s-]?in|sign[\s-]?ins?|signed[\s-]?in|signing[\s-]?in|(?<!\b(?:bank|into|on)\s+)(?:(?:user|customer|buyer|member)\s+)?accounts?(?!\s+(?:manager|rep|representative|executive|team|number|details)\b))(?![\p{L}\p{N}])/giu;

const REVISION_CUE_PATTERN =
  /\b(?:actually|instead|make\s+(?:it|that)|change\s+(?:it\s+)?to|bump\s+(?:it\s+)?to|increase\s+(?:it\s+)?to|decrease\s+(?:it\s+)?to|update\s+(?:it\s+)?to|now\s+need|we\s+need)\b/i;

const BARE_REVISION_CUE_PATTERN = /^\s*(?:actually|instead)\s*$/i;

const EXPLICIT_IMAGE_NOUN_PATTERN =
  /\b(?:banner\s+images?|banners?|hero\s+images?|stock\s+photos?|stock\s+images?|images?|photos?)\b/i;

const NON_IMAGE_UNIT_PATTERN =
  /\b(?:pages?|revisions?|rounds?|edits?|days?|weeks?|months?|years?|hours?|minutes?|dollars?|rupees?|pounds?|euros?|inr|usd|gbp|eur)\b/i;

const CURRENCY_HINT_PATTERN =
  /(?:₹|\$|£|€|\bRs\.?|\bINR|\bUSD|\bGBP|\bEUR)\s*\d|\b\d+(?:,\d{2,3})*(?:\.\d+)?\s*k\b|\b(?:budget|fee|cost|spend|quote|rate)\b/i;

const COUNTABLE_DELIVERABLE_VALUE_PATTERN = new RegExp(
  `^\\s*${QUANTITY_TOKEN_PATTERN_STR}\\s+(?:pages?|banners?|banner\\s+images?|images?|photos?|revisions?|rounds?|edits?|screens?|templates?|sections?|products?)\\b`,
  'i',
);

const EXPLICIT_DATE_PATTERNS: readonly RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}\b/i,
  /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s*,?\s*\d{4})?\b/i,
  /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,?\s*\d{4})?\b/i,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/,
];

const RELATIVE_DATE_PATTERN =
  /\b(?:(?:by|on|this|next)\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|next\s+week|next\s+month|end\s+of\s+(?:the\s+)?(?:month|week)|this\s+weekend|this\s+week|tomorrow|later\s+this\s+month|next\s+quarter|in\s+a\s+few\s+(?:days|weeks))\b/i;

const VAGUE_URGENCY_PATTERN =
  /\b(?:as\s+soon\s+as\s+possible|quickly|asap|soon|urgently|urgent|right\s+away|immediately)\b/i;

const VERSION_OR_DATE_STRIP_PATTERNS: readonly RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}\b/gi,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/gi,
  /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s*,?\s*\d{4})?\b/gi,
  /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,?\s*\d{4})?\b/gi,
  /\b(?:phase|version|v)\s*\d+\b/gi,
];

/**
 * Returns true if the entire reply text is a bare acknowledgement such as
 * "OK", "ok.", "Sounds good!", "Thanks", or "Sure" with optional trailing
 * punctuation and whitespace. Returns false for empty input or replies that
 * contain substantive instructions (e.g., "OK, let's add login").
 */
export function isBareAcknowledgement(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return false;
  }
  return BARE_ACK_PATTERN.test(trimmed);
}

function resolveBaseline(
  sentSnapshot: Snapshot | null,
  currentProject: Project,
): { readonly baselineKind: BaselineKind; readonly baselineWarning: string | null } {
  if (sentSnapshot !== null) {
    return { baselineKind: 'sent_snapshot', baselineWarning: null };
  }
  if (currentProject.lastCopy !== null) {
    return { baselineKind: 'last_copy', baselineWarning: LAST_COPY_WARNING };
  }
  return {
    baselineKind: 'no_previous_copy',
    baselineWarning: NO_PREVIOUS_COPY_WARNING,
  };
}

function lookupSentValue(
  sentSnapshot: Snapshot | null,
  finding: Finding | undefined,
): string | null {
  if (sentSnapshot === null || finding === undefined) {
    return null;
  }
  const values = sentSnapshot.reviewedFieldValues;
  const byId = values[finding.findingId];
  if (byId !== undefined) {
    return byId;
  }
  const byField = values[finding.field];
  if (byField !== undefined) {
    return byField;
  }
  const canonicalField = canonicalizeFieldName(finding.field);
  const byCanonical = values[canonicalField];
  if (byCanonical !== undefined) {
    return byCanonical;
  }
  const bySubject = values[finding.subject];
  if (bySubject !== undefined) {
    return bySubject;
  }

  const fieldLower = finding.field.trim().toLowerCase();
  const canonicalLower = canonicalField.toLowerCase();
  const subjectLower = finding.subject.trim().toLowerCase();

  for (const [key, val] of Object.entries(values)) {
    const keyLower = key.trim().toLowerCase();
    if (
      keyLower === fieldLower ||
      keyLower === canonicalLower ||
      keyLower === subjectLower
    ) {
      return val;
    }
  }

  if (isQuestionField(canonicalField)) {
    for (const [key, val] of Object.entries(values)) {
      if (canonicalizeFieldName(key) === canonicalField) {
        return val;
      }
    }
  }

  return null;
}

/**
 * Canonical quantity parser for reply comparison. Strips ISO/calendar dates and
 * version markers before delegating to `./quantity`'s `parseQuantityNumber` so
 * document order, decimals, Indian lakh/crore grouping, em-dash compounds, and
 * non-summing semantics stay unified across the analysis layer.
 */
export function parseReplyQuantity(raw: string): number | null {
  if (raw.trim().length === 0) {
    return null;
  }
  return parseQuantityNumber(stripDatesAndVersions(raw));
}

function slugifyIdPart(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'item';
}

function hasReplyAccessTerm(text: string): boolean {
  if (text.trim().length === 0) {
    return false;
  }
  if (canonicalizeAccessTerm(text)) {
    return true;
  }
  ACCESS_TERM_GLOBAL_PATTERN.lastIndex = 0;
  return ACCESS_TERM_GLOBAL_PATTERN.test(text);
}

function detectRelease(text: string): ReleaseScope {
  if (LATER_RELEASE_PATTERN.test(text)) {
    return 'later';
  }
  if (LAUNCH_RELEASE_PATTERN.test(text)) {
    return 'launch';
  }
  return 'unknown';
}

function extractCondition(text: string): string | null {
  const match = CONDITION_PATTERN.exec(text);
  if (match !== null && match[1] !== undefined) {
    return match[1].trim().replace(/[.,;!?]+$/, '');
  }
  return null;
}

function extractTentativeCondition(text: string): string {
  const tentMatch = TENTATIVE_PATTERN.exec(text);
  const laterMatch = LATER_RELEASE_PATTERN.exec(text);
  if (tentMatch !== null && laterMatch !== null) {
    return `${tentMatch[0].toLowerCase()} ${laterMatch[0].toLowerCase()}`;
  }
  if (tentMatch !== null) {
    return tentMatch[0].toLowerCase();
  }
  if (laterMatch !== null) {
    return laterMatch[0].toLowerCase();
  }
  return 'tentative future scope';
}

function capitalizeFirst(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return trimmed;
  }
  return trimmed[0]!.toUpperCase() + trimmed.slice(1);
}

function canonicalizeAssetSubject(rawNoun: string): string {
  const lower = rawNoun.trim().toLowerCase();
  if (/^product\s+(?:shots?|photos?|images?)$/.test(lower)) {
    return 'Product shots';
  }
  if (/^stock\s+(?:photos?|images?)$/.test(lower)) {
    return 'Stock images';
  }
  if (/^banners?(?:\s+images?)?$/.test(lower)) {
    return 'Banner images';
  }
  if (/^hero\s+images?$/.test(lower)) {
    return 'Hero images';
  }
  if (/^recipes?$/.test(lower)) {
    return 'Client recipes';
  }
  if (/^(?:copy|text|content)$/.test(lower)) {
    return 'Final copy';
  }
  if (/^(?:photos?|photography|pictures?|images?)$/.test(lower)) {
    return 'Client photos';
  }
  return capitalizeFirst(lower);
}

interface SubClauseSpan {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

function stripNonScopeNegations(text: string): string {
  return text.replace(NON_SCOPE_NEGATION_FILTER_PATTERN, ' ');
}

function hasLocalNegation(text: string): boolean {
  return NEGATION_PATTERN.test(stripNonScopeNegations(text));
}

function splitSubClauses(text: string): readonly SubClauseSpan[] {
  // Do not split on numeric grouping commas (e.g. "50,000", "10,00,000").
  const separator = /(?<!\d),|,(?!\d)|;|\b(?:but|however|while|whereas)\b/gi;
  const spans: SubClauseSpan[] = [];
  let cursor = 0;
  let m: RegExpExecArray | null;
  while ((m = separator.exec(text)) !== null) {
    if (m.index > cursor) {
      const raw = text.slice(cursor, m.index);
      if (raw.trim().length > 0) {
        spans.push({ start: cursor, end: m.index, text: raw });
      }
    }
    cursor = m.index + m[0].length;
  }
  if (cursor < text.length) {
    const raw = text.slice(cursor);
    if (raw.trim().length > 0) {
      spans.push({ start: cursor, end: text.length, text: raw });
    }
  }
  return spans;
}

function findSubClauseForRange(
  subClauses: readonly SubClauseSpan[],
  start: number,
  end: number,
): SubClauseSpan | undefined {
  return (
    subClauses.find((sc) => sc.start <= start && end <= sc.end) ??
    subClauses.find((sc) => sc.start < end && start < sc.end)
  );
}

function findLaunchAccessExclusion(project: Project): Finding | undefined {
  return project.findings.find(
    (f) =>
      f.kind === 'exclusion' &&
      f.release !== 'later' &&
      (f.field === 'accessTiming' ||
        canonicalizeFieldName(f.field) === 'accessTiming' ||
        canonicalizeAccessTerm(f.subject) ||
        canonicalizeAccessTerm(f.value)),
  );
}

function isBannerLikeFinding(f: Finding): boolean {
  const unitLower = f.unit?.trim().toLowerCase() ?? '';
  return (
    unitLower === 'banners' ||
    unitLower === 'banner' ||
    /\bbanners?\b/i.test(f.subject) ||
    /\bbanners?\b/i.test(f.value)
  );
}

function isImageDeliverableFinding(f: Finding): boolean {
  const unitLower = f.unit?.trim().toLowerCase() ?? '';
  const fieldCanonical = canonicalizeFieldName(f.field);
  return (
    f.kind === 'deliverable' &&
    f.evidenceStatus !== 'Missing' &&
    (unitLower === 'banners' ||
      unitLower === 'banner' ||
      unitLower === 'images' ||
      unitLower === 'image' ||
      unitLower === 'photos' ||
      unitLower === 'photo' ||
      fieldCanonical === 'imageCount')
  );
}

function isCountableDeliverableFinding(
  f: Finding,
  project: Project,
  countableIdsHint?: ReadonlySet<string>,
): boolean {
  if (f.kind !== 'deliverable' || f.evidenceStatus === 'Missing') {
    return false;
  }
  if (parseQuantityNumber(f.value) === null) {
    return false;
  }
  const hasUnit = f.unit !== null && f.unit.trim().length > 0;
  const fieldCanonical = canonicalizeFieldName(f.field);
  if (hasUnit || fieldCanonical === 'imageCount') {
    return true;
  }
  const deps = project.decisions[f.findingId]?.dependencyIds ?? [];
  if (
    countableIdsHint !== undefined &&
    deps.some((depId) => countableIdsHint.has(depId))
  ) {
    return false;
  }
  return COUNTABLE_DELIVERABLE_VALUE_PATTERN.test(f.value);
}

function findDistinctCountableDeliverables(project: Project): Finding[] {
  const primaryIds = new Set<string>();
  for (const f of project.findings) {
    if (f.kind !== 'deliverable' || f.evidenceStatus === 'Missing') {
      continue;
    }
    const hasUnit = f.unit !== null && f.unit.trim().length > 0;
    const fieldCanonical = canonicalizeFieldName(f.field);
    if ((hasUnit || fieldCanonical === 'imageCount') && parseQuantityNumber(f.value) !== null) {
      primaryIds.add(f.findingId);
    }
  }
  return project.findings.filter((f) =>
    isCountableDeliverableFinding(f, project, primaryIds),
  );
}

function isMissingOpenDecision(d: OpenDecision, project: Project): boolean {
  if (d.hasConflict) {
    return false;
  }
  if (d.affectedFindingIds.length === 0) {
    return true;
  }
  return d.affectedFindingIds.every((id) => {
    const f = project.findings.find((item) => item.findingId === id);
    return f !== undefined && f.evidenceStatus === 'Missing';
  });
}

function hasConfirmedLicenceFinding(project: Project): boolean {
  return project.findings.some(
    (f) =>
      canonicalizeFieldName(f.field) === 'licences' &&
      f.evidenceStatus === 'Confirmed',
  );
}

function findExistingBannerOrImageDeliverable(
  project: Project,
  preferBanner: boolean,
): Finding | undefined {
  const candidates = project.findings.filter(isImageDeliverableFinding);
  if (candidates.length === 0) {
    return undefined;
  }

  const scored = candidates.map((f) => {
    let score = 0;
    if (preferBanner && isBannerLikeFinding(f)) {
      score += 4;
    } else if (!preferBanner && isBannerLikeFinding(f)) {
      score += 1;
    }
    if (project.decisions[f.findingId]?.acceptState === 'Accepted') {
      score += 2;
    }
    if (f.evidenceStatus === 'Confirmed') {
      score += 1;
    }
    return { finding: f, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.finding;
}

function findUnresolvedImageFinding(project: Project): Finding | undefined {
  return project.findings.find((f) => {
    const fieldCanonical = canonicalizeFieldName(f.field);
    return (
      (fieldCanonical === 'images' || fieldCanonical === 'imageSupply') &&
      (f.evidenceStatus === 'Missing' || f.evidenceStatus === 'Unclear')
    );
  });
}

function findExistingLaunchDateFinding(project: Project): Finding | undefined {
  return project.findings.find(
    (f) => f.kind === 'date' || canonicalizeFieldName(f.field) === 'launchDate',
  );
}

function collectTransitivelyInvalidatedIds(
  rootIds: readonly string[],
  project: Project,
): readonly string[] {
  if (rootIds.length === 0) {
    return [];
  }
  const validFindingIds = new Set(project.findings.map((f) => f.findingId));
  const dependentsByUpstream = new Map<string, string[]>();

  for (const [decisionFindingId, decision] of Object.entries(project.decisions)) {
    if (!validFindingIds.has(decisionFindingId)) {
      continue;
    }
    for (const upstreamId of decision.dependencyIds) {
      const list = dependentsByUpstream.get(upstreamId);
      if (list !== undefined) {
        list.push(decisionFindingId);
      } else {
        dependentsByUpstream.set(upstreamId, [decisionFindingId]);
      }
    }
  }

  const visited = new Set<string>();
  const invalidated: string[] = [];
  const queue: string[] = [];

  for (const rootId of rootIds) {
    if (!visited.has(rootId)) {
      visited.add(rootId);
      invalidated.push(rootId);
      queue.push(rootId);
    }
  }

  while (queue.length > 0) {
    const currentId = queue.shift();
    if (currentId === undefined) {
      continue;
    }
    const dependents = dependentsByUpstream.get(currentId);
    if (dependents === undefined) {
      continue;
    }
    for (const depId of dependents) {
      if (!visited.has(depId)) {
        visited.add(depId);
        invalidated.push(depId);
        queue.push(depId);
      }
    }
  }

  return invalidated;
}

function stripDatesAndVersions(text: string): string {
  let cleaned = text;
  for (const pattern of VERSION_OR_DATE_STRIP_PATTERNS) {
    cleaned = cleaned.replace(pattern, ' ');
  }
  return cleaned;
}

function makeSubEvidence(
  reply: Source,
  clause: Clause,
  relStart: number,
  relEnd: number,
): Evidence | null {
  return createEvidenceFromRange(
    reply,
    clause,
    clause.start + relStart,
    clause.start + relEnd,
  );
}

function makeClauseEvidence(reply: Source, clause: Clause): Evidence | null {
  return createEvidenceFromRange(reply, clause, clause.start, clause.end);
}

/**
 * Pure, deterministic S4 reply comparator. Never mutates `sentSnapshot`,
 * `currentProject`, or `reply`.
 */
export function compareReply(params: {
  readonly sentSnapshot: Project['sentCopy'];
  readonly currentProject: Project;
  readonly reply: Source;
}): ReplyComparisonResult {
  const { sentSnapshot, currentProject, reply } = params;
  const { baselineKind, baselineWarning } = resolveBaseline(
    sentSnapshot,
    currentProject,
  );

  const allExistingFindingIds = currentProject.findings.map((f) => f.findingId);

  // Empty or oversized reply guard
  if (
    reply.originalText.trim().length === 0 ||
    reply.originalText.length > MAX_REQUEST_LENGTH
  ) {
    return {
      baselineKind,
      baselineWarning,
      clauses: [],
      changes: [],
      findings: [],
      updatedFindings: [],
      openDecisions: [],
      invalidatedFindingIds: [],
      preservedFindingIds: allExistingFindingIds,
      checksExecuted: [...ALLOWED_CHECKS],
      isBareAcknowledgement: false,
    };
  }

  const { clauses } = indexSource(reply);

  // Bare acknowledgement guard (DEV-08 / AT10)
  if (isBareAcknowledgement(reply.originalText)) {
    const trimmed = reply.originalText.trim();
    const ackStart = reply.originalText.indexOf(trimmed);
    const ackEnd = ackStart + trimmed.length;
    const firstClause = clauses[0];
    const ackEvidence: Evidence | null =
      firstClause !== undefined
        ? createEvidenceFromRange(reply, firstClause, ackStart, ackEnd)
        : null;

    const ackChange: ReplyChangeItem = {
      changeId: `chg-${reply.sourceId}-rev${reply.sourceRevision}-ack-1`,
      field: 'scope',
      subject: 'Client acknowledgement',
      kind: 'unresolved',
      sentValue: null,
      currentDraftValue: 'Open decisions remain pending',
      replyQuote: trimmed,
      evidence: ackEvidence,
      linkedFindingId: null,
      resolution: 'open',
    };

    return {
      baselineKind,
      baselineWarning,
      clauses,
      changes: [ackChange],
      findings: [],
      updatedFindings: [],
      openDecisions: [...currentProject.openDecisions],
      invalidatedFindingIds: [],
      preservedFindingIds: allExistingFindingIds,
      checksExecuted: [...ALLOWED_CHECKS],
      isBareAcknowledgement: true,
    };
  }

  const existingFindingIdSet = new Set<string>(allExistingFindingIds);
  const existingDecisionIdSet = new Set<string>(
    currentProject.openDecisions.map((d) => d.decisionId),
  );
  const existingFindingRevisionById = new Map<string, number>(
    currentProject.findings.map((f) => [f.findingId, f.findingRevision]),
  );

  const newFindings: Finding[] = [];
  const updatedFindings: Finding[] = [];
  const updatedFindingIds = new Set<string>();
  const changes: ReplyChangeItem[] = [];
  const newOpenDecisions: OpenDecision[] = [];
  const rootInvalidatedIds: string[] = [];
  const supersededDecisionIds = new Set<string>();
  const emittedDecisionIds = new Set<string>();
  const extraRetainedDecisions: OpenDecision[] = [];
  let emittedLicencesFallback = false;

  let findingSeq = 0;
  let changeSeq = 0;

  const nextFindingId = (): string => {
    let candidate: string;
    do {
      findingSeq += 1;
      candidate = `F-reply-${reply.sourceId}-rev${reply.sourceRevision}-${findingSeq}`;
    } while (existingFindingIdSet.has(candidate));
    existingFindingIdSet.add(candidate);
    return candidate;
  };

  const nextChangeId = (): string => {
    changeSeq += 1;
    return `chg-${reply.sourceId}-rev${reply.sourceRevision}-${changeSeq}`;
  };

  const nextDecisionId = (
    field: QuestionField,
    subject: string,
    release: ReleaseScope,
    affectedFindingIds: readonly string[],
  ): string => {
    const reusablePrior = currentProject.openDecisions.find(
      (d) =>
        !emittedDecisionIds.has(d.decisionId) &&
        d.field === field &&
        ((d.subject === subject && d.release === release) ||
          d.affectedFindingIds.some((id) => affectedFindingIds.includes(id))),
    );
    if (reusablePrior !== undefined) {
      emittedDecisionIds.add(reusablePrior.decisionId);
      supersededDecisionIds.add(reusablePrior.decisionId);
      return reusablePrior.decisionId;
    }

    const base = `d-reply-${reply.sourceId}-${slugifyIdPart(field)}-${slugifyIdPart(subject)}-${slugifyIdPart(release)}`;
    let candidate = base;
    let suffix = 1;
    while (
      existingDecisionIdSet.has(candidate) ||
      emittedDecisionIds.has(candidate)
    ) {
      suffix += 1;
      candidate = `${base}-${suffix}`;
    }
    existingDecisionIdSet.add(candidate);
    emittedDecisionIds.add(candidate);
    return candidate;
  };

  const markSupersededDecisionsByField = (
    field: QuestionField,
    options?: { readonly onlyMissing?: boolean },
  ): readonly OpenDecision[] => {
    const matched: OpenDecision[] = [];
    for (const d of currentProject.openDecisions) {
      if (d.field !== field) {
        continue;
      }
      if (options?.onlyMissing && !isMissingOpenDecision(d, currentProject)) {
        continue;
      }
      supersededDecisionIds.add(d.decisionId);
      matched.push(d);
    }
    return matched;
  };

  const emitNewFinding = (input: {
    field: string;
    subject: string;
    kind: FindingKind;
    value: string;
    unit?: string | null;
    owner: OwnerParty;
    release: ReleaseScope;
    condition?: string | null;
    evidenceStatus: Finding['evidenceStatus'];
    evidence: readonly Evidence[];
    priorSupportedValue?: string | null;
  }): Finding => {
    const finding: Finding = {
      findingId: nextFindingId(),
      findingRevision: 1,
      field: input.field,
      subject: input.subject,
      kind: input.kind,
      value: input.value,
      unit: input.unit ?? null,
      owner: input.owner,
      release: input.release,
      condition: input.condition ?? null,
      evidenceStatus: input.evidenceStatus,
      evidence: input.evidenceStatus === 'Missing' ? [] : input.evidence,
      priorSupportedValue: input.priorSupportedValue ?? null,
    };
    newFindings.push(finding);
    return finding;
  };

  const emitChange = (input: {
    field: string;
    subject: string;
    kind: ReplyChangeItem['kind'];
    sentValue: string | null;
    currentDraftValue: string | null;
    replyQuote: string | null;
    evidence: Evidence | null;
    linkedFindingId: string | null;
    resolution?: ReplyChangeItem['resolution'];
  }): ReplyChangeItem => {
    const item: ReplyChangeItem = {
      changeId: nextChangeId(),
      field: input.field,
      subject: input.subject,
      kind: input.kind,
      sentValue: input.sentValue,
      currentDraftValue: input.currentDraftValue,
      replyQuote: input.replyQuote,
      evidence: input.evidence,
      linkedFindingId: input.linkedFindingId,
      resolution: input.resolution ?? 'open',
    };
    changes.push(item);
    return item;
  };

  const emitOpenDecision = (input: {
    field: QuestionField;
    subject: string;
    release: ReleaseScope;
    hasConflict: boolean;
    possibleFeeChange: boolean;
    affectedFindingIds: readonly string[];
    affectedFindingRevisions: Readonly<Record<string, number>>;
    sourceOrder: number | null;
  }): OpenDecision => {
    const decision: OpenDecision = {
      decisionId: nextDecisionId(
        input.field,
        input.subject,
        input.release,
        input.affectedFindingIds,
      ),
      affectedFindingIds: input.affectedFindingIds,
      affectedFindingRevisions: input.affectedFindingRevisions,
      field: input.field,
      subject: input.subject,
      release: input.release,
      hasConflict: input.hasConflict,
      possibleFeeChange: input.possibleFeeChange,
      sourceOrder: input.sourceOrder,
    };
    newOpenDecisions.push(decision);
    return decision;
  };

  const applyQuantityRevision = (params2: {
    existing: Finding;
    newQty: number;
    clauseEv: Evidence;
    sourceOrder: number;
  }): void => {
    const { existing, newQty, clauseEv, sourceOrder } = params2;
    if (updatedFindingIds.has(existing.findingId)) {
      return;
    }
    const unitLabel = existing.unit ?? 'banners';
    const sentValue = lookupSentValue(sentSnapshot, existing);
    const priorSupportedValue =
      existing.priorSupportedValue ?? sentValue ?? existing.value;
    const nextRevision = existing.findingRevision + 1;

    const updated: Finding = {
      findingId: existing.findingId,
      findingRevision: nextRevision,
      field: existing.field,
      subject: existing.subject,
      kind: existing.kind,
      value: `${newQty} ${unitLabel} requested (pending confirmation)`,
      unit: existing.unit,
      owner: existing.owner,
      release: existing.release,
      condition: existing.condition,
      evidenceStatus: 'Unclear',
      evidence: [...existing.evidence, clauseEv],
      priorSupportedValue,
    };

    updatedFindings.push(updated);
    updatedFindingIds.add(existing.findingId);
    rootInvalidatedIds.push(existing.findingId);

    const affectedForDecision = collectTransitivelyInvalidatedIds(
      [existing.findingId],
      currentProject,
    );
    const affectedRevisions: Record<string, number> = {};
    for (const id of affectedForDecision) {
      affectedRevisions[id] =
        id === existing.findingId
          ? nextRevision
          : (existingFindingRevisionById.get(id) ?? 1);
    }

    emitChange({
      field: 'imageCount',
      subject: existing.subject,
      kind: 'changed',
      sentValue,
      currentDraftValue: existing.value,
      replyQuote: clauseEv.quote,
      evidence: clauseEv,
      linkedFindingId: existing.findingId,
      resolution: 'open',
    });

    markSupersededDecisionsByField('imageCount');
    emitOpenDecision({
      field: 'imageCount',
      subject: existing.subject,
      release: existing.release,
      hasConflict: true,
      possibleFeeChange: true,
      affectedFindingIds: affectedForDecision,
      affectedFindingRevisions: affectedRevisions,
      sourceOrder,
    });
  };

  const existingAccessExclusion = findLaunchAccessExclusion(currentProject);
  const existingDateFinding = findExistingLaunchDateFinding(currentProject);
  const existingUnresolvedImageFinding = findUnresolvedImageFinding(currentProject);
  let emittedNegativeAccessExclusion = existingAccessExclusion !== undefined;

  for (let clauseIdx = 0; clauseIdx < clauses.length; clauseIdx += 1) {
    const clause = clauses[clauseIdx];
    if (clause === undefined) {
      continue;
    }
    const text = clause.text;
    const sourceOrder = clauseIdx + 1;

    if (MULTI_CLAUSE_GREETING_PATTERN.test(text)) {
      continue;
    }

    const clauseEv = makeClauseEvidence(reply, clause);
    if (clauseEv === null) {
      continue;
    }

    const subClauses = splitSubClauses(text);
    const clauseRelease = detectRelease(text);
    const clauseCondition = extractCondition(text);
    const isTentative = TENTATIVE_PATTERN.test(text);
    const isExplicitLaunch = LAUNCH_RELEASE_PATTERN.test(text);

    // -----------------------------------------------------------------------
    // 1. Access terms: Rows 1, 2, 3, and 4 of Contract §5 (scan ALL sub-clauses)
    // -----------------------------------------------------------------------
    if (hasReplyAccessTerm(text)) {
      const seenAccessSubClauses = new Set<string>();
      const accessTargets: Array<{
        readonly scopeText: string;
        readonly evidence: Evidence;
      }> = [];

      ACCESS_TERM_GLOBAL_PATTERN.lastIndex = 0;
      let accessLocate: RegExpExecArray | null;
      while ((accessLocate = ACCESS_TERM_GLOBAL_PATTERN.exec(text)) !== null) {
        const accessSubClause = findSubClauseForRange(
          subClauses,
          accessLocate.index,
          accessLocate.index + accessLocate[0].length,
        );
        const key =
          accessSubClause !== undefined
            ? `${accessSubClause.start}:${accessSubClause.end}`
            : `clause:${clause.start}:${clause.end}`;
        if (seenAccessSubClauses.has(key)) {
          continue;
        }
        seenAccessSubClauses.add(key);

        let targetEv = clauseEv;
        if (accessSubClause !== undefined && subClauses.length > 1) {
          const leadingWs =
            accessSubClause.text.length - accessSubClause.text.trimStart().length;
          const trailingWs =
            accessSubClause.text.length - accessSubClause.text.trimEnd().length;
          const trimmedStart = accessSubClause.start + leadingWs;
          const trimmedEnd = accessSubClause.end - trailingWs;
          if (trimmedEnd > trimmedStart) {
            targetEv =
              makeSubEvidence(reply, clause, trimmedStart, trimmedEnd) ?? clauseEv;
          }
        }
        accessTargets.push({
          scopeText: accessSubClause?.text ?? text,
          evidence: targetEv,
        });
      }

      if (accessTargets.length === 0) {
        accessTargets.push({ scopeText: text, evidence: clauseEv });
      }

      const useClauseEvidence = accessTargets.length === 1;

      for (const target of accessTargets) {
        const accessScopeText = target.scopeText;
        const accessEv = useClauseEvidence ? clauseEv : target.evidence;
        const accessNegative = hasLocalNegation(accessScopeText);
        const accessLater = LATER_RELEASE_PATTERN.test(accessScopeText);
        const accessTentative = TENTATIVE_PATTERN.test(accessScopeText);
        const accessExplicitLaunch = LAUNCH_RELEASE_PATTERN.test(accessScopeText);
        const accessRelease = detectRelease(accessScopeText);
        const accessCondition = extractCondition(accessScopeText) ?? clauseCondition;

        if (accessNegative) {
          // Row 2 (AT06): negative reinforcement matching existing exclusion ->
          // preserve exclusion, NO conflict, NO duplicate exclusion, 0 invalidations.
          if (!emittedNegativeAccessExclusion) {
            emittedNegativeAccessExclusion = true;
            emitNewFinding({
              field: 'accessTiming',
              subject: 'Login / user accounts',
              kind: 'exclusion',
              value: 'Excluded: login/accounts',
              owner: 'unknown',
              release: accessRelease !== 'unknown' ? accessRelease : clauseRelease,
              evidenceStatus: 'Confirmed',
              evidence: [accessEv],
            });
          }
        } else if ((accessLater || accessTentative) && !accessExplicitLaunch) {
          // Row 4 (AT10): tentative / later feature does NOT conflict with launch exclusion.
          const tentativeCondition =
            accessCondition ?? extractTentativeCondition(accessScopeText);
          const tentativeFinding = emitNewFinding({
            field: 'featureScope',
            subject: 'Future accounts / login',
            kind: 'constraint',
            value: useClauseEvidence ? text : accessEv.quote,
            owner: 'unknown',
            release: accessLater ? 'later' : 'unknown',
            condition: tentativeCondition,
            evidenceStatus: 'Unclear',
            evidence: [accessEv],
          });

          emitChange({
            field: 'featureScope',
            subject: 'Future accounts / login',
            kind: 'unresolved',
            sentValue: null,
            currentDraftValue: null,
            replyQuote: accessEv.quote,
            evidence: accessEv,
            linkedFindingId: tentativeFinding.findingId,
            resolution: 'open',
          });
        } else if (existingAccessExclusion !== undefined) {
          // Row 1 (DEV-06 / AT09) and Row 3 (explicit launch reversal):
          // Preserve BOTH quotes, emit conflict change & conflict OpenDecision.
          const newSignInFinding = emitNewFinding({
            field: 'accessTiming',
            subject: 'Login / sign-in',
            kind: 'deliverable',
            value: useClauseEvidence ? text : accessEv.quote,
            owner: 'freelancer',
            release:
              accessExplicitLaunch || isExplicitLaunch ? 'launch' : 'unknown',
            condition: accessCondition,
            evidenceStatus: 'Unclear',
            evidence: [accessEv],
          });

          const sentValue = lookupSentValue(sentSnapshot, existingAccessExclusion);
          emitChange({
            field: 'accessTiming',
            subject: 'Launch login',
            kind: 'conflict',
            sentValue,
            currentDraftValue: existingAccessExclusion.value,
            replyQuote: accessEv.quote,
            evidence: accessEv,
            linkedFindingId: existingAccessExclusion.findingId,
            resolution: 'open',
          });

          markSupersededDecisionsByField('accessTiming');
          emitOpenDecision({
            field: 'accessTiming',
            subject: 'Launch login',
            release: 'launch',
            hasConflict: true,
            possibleFeeChange: true,
            affectedFindingIds: [
              existingAccessExclusion.findingId,
              newSignInFinding.findingId,
            ],
            affectedFindingRevisions: {
              [existingAccessExclusion.findingId]:
                existingAccessExclusion.findingRevision,
              [newSignInFinding.findingId]: newSignInFinding.findingRevision,
            },
            sourceOrder,
          });
        } else {
          // Positive access request without prior launch exclusion
          const newSignInFinding = emitNewFinding({
            field: 'accessTiming',
            subject: 'Login / sign-in',
            kind: 'deliverable',
            value: useClauseEvidence ? text : accessEv.quote,
            owner: 'freelancer',
            release: accessRelease !== 'unknown' ? accessRelease : clauseRelease,
            condition: accessCondition,
            evidenceStatus: 'Confirmed',
            evidence: [accessEv],
          });

          emitChange({
            field: 'accessTiming',
            subject: 'Login / sign-in',
            kind: 'added',
            sentValue: null,
            currentDraftValue: null,
            replyQuote: accessEv.quote,
            evidence: accessEv,
            linkedFindingId: newSignInFinding.findingId,
            resolution: 'open',
          });

          markSupersededDecisionsByField('accessTiming');
          emitOpenDecision({
            field: 'accessTiming',
            subject: 'Login / sign-in',
            release: accessRelease !== 'unknown' ? accessRelease : clauseRelease,
            hasConflict: false,
            possibleFeeChange: true,
            affectedFindingIds: [newSignInFinding.findingId],
            affectedFindingRevisions: {
              [newSignInFinding.findingId]: newSignInFinding.findingRevision,
            },
            sourceOrder,
          });
        }
      }
    }

    // -----------------------------------------------------------------------
    // 2. Order history scope (check_scope — ALWAYS separate from accessTiming!)
    // -----------------------------------------------------------------------
    const orderMatch = ORDER_SCOPE_PATTERN.exec(text);
    if (orderMatch !== null) {
      const orderSubClause = findSubClauseForRange(
        subClauses,
        orderMatch.index,
        orderMatch.index + orderMatch[0].length,
      );
      if (!hasLocalNegation(orderSubClause?.text ?? text)) {
        const orderEv =
          makeSubEvidence(
            reply,
            clause,
            orderMatch.index,
            orderMatch.index + orderMatch[0].length,
          ) ?? clauseEv;

        const orderFinding = emitNewFinding({
          field: 'orderScope',
          subject: 'Order history',
          kind: 'constraint',
          value: orderMatch[0],
          owner: 'unknown',
          release: 'unknown',
          condition: clauseCondition,
          evidenceStatus: 'Unclear',
          evidence: [orderEv],
        });

        emitChange({
          field: 'orderScope',
          subject: 'Order history',
          kind: 'added',
          sentValue: null,
          currentDraftValue: null,
          replyQuote: orderEv.quote,
          evidence: orderEv,
          linkedFindingId: orderFinding.findingId,
          resolution: 'open',
        });

        markSupersededDecisionsByField('orderScope');
        emitOpenDecision({
          field: 'orderScope',
          subject: 'Order history',
          release: 'unknown',
          hasConflict: false,
          possibleFeeChange: true,
          affectedFindingIds: [orderFinding.findingId],
          affectedFindingRevisions: {
            [orderFinding.findingId]: orderFinding.findingRevision,
          },
          sourceOrder,
        });
      }
    }

    // -----------------------------------------------------------------------
    // 3. Row 6 (A1): Client supply commitment (collect ALL spans per clause!)
    // -----------------------------------------------------------------------
    const clientSupplySpans: Array<{ start: number; end: number }> = [];
    const pendingClientSupplies: Array<{
      start: number;
      end: number;
      rawQty: string | undefined;
      rawNoun: string;
    }> = [];

    CLIENT_SUPPLY_PATTERN.lastIndex = 0;
    let supplyMatch: RegExpExecArray | null;
    while ((supplyMatch = CLIENT_SUPPLY_PATTERN.exec(text)) !== null) {
      if (supplyMatch[2] === undefined) {
        continue;
      }
      const matchStart = supplyMatch.index;
      const matchEnd = matchStart + supplyMatch[0].length;
      const supplySubClause = findSubClauseForRange(
        subClauses,
        matchStart,
        matchEnd,
      );
      const localTextBeforeMatch =
        supplySubClause !== undefined
          ? supplySubClause.text.slice(0, Math.max(0, matchStart - supplySubClause.start))
          : text.slice(0, matchStart);
      if (hasLocalNegation(`${localTextBeforeMatch} ${supplyMatch[0]}`)) {
        continue;
      }
      clientSupplySpans.push({ start: matchStart, end: matchEnd });
      pendingClientSupplies.push({
        start: matchStart,
        end: matchEnd,
        rawQty: supplyMatch[1],
        rawNoun: supplyMatch[2],
      });
    }

    // Pre-scan non-overlapping freelancer sourcing matches so we know whether
    // this clause is a mixed single-clause reply (for pinpointed evidence).
    const pendingFreelancerAssets: Array<{
      start: number;
      end: number;
      rawQty: string;
      rawNoun: string;
    }> = [];
    let skippedByClientGovernance = false;

    FREELANCER_ASSET_SOURCING_PATTERN.lastIndex = 0;
    let assetMatch: RegExpExecArray | null;
    while ((assetMatch = FREELANCER_ASSET_SOURCING_PATTERN.exec(text)) !== null) {
      const rawQty = assetMatch[1];
      const rawNoun = assetMatch[2];
      if (rawQty === undefined || rawNoun === undefined) {
        continue;
      }
      const matchStart = assetMatch.index;
      const matchEnd = matchStart + assetMatch[0].length;

      // Skip matches overlapping a clientSupplySpan
      if (
        clientSupplySpans.some(
          (span) => matchStart < span.end && matchEnd > span.start,
        )
      ) {
        continue;
      }

      // Check local negation & client-subject governance per sub-clause (and after `and`)
      const assetSubClause = findSubClauseForRange(
        subClauses,
        matchStart,
        matchEnd,
      );
      const rawPrefix =
        assetSubClause !== undefined
          ? assetSubClause.text.slice(0, Math.max(0, matchStart - assetSubClause.start))
          : text.slice(0, matchStart);
      const prefixAfterAndParts = rawPrefix.split(/\band\b/i);
      const localPrefix = prefixAfterAndParts[prefixAfterAndParts.length - 1] ?? rawPrefix;

      if (hasLocalNegation(localPrefix)) {
        continue;
      }
      if (
        CLIENT_GOVERNED_VERB_START_PATTERN.test(assetMatch[0]) &&
        CLIENT_SUBJECT_TAIL_PATTERN.test(localPrefix)
      ) {
        skippedByClientGovernance = true;
        continue;
      }

      pendingFreelancerAssets.push({
        start: matchStart,
        end: matchEnd,
        rawQty,
        rawNoun,
      });
    }

    const isMixedAssetClause =
      pendingClientSupplies.length > 0 && pendingFreelancerAssets.length > 0;

    for (const supply of pendingClientSupplies) {
      const lowerNoun = supply.rawNoun.toLowerCase();
      const qty =
        supply.rawQty !== undefined ? parseReplyQuantity(supply.rawQty) : null;
      const isCopyNoun = /^(?:copy|text|content|recipes?)$/.test(lowerNoun);
      const isImageNoun =
        /^(?:product\s+shots?|product\s+photos?|product\s+images?|stock\s+photos?|stock\s+images?|banner\s+images?|banners?|hero\s+images?|photos?|images?|pictures?)$/.test(
          lowerNoun,
        );
      const subject = canonicalizeAssetSubject(supply.rawNoun);
      const isCond = clauseCondition !== null;
      const field = isCopyNoun ? 'copy' : 'imageSupply';
      const unit =
        isImageNoun && qty !== null
          ? /banner/.test(lowerNoun)
            ? 'banners'
            : 'images'
          : null;

      const value =
        qty !== null
          ? `${qty} ${lowerNoun} supplied by client`
          : `${capitalizeFirst(lowerNoun)} supplied by client`;

      const supplyEv = isMixedAssetClause
        ? (makeSubEvidence(reply, clause, supply.start, supply.end) ?? clauseEv)
        : clauseEv;

      const supplyFinding = emitNewFinding({
        field,
        subject,
        kind: 'asset',
        value,
        unit,
        owner: 'client',
        release: clauseRelease,
        condition: clauseCondition,
        evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
        evidence: [supplyEv],
      });

      const linkedExisting =
        isImageNoun && existingUnresolvedImageFinding !== undefined
          ? existingUnresolvedImageFinding
          : undefined;

      emitChange({
        field,
        subject,
        kind: linkedExisting !== undefined ? 'changed' : 'added',
        sentValue:
          linkedExisting !== undefined
            ? lookupSentValue(sentSnapshot, linkedExisting)
            : null,
        currentDraftValue:
          linkedExisting !== undefined ? linkedExisting.value : null,
        replyQuote: supplyEv.quote,
        evidence: supplyEv,
        linkedFindingId: linkedExisting?.findingId ?? supplyFinding.findingId,
        resolution: 'open',
      });

      // Confirmed client supply supersedes prior Missing copy / imageSupply / images
      // decisions while keeping licences open if unaddressed.
      if (!isCond) {
        if (isCopyNoun) {
          markSupersededDecisionsByField('copy', { onlyMissing: true });
        } else if (isImageNoun) {
          markSupersededDecisionsByField('imageSupply', { onlyMissing: true });
          const supersededImages = markSupersededDecisionsByField('images', {
            onlyMissing: true,
          });
          if (
            supersededImages.length > 0 &&
            !emittedLicencesFallback &&
            !hasConfirmedLicenceFinding(currentProject) &&
            !currentProject.openDecisions.some((d) => d.field === 'licences')
          ) {
            emittedLicencesFallback = true;
            const priorImg = supersededImages[0]!;
            const fallbackId = clampLicencesFallbackDecisionId(
              priorImg.decisionId,
            );
            if (!existingDecisionIdSet.has(fallbackId)) {
              existingDecisionIdSet.add(fallbackId);
            }
            extraRetainedDecisions.push({
              decisionId: fallbackId,
              affectedFindingIds: [],
              affectedFindingRevisions: {},
              field: 'licences',
              subject: 'Image licences',
              release: priorImg.release,
              hasConflict: false,
              possibleFeeChange: true,
              sourceOrder: priorImg.sourceOrder,
            });
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 4. Row 6 (A2) & Row 5 (DEV-07): Banner/image requests & quantity changes
    // -----------------------------------------------------------------------
    let handledQuantityChange = false;

    for (const asset of pendingFreelancerAssets) {
      const qty = parseReplyQuantity(asset.rawQty);
      if (qty === null || qty <= 0) {
        continue;
      }

      const lowerNoun = asset.rawNoun.toLowerCase();
      const isBanner = /banner/.test(lowerNoun);
      const unit = isBanner ? 'banners' : 'images';
      const subject = isBanner ? 'Banner images' : 'Sourced images';
      const existingDeliverable = findExistingBannerOrImageDeliverable(
        currentProject,
        isBanner,
      );
      const assetEv = isMixedAssetClause
        ? (makeSubEvidence(reply, clause, asset.start, asset.end) ?? clauseEv)
        : clauseEv;

      if (existingDeliverable !== undefined) {
        const existingQty = parseQuantityNumber(existingDeliverable.value);
        if (
          existingQty !== null &&
          hasQuantityDifference(existingDeliverable.value, String(qty))
        ) {
          handledQuantityChange = true;
          applyQuantityRevision({
            existing: existingDeliverable,
            newQty: qty,
            clauseEv: assetEv,
            sourceOrder,
          });
          continue;
        }
        if (existingQty !== null && existingQty === qty) {
          handledQuantityChange = true;
          continue;
        }
      }

      const isCond = clauseCondition !== null || isTentative;
      const newAssetFinding = emitNewFinding({
        field: 'imageCount',
        subject,
        kind: isCond ? 'constraint' : 'deliverable',
        value: isBanner
          ? `${qty} banner images requested`
          : `${qty} images requested`,
        unit,
        owner: isCond ? 'unknown' : 'freelancer',
        release: clauseRelease,
        condition:
          clauseCondition ?? (isTentative ? extractTentativeCondition(text) : null),
        evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
        evidence: [assetEv],
      });

      emitChange({
        field: 'imageCount',
        subject,
        kind: 'added',
        sentValue: null,
        currentDraftValue: null,
        replyQuote: assetEv.quote,
        evidence: assetEv,
        linkedFindingId: newAssetFinding.findingId,
        resolution: 'open',
      });
      handledQuantityChange = true;
    }

    // Row 5 (DEV-07): Implicit quantity revision scoped per sub-clause
    if (
      !handledQuantityChange &&
      !skippedByClientGovernance &&
      pendingClientSupplies.length === 0 &&
      !hasReplyAccessTerm(text)
    ) {
      const scanTargets =
        subClauses.length > 0
          ? subClauses
          : [{ start: 0, end: text.length, text }];

      for (let scIdx = 0; scIdx < scanTargets.length; scIdx += 1) {
        const sc = scanTargets[scIdx]!;
        const prevSc = scIdx > 0 ? scanTargets[scIdx - 1] : undefined;
        const followsBareCue =
          prevSc !== undefined && BARE_REVISION_CUE_PATTERN.test(prevSc.text);
        const scHasRevisionCue = REVISION_CUE_PATTERN.test(sc.text);
        const scHasImageNoun = EXPLICIT_IMAGE_NOUN_PATTERN.test(sc.text);

        if (!scHasRevisionCue && !scHasImageNoun && !followsBareCue) {
          continue;
        }
        if (
          NON_IMAGE_UNIT_PATTERN.test(sc.text) ||
          CURRENCY_HINT_PATTERN.test(sc.text) ||
          hasLocalNegation(sc.text)
        ) {
          continue;
        }

        const stripped = stripDatesAndVersions(sc.text);
        const tokens = extractQuantityTokens(stripped);
        if (tokens.length === 0) {
          continue;
        }

        const cueMatch = REVISION_CUE_PATTERN.exec(stripped);
        const cueEnd =
          cueMatch !== null ? cueMatch.index + cueMatch[0].length : -1;
        const tokenAfterCue =
          cueEnd >= 0 ? tokens.find((t) => t.start >= cueEnd) : undefined;
        const candidateQty = (tokenAfterCue ?? tokens[0])?.value ?? null;
        if (candidateQty === null || candidateQty <= 0) {
          continue;
        }

        if (!scHasImageNoun) {
          const countableDeliverables =
            findDistinctCountableDeliverables(currentProject);
          if (countableDeliverables.length >= 2) {
            const allImages = countableDeliverables.every(isImageDeliverableFinding);
            const decisionField: QuestionField = allImages
              ? 'imageCount'
              : 'launchScope';
            const affectedIds = countableDeliverables.map((f) => f.findingId);
            const affectedRevisions: Record<string, number> = {};
            for (const f of countableDeliverables) {
              affectedRevisions[f.findingId] = f.findingRevision;
            }

            emitChange({
              field: decisionField,
              subject: 'Ambiguous quantity revision',
              kind: 'unresolved',
              sentValue: null,
              currentDraftValue: countableDeliverables
                .map((f) => `${f.subject}: ${f.value}`)
                .join('; '),
              replyQuote: clauseEv.quote,
              evidence: clauseEv,
              linkedFindingId: null,
              resolution: 'open',
            });

            emitOpenDecision({
              field: decisionField,
              subject: 'Ambiguous quantity revision',
              release: 'unknown',
              hasConflict: true,
              possibleFeeChange: true,
              affectedFindingIds: affectedIds,
              affectedFindingRevisions: affectedRevisions,
              sourceOrder,
            });
            break;
          }
        }

        const preferBanner =
          /banner/i.test(sc.text) ||
          currentProject.findings.some(
            (f) => isImageDeliverableFinding(f) && isBannerLikeFinding(f),
          );
        const existingDeliverable = findExistingBannerOrImageDeliverable(
          currentProject,
          preferBanner,
        );

        if (existingDeliverable !== undefined) {
          const existingQty = parseQuantityNumber(existingDeliverable.value);
          if (
            existingQty !== null &&
            hasQuantityDifference(existingDeliverable.value, String(candidateQty))
          ) {
            applyQuantityRevision({
              existing: existingDeliverable,
              newQty: candidateQty,
              clauseEv,
              sourceOrder,
            });
            break;
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 5. Launch date changes & ambiguous relative dates (e.g., "by Friday")
    // -----------------------------------------------------------------------
    let matchedExplicitDate = false;
    for (const datePattern of EXPLICIT_DATE_PATTERNS) {
      const dm = datePattern.exec(text);
      if (dm !== null) {
        matchedExplicitDate = true;
        const dateEv =
          makeSubEvidence(reply, clause, dm.index, dm.index + dm[0].length) ??
          clauseEv;
        const isCond = clauseCondition !== null;
        const dateFinding = emitNewFinding({
          field: 'launchDate',
          subject: 'Launch date',
          kind: 'date',
          value: dm[0],
          owner: 'unknown',
          release: 'launch',
          condition: clauseCondition,
          evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
          evidence: [dateEv],
        });

        const hasExistingSupportedDate =
          existingDateFinding !== undefined &&
          existingDateFinding.evidenceStatus !== 'Missing';

        emitChange({
          field: 'launchDate',
          subject: 'Launch date',
          kind: hasExistingSupportedDate ? 'changed' : 'added',
          sentValue:
            existingDateFinding !== undefined
              ? lookupSentValue(sentSnapshot, existingDateFinding)
              : null,
          currentDraftValue:
            existingDateFinding !== undefined ? existingDateFinding.value : null,
          replyQuote: dateEv.quote,
          evidence: dateEv,
          linkedFindingId:
            existingDateFinding?.findingId ?? dateFinding.findingId,
          resolution: 'open',
        });

        markSupersededDecisionsByField('launchDate');
        if (isCond || hasExistingSupportedDate) {
          emitOpenDecision({
            field: 'launchDate',
            subject: 'Launch date',
            release: 'launch',
            hasConflict: hasExistingSupportedDate,
            possibleFeeChange: false,
            affectedFindingIds: [dateFinding.findingId],
            affectedFindingRevisions: {
              [dateFinding.findingId]: dateFinding.findingRevision,
            },
            sourceOrder,
          });
        }
        break;
      }
    }

    if (!matchedExplicitDate) {
      const relMatch = RELATIVE_DATE_PATTERN.exec(text);
      const urgMatch =
        relMatch === null ? VAGUE_URGENCY_PATTERN.exec(text) : null;
      const dateMatch = relMatch ?? urgMatch;

      if (dateMatch !== null) {
        const dateEv =
          makeSubEvidence(
            reply,
            clause,
            dateMatch.index,
            dateMatch.index + dateMatch[0].length,
          ) ?? clauseEv;

        const isRelative = relMatch !== null;
        const dateFinding = emitNewFinding({
          field: 'launchDate',
          subject: 'Launch date',
          kind: 'date',
          value: isRelative
            ? 'Relative date stated — exact calendar date unconfirmed'
            : 'Urgency stated — exact calendar date unconfirmed',
          owner: 'unknown',
          release: 'launch',
          condition: clauseCondition,
          evidenceStatus: 'Unclear',
          evidence: [dateEv],
        });

        const hasExistingSupportedDate =
          existingDateFinding !== undefined &&
          existingDateFinding.evidenceStatus !== 'Missing';

        emitChange({
          field: 'launchDate',
          subject: 'Launch date',
          kind: hasExistingSupportedDate ? 'changed' : 'added',
          sentValue:
            existingDateFinding !== undefined
              ? lookupSentValue(sentSnapshot, existingDateFinding)
              : null,
          currentDraftValue:
            existingDateFinding !== undefined ? existingDateFinding.value : null,
          replyQuote: dateEv.quote,
          evidence: dateEv,
          linkedFindingId:
            existingDateFinding?.findingId ?? dateFinding.findingId,
          resolution: 'open',
        });

        markSupersededDecisionsByField('launchDate');
        emitOpenDecision({
          field: 'launchDate',
          subject: 'Launch date',
          release: 'launch',
          hasConflict: false,
          possibleFeeChange: false,
          affectedFindingIds: [dateFinding.findingId],
          affectedFindingRevisions: {
            [dateFinding.findingId]: dateFinding.findingRevision,
          },
          sourceOrder,
        });
      }
    }
  }

  const invalidatedFindingIds = collectTransitivelyInvalidatedIds(
    rootInvalidatedIds,
    currentProject,
  );
  const invalidatedSet = new Set(invalidatedFindingIds);
  const preservedFindingIds = allExistingFindingIds.filter(
    (id) => !invalidatedSet.has(id),
  );

  const retainedPriorDecisions = [
    ...currentProject.openDecisions.filter(
      (d) => !supersededDecisionIds.has(d.decisionId),
    ),
    ...extraRetainedDecisions,
  ];

  return {
    baselineKind,
    baselineWarning,
    clauses,
    changes,
    findings: newFindings,
    updatedFindings,
    openDecisions: [...newOpenDecisions, ...retainedPriorDecisions],
    invalidatedFindingIds,
    preservedFindingIds,
    checksExecuted: [...ALLOWED_CHECKS],
    isBareAcknowledgement: false,
  };
}
