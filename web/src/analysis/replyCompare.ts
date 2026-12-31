import {regionalRequest,sourceLanguage} from './regional';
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
import {
  ACCESS_TENTATIVE_PATTERN,
  LATER_RELEASE_PATTERN,
  NEGATION_TRIGGER_PATTERN,
  analyzeRequest,
  clientInputs,
  photoNoun,
  deadlineStart,
  undecidedBudget,
  isPromptInjection,
  extractCondition,
  buildExclusionItems,
  canonicalizeAccessTerm,
} from './extractors';
import { requestPhrases } from './requestPhrases';
import { estimateForRange, estimates, estimateQuestion, type Estimate } from './uncertainty';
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
  /\b(?:still\s+)?no\b|\bwithout\b|\b(?:avoid|exclude|remove|drop(?!\s+(?:by|off|in|me|us|a line)\b))\b|\bskip\b|\bomit\b|\bdon['\u2019]?t\s+(?:include|add|build|need|want)\b|\bdo\s+not\s+(?:include|add|build|need|want)\b|\bnot\s+(?:at|for)\s+launch\b/i;

const NON_SCOPE_NEGATION_FILTER_PATTERN =
  /\b(?:no\s+(?:problem|worries|rush|doubt|issues?|hurry)|not\s+only)\b/gi;

const TENTATIVE_PATTERN =
  /\b(?:maybe|possibly|might|perhaps|could\s+add|nice\s+to\s+have|if\s+we\s+have\s+(?:time|budget))\b/i;

const TENTATIVE_FEATURE_FALLBACK_PATTERN =
  /\b(?:maybe|perhaps|possibly|might|could(?:\s+we)?)\s+(?:also\s+)?(?:add|include|have|build|try|consider)\s+(?:a\s+|an\s+|the\s+)?([\p{L}\d][\p{L}\d\s-]{1,60}?)(?=\s+(?:later|in\s+phase\s*2|in\s+v2|after\s+launch|post[\s-]?launch|eventually|at\s+launch|for\s+launch|for\s+now)\b|[.,;!?]|$)/iu;

const TENTATIVE_FEATURE_REJECT_PATTERN =
  /\b(?:questions?|delays?|meetings?|calls?|time|quotes?|invoices?|issues?|problems?|updates?|chat\s+tomorrow)\b/i;

const BARE_STYLE_WORD_PATTERN =
  /^(?:modern|fresh|simple|clean|premium|fast|sleek|professional)$/i;

const BARE_PAGE_IGNORE_PATTERN = /^pages?$/i;

const REPLY_IGNORED_WEBSITE_OR_META_PATTERN =
  /\b(?:web\s*sites?|site|landing\s+pages?|storefronts?|web\s*apps?|home\s*pages?|portal|online\s+store|revisions?|rounds?|edits?|payments?|payment\s+gateway|checkout|stripe|razorpay|paypal|order\s+history|past\s+purchases?|final\s+(?:copy|text|content)|hosting|hosted|vercel|netlify|render|aws|gcp|azure|cloudflare|reference|figma|logo|assets?|photos?|images?|pictures?|photography|shots?|banners?|today|tomorrow|asap|urgent(?:ly)?|quickly|soon|budget|cost|price|fee|licen[cs]es?)\b/i;

const REPLY_MONTH_NAME_STR =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

const REPLY_EXPLICIT_DATE_IGNORE_PATTERN = new RegExp(
  `\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}\\b|\\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b|\\b${REPLY_MONTH_NAME_STR}\\s+\\d{1,2}(?:st|nd|rd|th)?\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${REPLY_MONTH_NAME_STR}\\b`,
  'i',
);

const LAUNCH_RELEASE_PATTERN =
  /\b(?:at\s+launch|for\s+launch|for\s+the\s+launch|for\s+now|right\s+now|initially|in\s+v1|go\s+live|launch\s+version|launch|v1|mvp|initial\s+release|first\s+release)\b/i;



const ORDER_SCOPE_PATTERN =
  /\b(?:see|view|check|review|track|show|browse|access)\s+(?:their\s+|past\s+|previous\s+|old\s+|customer\s+)?(?:orders?|order\s+history|past\s+purchases?|purchase\s+history)\b|\border\s+history\b|\bpast\s+purchases?\b/i;

const CLIENT_SUPPLY_PATTERN = new RegExp(
  `\\b(?:we|i|client|clients|they|our\\s+team|(?:the|our)\\s+photographer)(?:['\u2019]ll|['\u2019]re\\s+going\\s+to|\\s+(?:will|shall|can|should|are\\s+going\\s+to|need(?:s)?\\s+to|want(?:s)?\\s+to|plan(?:s)?\\s+to|intend(?:s)?\\s+to))?\\s+(?:also\\s+)?(?:send|supply|supplies|provide|provides|share|shares|deliver|delivers|furnish|furnishes|give|gives)(?:\\s+over)?\\s+(?:(?:all(?:\\s+of)?|the|our|my|some|their|final|updated|own|new)\\s+){0,4}(?:(${QUANTITY_TOKEN_PATTERN_STR})\\s+)?(?:new\\s+|custom\\s+|hero\\s+|additional\\s+)?(product\\s+shots?|product\\s+photos?|product\\s+images?|stock\\s+photos?|stock\\s+images?|banner\\s+images?|banners?|hero\\s+images?|photos?|images?|pictures?|recipes?|copy|text|content|assets?)\\b`,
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
  /\b(?:(?:by|on|this|next|due)\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|next\s+week|next\s+month|end\s+of\s+(?:the\s+)?(?:month|week)|this\s+weekend|this\s+week|tomorrow|later\s+this\s+month|next\s+quarter|in\s+a\s+few\s+(?:days|weeks))\b/i;

const VAGUE_URGENCY_PATTERN =
  /\b(?:as\s+soon\s+as\s+possible|quickly|asap|soon|urgently|urgent|right\s+away|immediately)\b/i;

// Split dates at clause-like boundaries (preserving numeric grouping commas)
// so an unrelated date in one part of a reply never blocks or leaks into
// another part that states a real launch or delivery date.
const DATE_SCOPE_SPLIT_PATTERN =
  /(?<!\d),|,(?!\d)|;|[\u2013\u2014]|\s+-\s+|\b(?:but|however|while|whereas|although|though|so)\b/gi;

const DATE_CONJUNCT_SPLIT_PATTERN = /\band\b/gi;

// Explicit launch, release, deadline, or website deliverable context.
const STRONG_LAUNCH_DATE_CUE_PATTERN =
  /\b(?:launch(?:es|ed|ing)?|go(?:ing)?[\s-]+live|(?:be|get|stay|set|put|is|are|was|were|it|this|that|site|website|pages?|storefront|portal|build|app)\s+live|live\s+(?:date|by|on|this|next|tomorrow|asap|soon|urgently|immediately|site|website|launch)|deadline|release(?:d|s|ing)?|roll[\s-]?out|deploy(?:ed|ing|ment)?|publish(?:ed|ing)?|handoff|hand[\s-]?over|turnaround|timeline|schedule(?:d)?|target\s+date|due\s+date|completion\s+date|cutover|soft\s+launch|hard\s+launch|mvp|v[12]|phase\s*\d+|web\s*sites?|site|web\s*apps?|landing\s+pages?|home\s*pages?|web\s*pages?|pages?|storefronts?|(?:online|web|e-?commerce)\s+stores?|portal|banner\s+images?|banners?|hero\s+images?|stock\s+(?:photos?|images?)|product\s+(?:shots?|photos?|images?)|images?|photos?|(?:final|website|site|page|home\s*page|landing\s*page)\s+copy|designs?|mockups?|prototypes?|wireframes?|layouts?|drafts?|builds?|projects?|checkouts?|payment\s+gateways?|log[\s-]?ins?|sign[\s-]?ins?|(?:user|customer|client|buyer|member)\s+accounts?|order\s+history|features?|revisions?)\b/i;

// Generic schedule/delivery phrasing that counts as a launch/delivery date only
// when the same sub-clause does not look like unrelated personal/office chatter.
const WEAK_SCHEDULE_DATE_CUE_PATTERN =
  /^\s*(?:please\s+)?(?:ship|deliver)\b|\b(?:(?:need|want|have)\s+(?:it|this|that|them)\s+(?:by|on|for|before|until|till|ready|done|finished|completed|built|up|out|live|shipped|delivered|published|deployed|quickly|soon|asap|urgently|immediately|right\s+away|as\s+soon\s+as\s+possible|this|next|tomorrow|end\s+of)|make\s+(?:it|that)\s+(?:by|on|for|before|this|next|end\s+of|tomorrow|asap|soon|urgent|quickly|immediately|right\s+away|as\s+soon\s+as\s+possible)|(?:can\s+we|could\s+we|shall\s+we|let['\u2019]?s)\s+(?:do|aim\s+for|target|hit|finish|complete|wrap\s+up|move|push|bump|shift|postpone|delay|reschedule)(?=\s+(?:it|this|that|by|on|for|this|next|end\s+of|tomorrow|asap|soon|monday|tuesday|wednesday|thursday|friday|saturday|sunday|\d))|aim(?:ing)?\s+for|target(?:ing)?|ready\s+(?:by|for|this|next|tomorrow|asap|soon)|done\s+(?:by|this|next|tomorrow|asap|soon)|finish(?:ed)?\s+(?:it|this|that)\b|complete(?:d)?\s+(?:it|this|that)\b|wrap\s+(?:it|this|that)\s+up|finali[sz]e\s+(?:it|this|that)\b|(?:move|push|bump|shift|change|update)\s+(?:it|this|that)\s+(?:to|up|back|forward)\b|(?:postpone|delay|reschedule)(?:d|ing)?\s+(?:it|this|that)\b|ship(?:ped|ping)?\s+(?:it|this|that|on|by|next|tomorrow)\b|deliver(?:ed|ing)?\s+(?:it|this|that)\b|delivery\s+(?:date|deadline|by|this|next|tomorrow|end\s+of)\b|no\s+later\s+than|at\s+the\s+latest|finished?\s+by|completed?\s+by)\b/i;

// Unrelated personal, office, or admin chatter that suppresses weak cues and
// elliptical fallbacks (never overrides explicit launch/deliverable context).
const NON_PROJECT_DATE_NOISE_PATTERN =
  /\b(?:lunch|dinner|breakfast|coffee|accountants?|invoices?|receipts?|taxes?|tax\s+filing|rent|payroll|salary|office(?:s)?|wi[\s-]?fi|internet|router|printers?|laptops?|computers?|phones?|desks?|chairs?|air\s+conditioner|ac|repaired?|repair|serviced?|plumbers?|electricians?|dentists?|doctors?|hospital|clinic|vet|vacation|holiday|leave|trip|flight|airport|hotel|travel(?:ing|ling)?|party|birthday|wedding|family|parents?|kids?|dog|cat|groceries?|package|courier|furniture|kitchen|car|traffic|commute|meeting|meetings|reply|replies|respond|responding|email(?:ing)?|call(?:ing)?|text(?:ing)?|ping(?:ing)?)\b/i;

// Linear prefix/suffix token strippers for short elliptical date replies such as
// "Actually ten by Friday.", "Due Friday.", "Wait, tomorrow.", or "Can we do next week?".
const ELLIPTICAL_DATE_PREFIX_ITEM_PATTERN = new RegExp(
  `^(?:hi|hello|hey|thanks?|thank\\s+you|ok(?:ay)?|sure|yes|no|not|sorry|wait|well|actually|instead|also|plus|maybe|possibly|perhaps|ideally|hopefully|probably|prefer(?:red)?|please|just|hmm|oh|so|and|but|or|by|on|due|for|from|before|until|till|around|roughly|approx(?:imately)?|no\\s+later\\s+than|at\\s+the\\s+latest|latest|earliest|it['\\u2019]?s|that['\\u2019]?s|this\\s+is|it\\s+is|its|need\\s+it|we\\s+need\\s+it|i\\s+need\\s+it|want\\s+it|we\\s+want\\s+it|make\\s+it|make\\s+that|can\\s+we\\s+do(?:\\s+it)?|could\\s+we\\s+do(?:\\s+it)?|let['\\u2019]?s\\s+do(?:\\s+it)?|how\\s+about|what\\s+about|target(?:ing)?|aim(?:ing)?\\s+for|${QUANTITY_TOKEN_PATTERN_STR})(?=[\\s,!.:?\\u2013\\u2014-]|$)`,
  'i',
);

const ELLIPTICAL_DATE_SUFFIX_ITEM_PATTERN =
  /^(?:please|thanks?|thank\s+you|instead|works?(?:\s+for\s+(?:us|me))?|would\s+(?:work|be\s+(?:great|ideal|best))|is\s+(?:fine|good|great|best|ideal)|sounds?\s+good|if\s+possible|at\s+the\s+latest|latest|no\s+later|max|at\s+the\s+earliest|earliest|or\s+(?:earlier|later|sooner)|maybe|perhaps|ideally|actually|too|as\s+well|for\s+sure|definitely|preferred|preferable|tops)(?=[\s,!.?:\u2013\u2014-]|$)/i;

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

function splitTextSpansByPattern(
  text: string,
  pattern: RegExp,
): readonly SubClauseSpan[] {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  const splitter = new RegExp(pattern.source, flags);
  const spans: SubClauseSpan[] = [];
  let cursor = 0;
  let m: RegExpExecArray | null;
  while ((m = splitter.exec(text)) !== null) {
    if (m.index > cursor) {
      const raw = text.slice(cursor, m.index);
      if (raw.trim().length > 0) {
        spans.push({ start: cursor, end: m.index, text: raw });
      }
    }
    cursor = m.index + m[0].length;
    if (m[0].length === 0) {
      splitter.lastIndex += 1;
    }
  }
  if (cursor < text.length) {
    const raw = text.slice(cursor);
    if (raw.trim().length > 0) {
      spans.push({ start: cursor, end: text.length, text: raw });
    }
  }
  return spans;
}

function stripEllipticalItems(text: string, itemPattern: RegExp): string {
  let remaining = text.replace(/^[\s,!.?:\u2013\u2014-]+/, '');
  while (remaining.length > 0) {
    const match = itemPattern.exec(remaining);
    if (match === null || match[0].length === 0) {
      break;
    }
    remaining = remaining
      .slice(match[0].length)
      .replace(/^[\s,!.?:\u2013\u2014-]+/, '');
  }
  return remaining;
}

/**
 * Returns true when a date or urgency match sits in a genuine launch, delivery,
 * deadline, or short elliptical reply context rather than unrelated personal,
 * office, or admin chatter (AT10 false-positive guard).
 */
function isProjectDateContext(
  clauseText: string,
  subScopes: readonly SubClauseSpan[],
  matchStart: number,
  matchEnd: number,
): boolean {
  // Merge all sub-scopes overlapping the match so comma-containing explicit
  // dates like "May 15, 2026" stay intact during context evaluation.
  const overlapping = subScopes.filter(
    (sc) => sc.start < matchEnd && matchStart < sc.end,
  );
  const firstScope = overlapping[0];
  const lastScope = overlapping[overlapping.length - 1];
  const scopeStart = firstScope?.start ?? 0;
  const scopeEnd = lastScope?.end ?? clauseText.length;
  const scopeText = clauseText.slice(scopeStart, scopeEnd);

  // Narrow further across bare "and" conjuncts while keeping the match span
  // intact so unrelated chatter or deliverables across "and" cannot leak.
  const conjuncts = splitTextSpansByPattern(
    scopeText,
    DATE_CONJUNCT_SPLIT_PATTERN,
  );
  const relStart = matchStart - scopeStart;
  const relEnd = matchEnd - scopeStart;
  const overlappingConjuncts = conjuncts.filter(
    (c) => c.start < relEnd && relStart < c.end,
  );
  const firstConjunct = overlappingConjuncts[0];
  const lastConjunct = overlappingConjuncts[overlappingConjuncts.length - 1];
  const conjStart = firstConjunct?.start ?? 0;
  const conjEnd = lastConjunct?.end ?? scopeText.length;
  const conjText = scopeText.slice(conjStart, conjEnd);
  const localText = conjText.trim();

  if (STRONG_LAUNCH_DATE_CUE_PATTERN.test(localText)) {
    return true;
  }

  // Suppress weak cues and elliptical fallbacks when the same sub-clause
  // contains unrelated personal, office, or admin chatter.
  if (NON_PROJECT_DATE_NOISE_PATTERN.test(scopeText)) {
    return false;
  }

  if (WEAK_SCHEDULE_DATE_CUE_PATTERN.test(localText)) {
    return true;
  }

  const localPrefix = conjText.slice(0, Math.max(0, relStart - conjStart));
  const localSuffix = conjText.slice(Math.max(0, relEnd - conjStart));
  return (
    stripEllipticalItems(localPrefix, ELLIPTICAL_DATE_PREFIX_ITEM_PATTERN)
      .length === 0 &&
    stripEllipticalItems(localSuffix, ELLIPTICAL_DATE_SUFFIX_ITEM_PATTERN)
      .length === 0
  );
}

function findFirstProjectDateMatch(
  text: string,
  pattern: RegExp,
  subScopes: readonly SubClauseSpan[],
): RegExpExecArray | null {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  const globalPattern = new RegExp(pattern.source, flags);
  let match: RegExpExecArray | null;
  while ((match = globalPattern.exec(text)) !== null) {
    if (
      isProjectDateContext(
        text,
        subScopes,
        match.index,
        match.index + match[0].length,
      )
    ) {
      return match;
    }
    if (match[0].length === 0) {
      globalPattern.lastIndex += 1;
    }
  }
  return null;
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

// One source clause can contain opposite instructions. Process those as
// individual spans while retaining the original clause ID, order and offsets
// for saved projects, linking, and highlighting. Never split a list of nouns,
// or a thousands separator. The parent condition is retained for each part.
const instructionBreak = /(?:,\s*(?:(?:and|but)\s+)?|\s+(?:and|but|then)\s+)(?=(?:(?:please|also|we|i|now|actually|instead|do)\s+)*(?:add|include|enable|support|drop|remove|cancel|omit|skip|exclude|avoid|without|no\s+longer|don['’]t|do\s+not|leave\s+out|need|want|build|make|increase|decrease|reduce|change|switch|no\b|not\b|(?:our\s+|the\s+)?budget|deadline)\b)/gi;
const cancelAction = /^(?:(?:please|also|now|actually|instead)\s+)*cancel\s+/i;

function instructionSpans(clause: Clause): readonly Clause[] {
  const {text} = clause;
  if (isPromptInjection(text) || (!NEGATION_TRIGGER_PATTERN.test(text) &&
      !/\b(?:budget|deadline|cancel|pages?)\b/i.test(text))) return [clause];
  const spans = splitTextSpansByPattern(text, instructionBreak);
  if (spans.length < 2) return [clause];
  return spans.map(span => {
    const start = clause.start + span.start + span.text.length - span.text.trimStart().length;
    const part = span.text.trim();
    return {...clause, start, end:start + part.length, text:part};
  });
}

// Recognise both "six pages" and "page count: six". When a reply
// names the old total as well, only the destination is a new proposal.
function pageProposal(text: string, oldTotal: number | null) {
  const tokens = extractQuantityTokens(text);
  const counts = tokens.filter(q =>
    /^[\s-]+(?:(?:more|additional|extra|fewer|less|new|web)\s+)?pages?\b/i.test(text.slice(q.end)) ||
    /\b(?:pages|page[ -]count)\s*(?:[:=]|to|(?:should|will|must) be|is(?: now)?|are(?: now)?|from [\w-]+ to)\s*$/i.test(text.slice(0,q.start)));
  const destination = counts.find(q => /\b(?:pages?|page[ -]count)(?:\s+from\s+[\w-]+)?\s+to\s*$/i.test(text.slice(0,q.start)));
  const proposed = destination ?? counts.find(q =>
    !/\b(?:instead of|rather than|from|was|were|not)\s*$/i.test(text.slice(0,q.start)));
  if (!proposed) return;
  // "Add two more pages" is a reviewable change, never a two-page total.
  const ambiguous = !Number.isSafeInteger(proposed.value) || proposed.value < 1 ||
    /\b(?:add|additional|extra|more|new|fewer|less|remove|between|up to|or|maybe|probably|tentative(?:ly)?|not|no|if|unless|could|might|at least|maximum|minimum|about|around|roughly|approximately)\b|\?|\d\s*[-–]\s*\d/i.test(text.slice(0,proposed.end+7)) ||
    /\b(?:pages? (?:more|less|extra|if|unless|or|of)|subject to|if|unless|instead of adding|maybe|probably|tentative(?:ly)?|roughly|approximately|for now)\b|\?/i.test(text) ||
    counts.filter(q=>q.value!==oldTotal).length>1;
  return { value: proposed.value, ambiguous };
}

function concreteEstimate(signal: Estimate): boolean {
  return signal.start !== signal.target || signal.triggerStart !== undefined;
}

/** Match a removal only when it names a unique current deliverable. A bare
 * noun can refer to an item originally requested with a quantity, but a
 * different explicit quantity must not be treated as removing all of it. */
function removalTarget(project: Project, subject: string, release: ReleaseScope): Finding | undefined {
  const normalise = (value: string) => value.toLowerCase().trim()
    .replace(/^(?:all\s+)?(?:the|our|my|that|this|any|a|an|all)\s+/, '')
    .replace(/\s+(?:any\s*more|after all|please)$/, '').replace(/[\s-]+/g, ' ');
  const target = normalise(subject);
  if (!target) return;
  const eligible = project.findings.filter(f => f.kind === 'deliverable' &&
    f.evidenceStatus === 'Confirmed' && (f.release === 'unknown' || release === 'unknown' || f.release === release));
  const matches = eligible.filter(f => {
    const name = normalise(f.subject);
    if (name === target || (isImageDeliverableFinding(f) && isBannerLikeFinding(f)
        && /^(?:banners|banner images)$/.test(target))) return true;
    const count = extractQuantityTokens(name)[0];
    return count?.start === 0 && name.slice(count.end).trim() === target;
  });
  return matches.length === 1 ? matches[0] : undefined;
}

// A date match can consume just one piece of a clause which also states a
// budget or a quantity. Revisit only the still-unrepresented pieces.
function uncoveredDetails(clause: Clause, changes: readonly ReplyChangeItem[]) {
  const {text, start, end} = clause;
  if (isPromptInjection(text) || NEGATION_TRIGGER_PATTERN.test(text)) return [];
  const matches = changes.filter(c => c.evidence && c.evidence.start < end && c.evidence.end > start);
  const signals = estimates(text);
  const concrete = signals.filter(concreteEstimate);
  if (!matches.length && concrete.length <= 1) return [{part:clause, signal:concrete[0] ?? signals[0]}];
  return concrete.flatMap(signal => {
    const field = signal.type === 'amount' ? 'budget' : signal.type === 'timing' ? 'launchDate' : null;
    const covered = matches.some(c => c.evidence && (!field || c.field === field) &&
      c.evidence.start < start + signal.end && c.evidence.end > start + signal.target);
    if (covered) return [];
    let right = signal.end;
    if (signal.type === 'quantity') {
      // Include the unit or object, without swallowing the next decision.
      const tail = text.slice(right).split(/[,;.!?]|\s+(?:and|or|but|by|with|for|before|after|at|in|on|within|asap|ideally|roughly|around|about)\b/i, 1)[0]!;
      if (tail.length <= 60) right += tail.trimEnd().length;
    }
    const part = {...clause, text:text.slice(signal.start, right), start:start + signal.start, end:start + right};
    return [{part, signal}];
  });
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
  const { sentSnapshot, reply } = params;
  const previous = params.currentProject;
  // Editing the single reply replaces its evidence. A prior reply-only
  // date or price cannot be the baseline for a new conflict. Restore just
  // the original automatic gaps if their only answer is being replaced.
  const replaced = previous.reply ? previous.findings.filter(f =>
    (f.field === 'budget' || f.field === 'launchDate' || f.field === 'copy') && f.evidence.length > 0 &&
    f.evidence.every(e => e.sourceId === previous.reply?.sourceId)) : [];
  const retained = previous.findings.filter(f => !replaced.includes(f));
  const gaps = replaced.length && previous.activeRequest ? analyzeRequest(previous.activeRequest) : null;
  const restored = gaps?.findings.filter(f => f.evidenceStatus === 'Missing' &&
    replaced.some(old => old.field === f.field) &&
    !retained.some(old => old.findingId === f.findingId || old.field === f.field)) ?? [];
  const keptDecisions = previous.openDecisions.filter(d =>
    !replaced.some(old => d.affectedFindingIds.includes(old.findingId)));
  const restoredDecisions = gaps?.openDecisions.filter(d =>
    !keptDecisions.some(old => old.decisionId === d.decisionId) &&
    d.affectedFindingIds.some(id => restored.some(f => f.findingId === id))) ?? [];
  const currentProject = replaced.length ? {...previous, findings:[...retained, ...restored],
    openDecisions:[...keptDecisions, ...restoredDecisions]} : previous;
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
      findings: restored,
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

  const withEstimate = (ev: Evidence): Evidence => {
    const clause = clauses.find(c => c.clauseId === ev.clauseId);
    if (!clause) return ev;
    const start = ev.start - clause.start, end = ev.end - clause.start;
    const estimate = estimateForRange(clause.text, start, end);
    return estimate ? makeSubEvidence(reply, clause, Math.min(estimate.start, start),
      Math.max(end, estimate.end)) ?? ev : ev;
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
    if (input.kind !== 'exclusion' && input.evidence.length === 1) {
      const ev = withEstimate(input.evidence[0]!);
      if (estimates(ev.quote).length && input.evidenceStatus === 'Confirmed') {
        input = {...input, evidenceStatus:'Unclear', value:ev.quote, evidence:[ev],
          kind:input.kind === 'deliverable' ? 'constraint' : input.kind,
          owner:input.owner === 'freelancer' ? 'unknown' : input.owner};
      } else input = {...input, evidence:[ev]};
    }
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
    if (input.evidence) {
      const evidence = withEstimate(input.evidence);
      input = {...input, evidence, replyQuote:evidence.quote};
    }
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
    const { existing, newQty, sourceOrder } = params2;
    const clauseEv = withEstimate(params2.clauseEv);
    if (updatedFindingIds.has(existing.findingId)) {
      return;
    }
    const unitLabel = existing.unit ?? 'banners';
    const field = unitLabel === 'pages' ? 'launchScope' : 'imageCount';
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
      value: estimates(clauseEv.quote).length ? clauseEv.quote : `${newQty} ${unitLabel} requested (pending confirmation)`,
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
      field,
      subject: existing.subject,
      kind: 'changed',
      sentValue,
      currentDraftValue: existing.value,
      replyQuote: clauseEv.quote,
      evidence: clauseEv,
      linkedFindingId: existing.findingId,
      resolution: 'open',
    });

    if (field === 'imageCount') markSupersededDecisionsByField(field);
    emitOpenDecision({
      field,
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

  // Keep non-English reply changes as review candidates with linked evidence.
  // A repeated topic is not proof of approval or of a new total.
  const replyLocale = sourceLanguage(reply.originalText);
  if (replyLocale!=='en') {
    for (const row of regionalRequest(reply,replyLocale,isPromptInjection).findings) {
      const ev=row.evidence[0];
      if (!ev || ev.quote.length>500 || !isQuestionField(row.field)) continue;
      const prior=currentProject.findings.filter(f=>f.field===row.field &&
        (row.field!=='featureScope' || f.subject===row.subject));
      if (prior.some(f=>f.evidence.some(e=>e.quote===ev.quote))) continue;
      const active=prior.filter(f=>f.evidence.length);
      const candidate=emitNewFinding({field:row.field,subject:row.subject,value:ev.quote,
        kind:row.evidenceStatus==='Unclear'?'constraint':row.kind,condition:row.condition,
        release:row.release,owner:row.owner,unit:row.unit,evidenceStatus:'Unclear',evidence:[ev]});
      const affected=[...active,candidate];
      if(!active.length && prior.length) markSupersededDecisionsByField(row.field);
      for(const f of active) rootInvalidatedIds.push(f.findingId);
      emitChange({field:row.field,subject:row.subject,kind:active.length?'conflict':'unresolved',
        sentValue:lookupSentValue(sentSnapshot,active[0]),currentDraftValue:active[0]?.value??null,
        replyQuote:ev.quote,evidence:ev,linkedFindingId:active[0]?.findingId??candidate.findingId});
      emitOpenDecision({field:row.field,subject:row.subject,release:row.release,
        affectedFindingIds:affected.map(f=>f.findingId),
        affectedFindingRevisions:Object.fromEntries(affected.map(f=>[f.findingId,f.findingRevision])),
        hasConflict:!!active.length,possibleFeeChange:true,sourceOrder:ev.start});
      const idx=newOpenDecisions.length-1;
      newOpenDecisions[idx]={...newOpenDecisions[idx]!,suggestedQuestion:replyLocale==='mr'?
        '“'+ev.quote+'” यानुसार काय बदलायचे आहे?':'“'+ev.quote+'” के अनुसार क्या बदलना है?'};
    }
  }
  const instructions = (replyLocale==='en' ? clauses : []).flatMap((source, index) =>
    instructionSpans(source).map(clause => ({clause, source, sourceOrder:index + 1})));
  // Handle page totals independently: another change (e.g. login) can
  // cover the whole clause. Do not convert increments or ranges to totals.
  const pageRows = currentProject.findings.filter(f => f.unit === 'pages' &&
    (f.kind === 'deliverable' || f.kind === 'constraint') && f.evidence.length && f.release !== 'later');
  const pages = pageRows.length === 1 ? pageRows[0] : undefined;
  const oldTotal = pages ? parseQuantityNumber(pages.value) : null;
  if (pages) for (const {clause, source, sourceOrder} of instructions) {
    const text = clause.text;
    if (isPromptInjection(text) || !/\bpages?\b/i.test(text)) continue;
    const proposed = pageProposal(text, oldTotal);
    if (!proposed) continue;
    const conditional = !!extractCondition(source.text) || source.text.includes('?') || TENTATIVE_PATTERN.test(source.text);
    const ambiguous = proposed.ambiguous || conditional || pages.evidenceStatus !== 'Confirmed' || pages.kind !== 'deliverable';
    if (!ambiguous && proposed.value === oldTotal) continue;
    const ev = makeClauseEvidence(reply,conditional ? source : clause);
    if (!ev || ev.quote.length>500) continue;
    if (!ambiguous) applyQuantityRevision({existing:pages,newQty:proposed.value,clauseEv:ev,sourceOrder});
    else {
      const candidate = emitNewFinding({field:'launchScope',subject:pages.subject,kind:'constraint',
        value:ev.quote, owner:'unknown',release:pages.release,evidenceStatus:'Unclear',evidence:[ev]});
      rootInvalidatedIds.push(pages.findingId);
      emitChange({field:'launchScope',subject:pages.subject,kind:'conflict',
        sentValue:lookupSentValue(sentSnapshot,pages),currentDraftValue:pages.value,replyQuote:ev.quote,
        evidence:ev,linkedFindingId:pages.findingId});
      emitOpenDecision({field:'launchScope',subject:pages.subject,release:pages.release,hasConflict:true,
        possibleFeeChange:true,sourceOrder,affectedFindingIds:[pages.findingId,candidate.findingId],
        affectedFindingRevisions:{[pages.findingId]:pages.findingRevision,[candidate.findingId]:1}});
    }
    break;
  }
  for (const {clause, source, sourceOrder} of instructions) {
    const text = clause.text;

    if (MULTI_CLAUSE_GREETING_PATTERN.test(text) || isPromptInjection(text)) {
      continue;
    }

    const clauseEv = makeClauseEvidence(reply, clause);
    if (clauseEv === null) {
      continue;
    }

    const subClauses = splitSubClauses(text);
    const clauseRelease = detectRelease(text);
    const clauseCondition = extractCondition(text) ?? extractCondition(source.text);
    const isTentative = TENTATIVE_PATTERN.test(source.text);
    const isExplicitLaunch = LAUNCH_RELEASE_PATTERN.test(text);

    // Changes to a previously included item must reopen it in either direction.
    const reverse = (previous: Finding, field: QuestionField, subject: string, exclusion: boolean) => {
      const conditional = clauseCondition ?? (isTentative || text.includes('?') ? text : null);
      const f = emitNewFinding({field, subject, kind: conditional ? 'constraint' : exclusion ? 'exclusion' : 'deliverable',
        value: text, owner: exclusion || conditional ? 'unknown' : 'freelancer',release:clauseRelease,
        condition:conditional,evidenceStatus:'Unclear',evidence:[clauseEv]});
      rootInvalidatedIds.push(previous.findingId);
      emitChange({field, subject,kind:'conflict',sentValue:lookupSentValue(sentSnapshot,previous),
        currentDraftValue:previous.value,replyQuote:clauseEv.quote,evidence:clauseEv,linkedFindingId:previous.findingId});
      emitOpenDecision({field, subject, release:clauseRelease,hasConflict:true,possibleFeeChange:true,
        affectedFindingIds:[previous.findingId,f.findingId],
        affectedFindingRevisions:{[previous.findingId]:previous.findingRevision,[f.findingId]:f.findingRevision},
        sourceOrder});
    };
    const negativeText = text.replace(cancelAction, 'remove ');
    const negatives = buildExclusionItems(negativeText);
    const paymentExcluded = negatives.some(n => n.topic === 'payments');
    if ((paymentExcluded || /\b(?:include|enable|add|need|want|support|integrate)\b[^.!?;]*\b(?:payments?|checkout|stripe|paypal|razorpay)\b/i.test(text))
        && clauseRelease !== 'later') {
      const previous = currentProject.findings.find(f => f.subject === 'Payments' &&
        f.kind === (paymentExcluded ? 'deliverable' : 'exclusion') && f.release !== 'later');
      if (previous) reverse(previous, 'featureScope','Payments',paymentExcluded);
      else if (!currentProject.findings.some(f=>f.subject==='Payments' && f.evidenceStatus==='Confirmed')) {
        const uncertain = clauseCondition || isTentative || text.includes('?');
        const f = emitNewFinding({field:'featureScope',subject:'Payments',value:text,release:clauseRelease,
          kind: uncertain ? 'constraint' : paymentExcluded ? 'exclusion' : 'deliverable',
          owner:uncertain || paymentExcluded ? 'unknown' : 'freelancer', condition:clauseCondition,
          evidenceStatus:uncertain ? 'Unclear' : 'Confirmed', evidence:[clauseEv]});
        emitChange({field:'featureScope',subject:'Payments',kind:uncertain ? 'unresolved' : paymentExcluded ? 'removed' : 'added',
          sentValue:null,currentDraftValue:null,replyQuote:clauseEv.quote,evidence:clauseEv,linkedFindingId:f.findingId});
        if (uncertain) emitOpenDecision({field:'featureScope',subject:'Payments',release:clauseRelease,
          hasConflict:false,possibleFeeChange:true,affectedFindingIds:[f.findingId],
          affectedFindingRevisions:{[f.findingId]:f.findingRevision},sourceOrder});
      }
    }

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
        const accessNegative = hasLocalNegation(accessScopeText) || cancelAction.test(accessScopeText.trim()) ||
          buildExclusionItems(accessScopeText).some(item => item.topic === 'access');
        const accessLater = LATER_RELEASE_PATTERN.test(accessScopeText);
        const accessTentative = TENTATIVE_PATTERN.test(accessScopeText) || ACCESS_TENTATIVE_PATTERN.test(accessScopeText);
        // "After launch" contains the word launch, but does not request it at launch.
        const accessExplicitLaunch = LAUNCH_RELEASE_PATTERN.test(accessScopeText.replace(LATER_RELEASE_PATTERN, ''));
        const accessRelease = detectRelease(accessScopeText);
        const accessCondition = extractCondition(accessScopeText) ?? clauseCondition;

        if (accessNegative) {
          const previous = currentProject.findings.find(f => f.field === 'accessTiming' &&
            f.kind === 'deliverable' && f.release !== 'later');
          if (previous && !accessLater && !emittedNegativeAccessExclusion) {
            reverse(previous, 'accessTiming', 'Login / sign-in', true);
            emittedNegativeAccessExclusion = true;
            continue;
          }
          // Row 2 (AT06): negative reinforcement matching existing exclusion ->
          // preserve exclusion, NO conflict, NO duplicate exclusion, 0 invalidations.
          if (!emittedNegativeAccessExclusion) {
            emittedNegativeAccessExclusion = true;
            emitNewFinding({
              field: 'accessTiming',
              subject: 'Login / user accounts',
              kind: accessCondition ? 'constraint' : 'exclusion',
              condition: accessCondition,
              value: 'Excluded: login/accounts',
              owner: 'unknown',
              release: accessRelease !== 'unknown' ? accessRelease : clauseRelease,
              evidenceStatus: accessCondition ? 'Unclear' : 'Confirmed',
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
            kind: accessCondition || accessTentative || text.includes('?') ? 'constraint' : 'deliverable',
            value: useClauseEvidence ? text : accessEv.quote,
            owner: 'freelancer',
            release: accessRelease !== 'unknown' ? accessRelease : clauseRelease,
            condition: accessCondition,
            evidenceStatus: accessCondition || accessTentative || text.includes('?') ? 'Unclear' : 'Confirmed',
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

    // A shared verb can govern several inputs, in either order. Include the
    // verb in the evidence instead of manufacturing a second supply promise.
    for (const input of clientInputs(text)) {
      const nouns = [photoNoun.exec(input.name)?.[0], /\b(?:copy|text|content)\b/i.exec(input.name)?.[0]];
      for (const noun of nouns) {
        if (!noun || pendingClientSupplies.some(s => s.start === input.start &&
            (photoNoun.test(s.rawNoun) === photoNoun.test(noun)))) continue;
        clientSupplySpans.push({start:input.start, end:input.end});
        pendingClientSupplies.push({start:input.start,end:input.end,rawNoun:noun,rawQty:undefined});
      }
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
        /^(?:product\s+shots?|product\s+photos?|product\s+images?|stock\s+photos?|stock\s+images?|banner\s+images?|banners?|hero\s+images?|photos?|photographs?|images?|pictures?)$/.test(
          lowerNoun,
        );
      const subject = canonicalizeAssetSubject(supply.rawNoun);
      const isCond = clauseCondition !== null || /\b(?:can|may|could|might)\b/i.test(text.slice(supply.start,supply.end)) || /\?\s*$/.test(text);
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
    const dateSubScopes = splitTextSpansByPattern(text, DATE_SCOPE_SPLIT_PATTERN);
    let matchedExplicitDate = false;
    for (const datePattern of EXPLICIT_DATE_PATTERNS) {
      const dm = findFirstProjectDateMatch(text, datePattern, dateSubScopes);
      if (dm !== null) {
        matchedExplicitDate = true;
        const start = deadlineStart(text,dm.index);
        const dateEv =
          makeSubEvidence(reply, clause, start, dm.index + dm[0].length) ??
          clauseEv;
        const isCond = clauseCondition !== null || /\?\s*$/.test(text);
        const dateFinding = emitNewFinding({
          field: 'launchDate',
          subject: 'Launch date',
          kind: 'date',
          value: text.slice(start,dm.index + dm[0].length),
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
          linkedFindingId: hasExistingSupportedDate ? existingDateFinding.findingId : dateFinding.findingId,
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
      const relMatch = findFirstProjectDateMatch(
        text,
        RELATIVE_DATE_PATTERN,
        dateSubScopes,
      );
      const urgMatch =
        relMatch === null
          ? findFirstProjectDateMatch(
              text,
              VAGUE_URGENCY_PATTERN,
              dateSubScopes,
            )
          : null;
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
          linkedFindingId: hasExistingSupportedDate ? existingDateFinding.findingId : dateFinding.findingId,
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

    // -----------------------------------------------------------------------
    // 6. General feature exclusions & tentative/new feature requests in reply
    // -----------------------------------------------------------------------
    let handledReplyExclusion = false;
    if (NEGATION_TRIGGER_PATTERN.test(negativeText)) {
      const exclusionItems = negatives.filter(
        (item) => item.topic !== 'access' && item.topic !== 'payments',
      );
      if (exclusionItems.length > 0) {
        handledReplyExclusion = true;
        for (const item of exclusionItems) {
          const matchingExisting = removalTarget(currentProject, item.subject, clauseRelease);
          if (matchingExisting !== undefined) {
            rootInvalidatedIds.push(matchingExisting.findingId);
            const exclFinding = emitNewFinding({
              field: 'featureScope',
              subject: matchingExisting.subject,
              kind: 'exclusion',
              value: `Excluded: ${item.phrase}`,
              owner: 'unknown',
              release: clauseRelease,
              condition: clauseCondition,
              evidenceStatus: 'Unclear',
              evidence: [clauseEv],
            });
            const sentValue = lookupSentValue(sentSnapshot, matchingExisting);
            emitChange({
              field: 'featureScope',
              subject: matchingExisting.subject,
              kind: 'conflict',
              sentValue,
              currentDraftValue: matchingExisting.value,
              replyQuote: clauseEv.quote,
              evidence: clauseEv,
              linkedFindingId: matchingExisting.findingId,
              resolution: 'open',
            });
            emitOpenDecision({
              field: 'featureScope',
              subject: matchingExisting.subject,
              release: clauseRelease,
              hasConflict: true,
              possibleFeeChange: true,
              affectedFindingIds: [
                matchingExisting.findingId,
                exclFinding.findingId,
              ],
              affectedFindingRevisions: {
                [matchingExisting.findingId]: matchingExisting.findingRevision,
                [exclFinding.findingId]: exclFinding.findingRevision,
              },
              sourceOrder,
            });
          } else {
            const isUnclear = clauseCondition !== null || isTentative;
            const exclFinding = emitNewFinding({
              field: 'featureScope',
              subject: item.subject,
              kind: 'exclusion',
              value: `Excluded: ${item.phrase}`,
              owner: 'unknown',
              release: clauseRelease,
              condition: clauseCondition,
              evidenceStatus: isUnclear ? 'Unclear' : 'Confirmed',
              evidence: [clauseEv],
            });
            emitChange({
              field: 'featureScope',
              subject: item.subject,
              kind: 'added',
              sentValue: null,
              currentDraftValue: null,
              replyQuote: clauseEv.quote,
              evidence: clauseEv,
              linkedFindingId: exclFinding.findingId,
              resolution: 'open',
            });
            if (isUnclear) {
              emitOpenDecision({
                field: 'featureScope',
                subject: item.subject,
                release: clauseRelease,
                hasConflict: false,
                possibleFeeChange: true,
                affectedFindingIds: [exclFinding.findingId],
                affectedFindingRevisions: {
                  [exclFinding.findingId]: exclFinding.findingRevision,
                },
                sourceOrder,
              });
            }
          }
        }
      }
    }

    if (!handledReplyExclusion) {
      const candidatePhrases = [...requestPhrases(text, false)];
      if (candidatePhrases.length === 0) {
        const tentMatch = TENTATIVE_FEATURE_FALLBACK_PATTERN.exec(text);
        if (tentMatch !== null && tentMatch[1] !== undefined) {
          const rawPhrase = tentMatch[1].trim();
          if (!TENTATIVE_FEATURE_REJECT_PATTERN.test(rawPhrase)) {
            const phraseOffset = tentMatch.index + tentMatch[0].lastIndexOf(rawPhrase);
            candidatePhrases.push({
              text: rawPhrase,
              start: phraseOffset,
              end: phraseOffset + rawPhrase.length,
              tentative: true,
            });
          }
        }
      }

      const seenReplyFeatures = new Set<string>();
      for (const phrase of candidatePhrases) {
        const name = phrase.text.trim();
        if (/^(?:preferably|roughly|around|about|approximately|ideally|circa|approx\.?|~)$/i.test(name)) continue;
        const lower = name.toLowerCase();
        const overlapsHandledAsset =
          pendingClientSupplies.some(
            (s) => phrase.start < s.end && phrase.end > s.start,
          ) ||
          pendingFreelancerAssets.some(
            (a) => phrase.start < a.end && phrase.end > a.start,
          );
        if (
          name.length < 2 ||
          seenReplyFeatures.has(lower) ||
          canonicalizeAccessTerm(name) ||
          hasReplyAccessTerm(name) ||
          ORDER_SCOPE_PATTERN.test(name) ||
          overlapsHandledAsset ||
          BARE_STYLE_WORD_PATTERN.test(name) ||
          BARE_PAGE_IGNORE_PATTERN.test(name) ||
          (pages && /\bpages?\b/i.test(name) && pageProposal(name, oldTotal)) ||
          REPLY_IGNORED_WEBSITE_OR_META_PATTERN.test(name) ||
          REPLY_EXPLICIT_DATE_IGNORE_PATTERN.test(name) ||
          EXPLICIT_DATE_PATTERNS.some((p) => p.test(name))
        ) {
          continue;
        }
        seenReplyFeatures.add(lower);

        const uncertain =
          phrase.tentative ||
          clauseCondition !== null ||
          isTentative ||
          clauseRelease === 'later' ||
          /\?\s*$/.test(text);
        const cond =
          clauseCondition ??
          (isTentative || clauseRelease === 'later'
            ? extractTentativeCondition(text)
            : null);
        const featEv =
          makeSubEvidence(reply, clause, phrase.start, phrase.end) ?? clauseEv;
        const subject = capitalizeFirst(name);
        const exclusion = currentProject.findings.find(f =>
          f.kind === 'exclusion' && f.evidenceStatus === 'Confirmed' &&
          (f.release === 'unknown' || clauseRelease === 'unknown' || f.release === clauseRelease) &&
          f.value.replace(/^excluded:\s*/i, '').replace(/^(?:a|an|the)\s+/i, '').trim().toLowerCase() === lower);

        const newFeatureFinding = emitNewFinding({
          field: 'featureScope',
          subject,
          kind: uncertain ? 'constraint' : 'deliverable',
          value:
            clauseRelease === 'later'
              ? `${subject} tentatively planned for later`
              : name,
          owner: uncertain ? 'unknown' : 'freelancer',
          release: clauseRelease,
          condition: cond,
          evidenceStatus: uncertain || exclusion ? 'Unclear' : 'Confirmed',
          evidence: [featEv],
        });
        if (exclusion) {
          emitChange({field: 'featureScope', subject, kind: 'conflict',
            sentValue: lookupSentValue(sentSnapshot, exclusion), currentDraftValue: exclusion.value,
            replyQuote: featEv.quote, evidence: featEv, linkedFindingId: exclusion.findingId, resolution: 'open'});
          emitOpenDecision({field: 'featureScope', subject, release: clauseRelease, hasConflict: true,
            possibleFeeChange: true, affectedFindingIds: [exclusion.findingId, newFeatureFinding.findingId],
            affectedFindingRevisions: { [exclusion.findingId]: exclusion.findingRevision,
              [newFeatureFinding.findingId]: newFeatureFinding.findingRevision }, sourceOrder});
          continue;
        }

        emitChange({
          field: 'featureScope',
          subject,
          kind: 'added',
          sentValue: null,
          currentDraftValue: null,
          replyQuote: featEv.quote,
          evidence: featEv,
          linkedFindingId: newFeatureFinding.findingId,
          resolution: 'open',
        });

        if (clauseRelease !== 'later') {
          if (newFeatureFinding.evidenceStatus === 'Confirmed') {
            markSupersededDecisionsByField('launchScope', { onlyMissing: true });
          } else {
            emitOpenDecision({
              field: 'featureScope',
              subject,
              release: clauseRelease,
              hasConflict: false,
              possibleFeeChange: true,
              affectedFindingIds: [newFeatureFinding.findingId],
              affectedFindingRevisions: {
                [newFeatureFinding.findingId]: newFeatureFinding.findingRevision,
              },
              sourceOrder,
            });
          }
        }
      }
    }
  }

  // Handle explicit budget updates (including confirmed amounts like "budget is ₹45,000")
  // before the estimate-only fallback so multi-change replies never drop budget revisions.
  const REPLY_BUDGET_PATTERN =
    /\b(?:(?:our|the|total|updated|new|revised|max(?:imum)?)\s+)?(?:budget(?:\s+(?:cap|ceiling|limit))?|spend)\b(?:\s*[:=]|\s+(?:is|will\s+be|has\s+changed\s+to|changed\s+to|updated\s+to|increased\s+to|raised\s+to|lowered\s+to|reduced\s+to|now|can\s+be|might\s+be|may\s+be|could\s+be|would\s+be|should\s+be|still|around|about|approx(?:imately)?|roughly|up\s+to|under|at\s+most|at\s+least))*\s*((?:₹|\$|£|€|\b(?:Rs\.?|INR|USD|GBP|EUR))\s*\d+(?:,\d{2,3})*(?:\.\d+)?(?:\s*k)?|\d+(?:,\d{2,3})*(?:\.\d+)?(?:\s*k)?\s*(?:₹|\$|£|€|\b(?:Rs\.?|INR|USD|GBP|EUR|rupees?|dollars?|pounds?|euros?)))(?:\s+(?:roughly|approx(?:imately)?|or\s+so|give\s+or\s+take|ideally|preferably|ish|max(?:imum)?))?(?![\p{L}\p{N}])/iu;

  const parseNormalizedAmount = (raw: string): { value: number; unit: string } | null => {
    const m = /(₹|\$|£|€|\b(?:Rs\.?|INR|USD|GBP|EUR|rupees?|dollars?|pounds?|euros?))?\s*(\d[\d,]*(?:\.\d+)?)\s*(k)?\s*(₹|\$|£|€|\b(?:Rs\.?|INR|USD|GBP|EUR|rupees?|dollars?|pounds?|euros?))?/iu.exec(raw);
    if (!m) return null;
    const base = Number(m[2]!.replace(/,/g, ''));
    if (!Number.isFinite(base)) return null;
    const rawUnit = (m[1] ?? m[4] ?? '').toLowerCase().replace(/\.$/, '');
    const unit =
      rawUnit === '₹' || rawUnit === 'rs' || rawUnit === 'inr' || rawUnit.startsWith('rupee') ? 'INR'
      : rawUnit === '$' || rawUnit === 'usd' || rawUnit.startsWith('dollar') ? 'USD'
      : rawUnit === '£' || rawUnit === 'gbp' || rawUnit.startsWith('pound') ? 'GBP'
      : rawUnit === '€' || rawUnit === 'eur' || rawUnit.startsWith('euro') ? 'EUR'
      : rawUnit;
    return { value: m[3] ? base * 1000 : base, unit };
  };

  for (const {clause, sourceOrder} of instructions) {
    const text = clause.text;
    if (isPromptInjection(text) || MULTI_CLAUSE_GREETING_PATTERN.test(text)) continue;
    const pendingBudget = undecidedBudget.exec(text);
    const match = REPLY_BUDGET_PATTERN.exec(text) ??
      (pendingBudget && {0:pendingBudget[0],1:pendingBudget[0],index:pendingBudget.index});
    if (!match || !match[1]) continue;
    if (/\b(?:not|don['’]?t|do\s+not|no|cannot|can['’]?t|won['’]?t|never|if\s+we\s+have)\b[^,;.!?]{0,25}$/i.test(text.slice(0, match.index))) {
      continue;
    }
    const mStart = match.index;
    const amountEnd = mStart + match[0].trimEnd().length;
    const mEnd = /^[.!?]$/.test(text.slice(amountEnd)) ? text.length : amountEnd;
    if (changes.some(c => c.field === 'budget' && c.evidence &&
        c.evidence.start < clause.start + mEnd && c.evidence.end > clause.start + mStart)) {
      continue;
    }
    const ev = makeSubEvidence(reply, clause, mStart, mEnd);
    if (!ev) continue;
    const newAmt = parseNormalizedAmount(match[1]);
    const budgetCandidates = currentProject.findings.filter(
      f => f.field === 'budget' && f.kind !== 'exclusion' && f.owner !== 'freelancer' &&
        !updatedFindingIds.has(f.findingId),
    );
    const existingBudget =
      budgetCandidates.find(f => f.evidence.length > 0) ?? budgetCandidates[0];
    const hasPriorValue = !!existingBudget && existingBudget.evidenceStatus !== 'Missing' && existingBudget.evidence.length > 0;
    const oldAmt = hasPriorValue ? parseNormalizedAmount(existingBudget.value) : null;
    // The fallback below handles concrete estimates. Other modal wording
    // still needs a budget row, with the original hedge and an open decision.
    if (estimates(ev.quote).some(concreteEstimate)) continue;
    const isEstimate = /\b(?:could|might|may|can|would|should|around|about|approx(?:imately)?|roughly|or\s+so|give\s+or\s+take|ideally|preferably|up\s+to|under)\b/i.test(ev.quote);
    if (hasPriorValue && oldAmt !== null && newAmt !== null && oldAmt.value === newAmt.value && oldAmt.unit === newAmt.unit) {
      continue;
    }
    const field = 'budget' as const;
    const subject = existingBudget?.subject ?? 'Project budget';
    const release = existingBudget?.release ?? detectRelease(text);
    const cond = extractCondition(text);
    const evidenceStatus: Finding['evidenceStatus'] = hasPriorValue || !!pendingBudget || isEstimate || cond || text.includes('?')
      ? 'Unclear' : 'Confirmed';
    const candidate = emitNewFinding({
      field,
      subject,
      kind: 'budget',
      owner: 'unknown',
      release,
      condition: cond,
      evidenceStatus,
      evidence: [ev],
      value: ev.quote,
    });
    if (!hasPriorValue) {
      markSupersededDecisionsByField(field, { onlyMissing: true });
    } else if (existingBudget) {
      rootInvalidatedIds.push(existingBudget.findingId);
    }
    emitChange({
      field,
      subject,
      kind: hasPriorValue ? 'conflict' : 'added',
      sentValue: lookupSentValue(sentSnapshot, existingBudget),
      currentDraftValue: existingBudget?.value ?? null,
      replyQuote: ev.quote,
      evidence: ev,
      linkedFindingId: hasPriorValue && existingBudget ? existingBudget.findingId : candidate.findingId,
    });
    if (hasPriorValue && existingBudget) {
      emitOpenDecision({
        field,
        subject,
        release,
        hasConflict: true,
        possibleFeeChange: true,
        affectedFindingIds: [existingBudget.findingId, candidate.findingId],
        affectedFindingRevisions: {
          [existingBudget.findingId]: existingBudget.findingRevision,
          [candidate.findingId]: candidate.findingRevision,
        },
        sourceOrder,
      });
    } else if (evidenceStatus === 'Unclear') {
      emitOpenDecision({
        field,
        subject,
        release,
        hasConflict: false,
        possibleFeeChange: true,
        affectedFindingIds: [candidate.findingId],
        affectedFindingRevisions: { [candidate.findingId]: candidate.findingRevision },
        sourceOrder,
      });
    }
  }

  // Some replies contain just an estimate ("budget around £500") or a terse
  // correction. Do not silently lose these when the specialist parsers abstain.
  // Require one unambiguous unit before reopening an existing quantity.
  const remaining = instructions.flatMap(({clause, sourceOrder}) =>
    uncoveredDetails(clause, changes).map(detail => ({...detail, sourceOrder, context:clause.text})));
  for (const {part:clause, signal, sourceOrder, context} of remaining) {
    const text = clause.text;
    const correction = /\b(?:make (?:it|that)|change (?:it|that) to|instead|actually)\b/i.test(context);
    const addition = /^(?:please\s+)?(?:also\s+)?(?:add|include)\s+\d+\s+[\p{L}]/iu.test(text.trim());
    if (!signal && !correction && !addition) continue;
    const ev = makeClauseEvidence(reply, clause);
    if (!ev || ev.quote.length > 500) continue;
    // Vague timing alone ("Talk soon") is not a project change. The dates
    // pass above checks the surrounding words for a delivery or launch cue.
    if (signal?.type === 'timing' && !concreteEstimate(signal) &&
        !correction && !addition &&
        !/\b(?:deliver\w*|launch|finish|due|go live|deadline|complete|ready)\b/i.test(text)) continue;
    const qtyTokens = extractQuantityTokens(text);
    const unit = qtyTokens.length === 1
      ? /^\s+([\p{L}][\p{L}-]*)\b/u.exec(text.slice(qtyTokens[0]!.end))?.[1]?.toLowerCase()
      : undefined;
    const money = signal?.type === 'amount';
    const date = signal?.type === 'timing';
    const candidates = currentProject.findings.filter(f => {
      if (!f.evidence.length || f.kind === 'exclusion') return false;
      if (money || date) return f.field === (money ? 'budget' : 'launchDate');
      if (!unit || !correction || f.kind !== 'deliverable' || parseQuantityNumber(f.value) === null) return false;
      return f.value.toLowerCase().split(/\s+/).includes(unit) && hasQuantityDifference(f.value, text);
    });
    const old = candidates.length === 1 ? candidates[0] : undefined;
    if (!old && !signal && !addition) continue;
    const field = old && isQuestionField(old.field) ? old.field : money ? 'budget' : date ? 'launchDate' : 'featureScope';
    const subject = old?.subject ?? (money ? 'Budget' : date ? 'Delivery deadline' :
      signal ? 'Estimated quantity' : 'Additional work');
    const release = old?.release ?? detectRelease(context);
    const candidate = emitNewFinding({field, subject, kind:'constraint', owner:'unknown', release,
      condition:extractCondition(context), evidenceStatus:'Unclear', evidence:[ev], value:ev.quote});
    if (money || date) markSupersededDecisionsByField(field, {onlyMissing:true});
    if (old) rootInvalidatedIds.push(old.findingId);
    emitChange({field, subject, kind:old ? 'conflict' : 'added',
      sentValue:lookupSentValue(sentSnapshot, old), currentDraftValue:old?.value ?? null,
      replyQuote:ev.quote, evidence:ev, linkedFindingId:old?.findingId ?? candidate.findingId});
    const affected = old ? [old, candidate] : [candidate];
    emitOpenDecision({field, subject, release, hasConflict:!!old, possibleFeeChange:!date,
      affectedFindingIds:affected.map(f => f.findingId),
      affectedFindingRevisions:Object.fromEntries(affected.map(f => [f.findingId, f.findingRevision])),
      sourceOrder});
  }

  for (const f of newFindings) {
    if (f.evidenceStatus !== 'Unclear' || !isQuestionField(f.field) || f.condition) continue;
    const quote = f.evidence[0]?.quote ?? '';
    const detected = estimates(quote).find(concreteEstimate);
    const estimate = f.field === 'budget' && detected ? {...detected, type:'amount' as const} : detected;
    if (!estimate) continue;
    let index = newOpenDecisions.findIndex(d => d.affectedFindingIds.includes(f.findingId));
    if (index < 0) {
      index = newOpenDecisions.length;
      emitOpenDecision({field:f.field, subject:f.subject, release:f.release, hasConflict:false,
        possibleFeeChange:estimate.type !== 'timing', affectedFindingIds:[f.findingId],
        affectedFindingRevisions:{[f.findingId]:f.findingRevision}, sourceOrder:null});
    }
    const decision = newOpenDecisions[index]!;
    if (!decision.hasConflict) newOpenDecisions[index] = {...decision, suggestedQuestion:estimateQuestion(estimate, quote)};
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
    findings: [...newFindings, ...restored.filter(f => !newFindings.some(n => n.field === f.field))],
    updatedFindings,
    openDecisions: [...newOpenDecisions, ...retainedPriorDecisions],
    invalidatedFindingIds,
    preservedFindingIds,
    checksExecuted: [...ALLOWED_CHECKS],
    isBareAcknowledgement: false,
  };
}
