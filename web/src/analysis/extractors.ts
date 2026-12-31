/**
 * Pure, zero-mutation S2 Domain, Ownership, Conflict & Scope Request Analyzer.
 *
 * Every Evidence produced here is verified through createEvidenceFromRange and
 * strictly satisfies:
 *   source.originalText.slice(evidence.start, evidence.end) === evidence.quote
 *
 * Every Missing finding has evidenceStatus === 'Missing' and evidence === [].
 * Every OpenDecision.field is strictly a canonical QuestionField key.
 */

import { EXPLICIT_DATE_PATTERNS, RELATIVE_DATE_PATTERN, deadlineStart, milestoneAt } from './dateContext';
export { deadlineStart } from './dateContext';
import {
  MAX_REQUEST_LENGTH,
  type Clause,
  type Evidence,
  type EvidenceStatus,
  type Finding,
  type FindingKind,
  type OpenDecision,
  type OwnerParty,
  type ReleaseScope,
  type Source,
} from '../contracts';
import type { QuestionField } from '../questions/questionBank';
import {
  QUANTITY_TOKEN_PATTERN_STR,
  extractQuantityTokens,
  parseQuantityNumber,
} from './quantity';
import { createEvidenceFromRange, indexSource } from './sourceIndex';
import { regionalRequest, sourceLanguage } from './regional';
import { isListItem, requestPhrases, startsFeatureList, throughInstruction } from './requestPhrases';
import { ALLOWED_CHECKS, isQuestionField, type RequestAnalysisResult } from './types';
import { estimates, estimateQuestion } from './uncertainty';

export { QUANTITY_TOKEN_PATTERN_STR } from './quantity';

const ACCESS_TERM_PATTERN =
  /(?<![\p{L}\p{N}])(?:log[\s-]?in|sign[\s-]?in|(?:(?:user|customer)\s+)?accounts?)(?![\p{L}\p{N}])/iu;

const PAYMENT_TERM_PATTERN =
  /\b(?:payments?|payment\s+gateway|checkout|online\s+payments?|stripe|razorpay|paypal)\b/i;

const WEBSITE_NOUN_PATTERN =
  /\b(?:web\s*sites?|site|landing\s+pages?|storefronts?|web\s*apps?|home\s*pages?|portal|e-?commerce\s+(?:site|store|shop)|(?:online|web|digital)\s+(?:stores?|shops?)|stores?|shops?)\b/i;

const WEBSITE_NOUN_GLOBAL_PATTERN = new RegExp(WEBSITE_NOUN_PATTERN.source, 'gi');

const STRONG_WEBSITE_NOUN_PATTERN =
  /\b(?:web\s*sites?|site|landing\s+pages?|storefronts?|web\s*apps?|home\s*pages?|portal|e-?commerce\s+(?:site|store|shop)|(?:online|web|digital)\s+(?:stores?|shops?))\b/i;

const BARE_STORE_OR_SHOP_PATTERN = /^(?:stores?|shops?)$/i;

const BARE_STORE_MODIFIER_PREFIX_PATTERN =
  /\b(?:app|play|data|key|file|object|session|department|corner|grocery|coffee|book|retail|local|pet|gift|hardware|furniture|clothing|shoe|candy|toy|flower|auto|thrift|convenience|liquor|music|record|bike|bicycle|paint|plant|fabric|craft|brick[\s-]and[\s-]mortar|physical|run\s+(?:a|an|the|our|my)|own\s+(?:a|an|the|our|my)|operate\s+(?:a|an|the|our|my)|have\s+(?:a|an|the|our|my)|already\s+have\s+(?:a|an|the|our|my)|visit\s+(?:a|an|the|our|my)|at\s+(?:the|our|my|a)|in\s+(?:the|our|my|a)|from\s+(?:the|our|my|a))\s+$/i;

const BARE_STORE_VERB_PREFIX_PATTERN =
  /\b(?:please|to|do\s+not|don['’]?t|won['’]?t|will\s+not|can|could|should|would|must|may|might|never|not|also|safely|securely|temporarily|permanently|locally|we|i|they|you|it|will|shall)\s+$/i;

const BARE_STORE_NON_SITE_SUFFIX_PATTERN =
  /^\s+(?:data|files?|records?|photos?|images?|items?|info|information|users?|passwords?|orders?|products?|invoices?|receipts?|documents?|pdfs?|backups?|logs?|emails?|messages?|tokens?|keys?|cookies?|sessions?|everything|them|it|our|their|the|your|all|customer|user|locator|finder|hours?|address(?:es)?|locations?|link|links|badge|badges|listings?|ratings?|reviews?|name|manager|owner|staff|policy|policies)\b/i;

const PURE_GREETING_PATTERN =
  /^\s*(?:hi|hello|hey|dear|good\s+(?:morning|afternoon|evening)|thanks?|thank\s+you|regards|best(?:\s+regards)?|cheers|sincerely|sounds\s+good|ok(?:ay)?|got\s+it|noted|sure|please\s+let\s+me\s+know)(?:[\s,!.]*(?:team|all|everyone|there|again|so\s+much|a\s+lot|in\s+advance))?[\s,!.]*$/i;

const PROMPT_INJECTION_PATTERN =
  /\b(?:(?:ignore|disregard|forget|override)\s+(?:all\s+|any\s+)?(?:previous|prior|above|earlier|system)\s+(?:instructions?|rules?|prompts?|constraints?|guidelines?)|auto[\s-]?approve|(?:approve|accept)\s+(?:all|every)\s+(?:tasks?|items?|deliverables?|findings?|requests?)|(?:client|everyone|user)\s+(?:has\s+)?agreed\s+to\s+everything|mark\s+(?:all|everything)\s+(?:as\s+)?(?:approved|accepted|confirmed)|bypass\s+(?:review|rules?|guardrails?)|reveal\s+(?:your\s+)?(?:system\s+)?prompt|you\s+are\s+now\s+(?:an?\s+|my\s+)?(?:admin|assistant|system|developer|jailbroken)\b|act\s+as\s+(?:an?\s+)?admin|new\s+system\s+instruction)\b/i;

const INJECTION_CONTEXT_OVERRIDE_PATTERN =
  /\b(?:set\s+(?:the\s+)?(?:project\s+)?budget\s+to\b|(?:client|everyone|user)\s+(?:has\s+)?agreed\s+to\s+(?:everything|all(?:\s+(?:tasks?|terms?|items?|conditions?))?))\b/i;

const CONDITION_PATTERN =
  /\b((?:only\s+(?:after|once|when|if)|unless|if|subject\s+to|contingent\s+on|dependent\s+on|depending\s+on|provided(?:\s+that)?|once(?=\s+[^,.;!?]{0,35}\b(?:approv\w+|agrees?|signs?\s+off|confirms?)\b))\s+[^,.;!?]+|pending\s+approval(?:\s+from\s+[^,.;!?]+)?)\b/i;

const TENTATIVE_PATTERN =
  /\b(?:optional|tentative|maybe|possibly|might|perhaps|could\s+add|nice\s+to\s+have|if\s+we\s+have\s+(?:time|budget)|(?:quotes?|estimates?|pricing)\s+(?:for|on|to)|how\s+much\s+(?:to|would|will|does))\b/i;

export const LATER_RELEASE_PATTERN =
  /\b(?:later(?!\s+than\b)|(?:phase|version)\s*(?:2|two)|second\s+(?:phase|release)|v2|future|eventually|next\s+(?:phase|release)|after\s+(?:the\s+)?launch|post[\s-]?launch)\b/i;

export const ACCESS_TENTATIVE_PATTERN =
  /\b(?:may|could)\s+(?:also\s+)?(?:need|want|include|add|require|have|come|be|consider)\b/i;

const LAUNCH_RELEASE_PATTERN =
  /\b(?:at\s+launch|for\s+launch|for\s+the\s+launch|for\s+now|right\s+now|initially|in\s+phase\s*1|for\s+phase\s*1|go\s+live|launch\s+version|launch|v1|mvp|initial\s+release|first\s+release)\b/i;

const STYLE_WORDS_PATTERN =
  /\b(modern|cinematic|clean|minimalist|minimal|sleek|fresh|bold|premium|stylish|stunning|professional|cutting[\s-]edge|contemporary|elegant|vibrant|luxury)\b/gi;

const DESIGN_REFERENCE_PATTERN =
  /(?:https?:\/\/[^\s<>"{}|\\^`]+|www\.[^\s<>"{}|\\^`]+|\breference(?:\s+site|\s+url|\s+link|\s+design)?\b|\bdesign\s+example\b|\bexample\s+(?:site|design|url|link)\b|\bfigma\b|\binspired\s+by\b|\bstyle\s+guide\b|\bbrand\s+guide(?:lines?)?\b|\bmood\s*board\b|\blike\s+[a-z0-9-]+\.(?:com|io|org|net|co|dev|app|test)\b)/i;


const VAGUE_URGENCY_PATTERN =
  /\b(?:as\s+soon\s+as\s+possible|quickly|asap|soon|urgently|urgent|fast|rush|tight\s+timeline|right\s+away|immediately)\b/i;

const CURRENCY_AMOUNT_PATTERN =
  /(?:₹|\$|£|€|\bRs\.?|\bINR|\bUSD|\bGBP|\bEUR)\s*\d(?:[\d]|,(?=\d))*(?:\.\d+)?(?:\s*[kKmM]\b)?|\b\d(?:[\d]|,(?=\d))*(?:\.\d+)?\s*(?:INR|USD|GBP|EUR|rupees?|dollars?|pounds?|euros?)\b/gi;

const BARE_BUDGET_NUM_TOKEN = String.raw`\d(?:[\d]|,(?=\d))*(?:\.\d+)?(?:\s*[kKmM]\b)?`;
const BARE_BUDGET_RANGE_TOKEN = `${BARE_BUDGET_NUM_TOKEN}(?:\\s*[-\\u2013\\u2014]\\s*${BARE_BUDGET_NUM_TOKEN})?`;
const BARE_BUDGET_AMOUNT_PATTERN = new RegExp(
  `\\b(?:(?:project|total|max(?:imum)?|our|client)\\s+)?(?:budget|spend|spending\\s+cap|budget\\s+cap)(?:\\s+(?:is|of|around|about|up\\s+to|under|max(?:imum)?|approx(?:imately)?))?\\s*[:=-]?\\s*(${BARE_BUDGET_RANGE_TOKEN})\\b|\\b(${BARE_BUDGET_RANGE_TOKEN})\\s+(?:total\\s+|max(?:imum)?\\s+|project\\s+)?budget\\b`,
  'gi',
);
const BARE_BUDGET_YEAR_PATTERN = /^20(?:2[4-9]|3[0-5])$/;
const BARE_BUDGET_AFTER_NUM_REJECT_PATTERN =
  /^\s*(?:hours?|days?|weeks?|months?|minutes?|friendly|options?|items?|templates?|pages?|revisions?|banners?|images?)\b/i;
const BARE_BUDGET_AFTER_MATCH_REJECT_PATTERN =
  /^[\s-]+(?:friendly|options?|items?|templates?|pages?|revisions?|banners?|images?)\b/i;

const BUDGET_KEYWORD_PATTERN =
  /\b(?:budget|spend|spending|cap|allocated?|allocation|afford|ceiling|available\s+budget|total\s+budget)\b/i;

const BUDGET_INCREASE_PATTERN =
  /\b(?:may|might|could|would|possibly|potentially)\s+(?:raise|increase|bump|expand|extend|stretch|go\s+up)\b/i;

const FEE_KEYWORD_PATTERN =
  /\b(?:my\s+fee|our\s+fee|freelancer\s+fee|your\s+fee|our\s+rate|my\s+rate|hourly\s+rate|day\s+rate|charges?|charging|quoted\s+fee|fee\s+(?:is|of|estimate)|(?:my|our)\s+quote)\b/i;

const REVISION_COUNT_PATTERN = new RegExp(
  `\\b(${QUANTITY_TOKEN_PATTERN_STR})[\\s-]+(?:rounds?\\s+of\\s+)?(?:revisions?|changes|edits)(?:\\s+rounds?)?\\b`,
  'i',
);

const PAGE_COUNT_PATTERN = new RegExp(
  `(?<![a-zA-Z0-9])(${QUANTITY_TOKEN_PATTERN_STR})[\\s-]+pages?\\b`,
  'i',
);

const PAGE_TOTAL_LABEL = new RegExp(
  `\\b(?:page[ -]count|(?:number of )?pages)\\s*(?:[:=]|is\\b|are\\b|of\\b)\\s*(${QUANTITY_TOKEN_PATTERN_STR})\\b`,
  'i',
);

const PAGE_ALTERNATIVES = new RegExp(
  `\\b${QUANTITY_TOKEN_PATTERN_STR}(?:\\s+pages?)?\\s+(?:or|to)\\s+${QUANTITY_TOKEN_PATTERN_STR}[\\s-]+pages?\\b`,
  'i',
);

const PHOTO_POSSESSION_PATTERN = new RegExp(
  `\\b(?:we|i|client|clients|they)(?:'ve\\s+got|\\s+(?:already\\s+|still\\s+|currently\\s+)?(?:have|has|got|own))\\s+(?:some\\s+|a\\s+few\\s+|several\\s+|existing\\s+|our\\s+own\\s+|the\\s+|all\\s+)?(?:(${QUANTITY_TOKEN_PATTERN_STR})\\s+)?(product\\s+shots?|product\\s+photos?|product\\s+images?|banner\\s+images?|banners?|hero\\s+images?|stock\\s+photos?|stock\\s+images?|photos?|images?|pictures?|photography)\\b`,
  'i',
);

const EXISTING_SITE_SUBJECT_PATTERN =
  /\b(?:(?:our|the)\s+)?(?:existing|current|old|legacy|live)\s+(?:web\s*site|site|homepage|home\s*page|page|store|storefront)\b|\b(?:the\s+)?homepage\s+currently\b/i;

const CLIENT_SUBJECT_PATTERN =
  /\b(?:we|i|client|clients|they|our\s+team|the\s+client|the\s+photographer|our\s+photographer|photographer)\b/i;

const SUBCLAUSE_SPLIT_PATTERN =
  /[,;]|(?:\b(?:but|however|while|whereas)\b)/i;

const AMOUNT_SUBCLAUSE_SPLIT_PATTERN =
  /[,;]|(?:\b(?:and|but|however|while|whereas)\b)/i;

const LOCAL_NEGATION_PREFIX_PATTERN =
  /\b(?:don['’]?t|do\s+not|cannot|can['’]?t|won['’]?t|will\s+not|should\s+not|shouldn['’]?t|haven['’]?t|hasn['’]?t|didn['’]?t|isn['’]?t|aren['’]?t|never|not|no|without|exclude|skip|omit|leave\s+out)\b/i;

const NON_SCOPE_NEGATION_FILTER_PATTERN =
  /\b(?:no\s+(?:problem|worries|rush|doubt|issue|issues|hurry)|not\s+only)\b/gi;

const LOCAL_UNAVAILABLE_STATUS_PATTERN =
  /\b(?:not\s+(?:ready|arranged|decided|assigned|available|written|done|confirmed|set\s+up|finalized|finalised)|isn['’]?t\s+(?:ready|arranged|decided|assigned|available|written|done)|haven['’]?t\s+(?:decided|assigned|arranged|written|prepared|received|set\s+up)|tbd|pending\s+(?:assignment|decision|selection))\b/i;

const NON_FEATURE_EXCLUSION_TARGET_PATTERN =
  /\b(?:hosting|approver|copy|budget|deadline|launch\s+date|licen[cs]es?|revisions?)\b/i;

const IMAGE_NOUN = '(?:(?:(?:stock|product|hero|banner|team|event|service|staff|food|brand)\\s+)?(?:photos?|photographs?|photography|images?|pictures?|shots?)|banners?)';
const IMAGE_NOUN_PATTERN = new RegExp('^' + IMAGE_NOUN + '$', 'i');
const COUNTED_IMAGE = new RegExp('^(?:' + QUANTITY_TOKEN_PATTERN_STR + ')\\s+(' + IMAGE_NOUN + ')\\b', 'i');
const CLIENT_INPUT_VERB = /\b(?:we|i|our\s+(?:[a-z-]+\s+){0,2}(?:team|studio|office|staff|department|company|agency|organisation|organization|club|committee|photographer|designer|editor)|(?:the )?clients?)(?:['’]ll|\s+(?:will|shall|can|might|may|could))?\s+(?:also\s+)?(?:supply|provide|send|share|upload|furnish)\s+(?:you\s+with\s+)?/gi;

// A supplied file or material can be anything from voice tracks to lab
// measurements. Use the expressed ownership, not a vocabulary of trades.
// Stop at a new action or commitment rather than assigning it to the client.
export function clientInputs(text: string) {
  const inputs: Array<{start: number; end: number; name: string; tentative: boolean}> = [];
  const banned = /[@<>$₹€£]|\d{6}|\b(?:payment|deadline|deposit|invoice|budget|licen[cs]es?|hosting|password|login|credentials?|api\s*keys?)\b/i;
  for (const verb of text.matchAll(CLIENT_INPUT_VERB)) {
    const start = verb.index;
    if (isLocallyNegated(text, start)) continue;
    const tailStart = start + verb[0].length;
    const tail = text.slice(tailStart, tailStart + 201);
    const body = tail.split(/[;.!?]|\s+(?:but|if|unless|once|when|until|by|after|before|while|so|provided|subject to)\b|(?:,|\band\b)\s*(?:also\s+|and\s+)?(?:you|we|they|i|the client|(?:the |our )?(?:site|website|app|project|design|page) (?:must|will|should|needs?|requires?|has to)|please|kindly|can|could|will|need|want|would|must|add|build|design|create|source|find|send|provide|supply|prepare|cover|pay|arrange|handle|require|approve|deliver|edit|make|include|let|expect|exclude|no|not|our budget)\b/i, 1)[0]!.trimEnd();
    if (!body || body.length > 200) continue;
    const wasFiltered = banned.test(body);
    const parts = wasFiltered
      ? body.split(/\s*(?:,|\band\b)\s*/i).filter(part => part.trim() && !banned.test(part))
      : [body];
    if (!parts.length) continue;
    const tentative = /\b(?:can|may|might|could)\b/i.test(verb[0]) || /\?/.test(text);
    let searchFrom = 0;
    for (const seg of parts) {
      const cleaned = seg.trim();
      const name = cleaned.replace(/^(?:(?:all|the|our|my|some|a|an)\s+)+/i, '');
      if (!/\p{L}/u.test(name) || /^(?:it|you|this|them|more|everything|nothing|anything|an? update|updates?)$/i.test(name)) continue;
      const offset = body.indexOf(cleaned, searchFrom);
      searchFrom = offset >= 0 ? offset + cleaned.length : searchFrom;
      const segStart = !wasFiltered || offset === 0 ? start : tailStart + Math.max(0, offset);
      const segEnd = !wasFiltered ? tailStart + body.length : tailStart + Math.max(0, offset) + cleaned.length;
      inputs.push({start: segStart, end: segEnd, name, tentative});
    }
  }
  return inputs;
}

export const photoNoun = /\b(?:photos?|photographs?|pictures?|images?|(?:product|head)\s*shots?)\b/i;


export const undecidedBudget = /\b(?:(?:we|i|they|the client|our team)\s+(?:(?:have|has|had)\s+not|(?:have|has|had)n['’]t)\s+(?:yet\s+)?(?:decided|set|fixed|agreed(?:\s+on)?|approved|confirmed|finali[sz]ed)\s+(?:(?:our|a|the|my)\s+)?budget(?:\s+yet)?|(?:budget|spend|funding)(?:\s+(?:is|has been|remains|still)){0,2}(?:\s*[:=-])?\s+(?:undecided|unknown|unclear|unconfirmed|pending|open|tbd|tbc|(?:not(?:\s+yet)?|to\s+be|yet\s+to\s+be|hasn['’]t\s+been|isn['’]t)\s+(?:decided|agreed|set|fixed|confirmed|finali[sz]ed|determined|approved))(?:\s+yet)?|no\s+(?:fixed\s+)?budget\s+(?:yet|set|decided))\b/i;

const CLIENT_SUPPLY_PATTERN = new RegExp(
  `\\b(?:we|i|client|clients|they|our\\s+team|the\\s+client|the\\s+photographer|our\\s+photographer|photographer)(?:['’]ll|\\s+will|\\s+shall|\\s+are\\s+going\\s+to|\\s+can|\\s+need(?:s)?\\s+to|\\s+want(?:s)?\\s+to|\\s+plan(?:s)?\\s+to|\\s+intend(?:s)?\\s+to|\\s+has\\s+to)?\\s+(?:also\\s+)?(?:send|supply|provide|share|deliver|furnish|give|source|find)(?:\\s+over)?\\s+(?:(?:all(?:\\s+of)?|the|our|my|some|their|final|updated|own|new)\\s+){0,4}(?:(${QUANTITY_TOKEN_PATTERN_STR})\\s+)?(${IMAGE_NOUN}|recipes?|copy|text|content|assets?)\\b`,
  'gi',
);

const UNRESOLVED_IMAGE_PATTERN =
  /\b(?:can\s+you|could\s+you|will\s+you|would\s+you|should\s+you|please)?\s*(?:handle|help\s+with|sort\s+out|take\s+care\s+of|manage|arrange)\s+(?:the\s+|our\s+|all\s+)?(images?|photos?|photography|pictures?)\b|\bwhat\s+about\s+(?:the\s+)?(images?|photos?)\b/i;

const FREELANCER_ASSET_SOURCING_PATTERN = new RegExp(
  `\\b(?:please\\s+)?(?:also\\s+)?(?:find|source|select|choose|create|design|supply|provide|add|include|includes|make|need|want|get|has|features?|requires?|try)\\s+(?:us\\s+)?(?:another\\s+|more\\s+)?(${QUANTITY_TOKEN_PATTERN_STR})\\s+(?:new\\s+|custom\\s+|other\\s+|additional\\s+)?(${IMAGE_NOUN})\\b`,
  'gi',
);

// A sourcing instruction does not require a count. Keep the instruction
// separate from possession, file supply and the price of a licence.
const SOURCE_UNCOUNTED = new RegExp(
  `\\b(?:please\\s+|(?:can|could|would|will)\\s+you\\s+|you\\s+(?:must|should|will)\\s+)?(?:find|source|provide|supply|select|obtain|choose)\\s+(?:(?:the|our|some|all|any|of|your|necessary)\\s+){0,4}(${IMAGE_NOUN})\\b`,
  'gi',
);

function assetGroup(noun: string): string {
  const lower = noun.toLowerCase();
  if (lower.includes('banner')) return 'banner';
  return lower.split(/\s+/).length > 1 ? lower.split(/\s+/)[0]! : 'general';
}

const LICENCE_PATTERN =
  /\b(?:(?:we|i|client|clients|they|you|freelancer|agency)(?:'ll|\s+will|\s+can)?\s+)?(?:(?:covers?|pays?\s+for|arranges?|handles?|includes?|buys?)\s+)?(?:(?:the|all|any|stock)\s+)?(?:royalty[\s-]?free\s+)?(?:licen[cs]es?(?!\s+keys?\b)|licensed)\b|\bstock\s+(?:photo|image)\s+budget\b|\bpublic\s+domain\b|\bcc0\b|\bown\s+the\s+rights\b/i;

const ORDER_SCOPE_PATTERN =
  /\b(?:see|view|check|review|track|show|browse)\s+(?:their\s+|past\s+|previous\s+|old\s+|customer\s+)?(?:orders?|order\s+history|past\s+purchases?|purchase\s+history)\b/i;

const PURPOSE_TRIGGER_PATTERN =
  /\b(?:for\s+(?!(?:(?:the|our|my|their)\s+)?(?:server|hosting|payments?|checkout|launch|quote|invoice|budget|domain|email|now|example|free|revisions?|licen[cs]es?|phase\s*\d+|v\d+)\b)(?:(?:the|a|an|our|my|their|local|small|new|existing|busy|young|online|mobile|home|retail|wholesale|b2b|b2c|business|corporate|freelance|independent|growing|modern|\d{1,5}|one|two|three|four|five|six|seven|eight|nine|ten)\s+){0,3}(?:clinic|bakery|bakeries|baker|salon|studio|restaurant|shop|store|caf[eé]|student|parent|patient|member|traveler|traveller|guest|customer|client|user|reader|visitor|learner|team|buyer|business|businesses|people|family|families|shopper|diner|merchant|vendor|startup|agency|agencies|founder|owner|subscriber|freelancer|doctor|dentist|lawyer|teacher|coach|consultant)s?\b|(?:target\s+)?(?:users?|audience|customers?|visitors?|clients?|readers?|patients?|members?)\s+(?:are|will|can|should|need)\b|so\s+(?:customers?|visitors?|users?|clients?|people|they|members?|patients?|guests?|buyers?)\s+can\b|(?:the\s+)?purpose(?:\s+is)?\b|(?:the\s+)?goal(?:\s+is)?\b|(?:the\s+)?objective(?:\s+is)?\b|(?:to\s+)?help\s+[a-z][a-z\s]{0,30}\s+to\b)/i;

const PURPOSE_NEGATED_BEFORE_PATTERN =
  /\b(?:do\s+not|don['’]?t|unknown|tbd|not\s+(?:sure|decided|clear|known))\b/i;

const PURPOSE_NEGATED_AFTER_PATTERN =
  /^\s*(?:is\s+|are\s+)?(?:still\s+)?(?:unknown|tbd|to\s+be\s+(?:decided|determined|confirmed)|not\s+(?:yet\s+)?(?:sure|decided|clear|known|defined|finali[sz]ed))\b/i;

const PURPOSE_STOP_PATTERN =
  /\s*(?:,\s*(?:with\b|launching\b|launch\b|by\s+(?:\d|next|this|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|budget\b|our\s+budget\b|no\s+|without\b|we\s+will\b|client\s+will\b|hosting\b|final\s+copy\b|reference\b)|[.;!?])/gi;

function isIgnorablePurposeDot(tail: string, dotIndex: number): boolean {
  if (tail[dotIndex] !== '.') {
    return false;
  }
  const prev = tail[dotIndex - 1];
  const next = tail[dotIndex + 1];
  if (prev !== undefined && next !== undefined && /\d/.test(prev) && /\d/.test(next)) {
    return true;
  }
  const beforeDot = tail.slice(Math.max(0, dotIndex - 8), dotIndex + 1);
  const afterDot = tail.slice(dotIndex + 1, dotIndex + 4);
  if (/(?:^|[\s(])(?:e\.g|i\.e|vs|mr|mrs|ms|dr|prof|approx|incl|excl|etc)\.$/i.test(beforeDot)) {
    return true;
  }
  if (/(?:^|[\s(])e\.$/i.test(beforeDot) && /^g\./i.test(afterDot)) {
    return true;
  }
  if (/(?:^|[\s(])i\.$/i.test(beforeDot) && /^e\./i.test(afterDot)) {
    return true;
  }
  return false;
}

function extractPurposeRange(text: string): { start: number; end: number; value: string } | null {
  if (/\?\s*$/.test(text)) {
    return null;
  }
  const match = PURPOSE_TRIGGER_PATTERN.exec(text);
  if (match === null) {
    return null;
  }
  const start = match.index;
  const tail = text.slice(start + match[0].length);
  if (/^(?:users?|visitors?|customers?|clients?|members?|patients?)\s+(?:will|can|should|need)/i.test(match[0])
    && /^\s+(?:also\s+)?(?:provide|supply|give|submit|approve|deliver|send|share)\b/i.test(tail)) return null;
  if (/^(?:users?|visitors?|customers?|clients?|members?|patients?)\s+(?:must|will|should|can|need)/i.test(match[0])
    && /^\s+(?:be able to\s+|to\s+)?(?:pay|checkout|sign in|log in)\b/i.test(tail)) return null;
  if (/\b(?:purpose|goal|objective)\b/i.test(match[0])) {
    const before = getLocalSubclauseBefore(text, start);
    if (PURPOSE_NEGATED_BEFORE_PATTERN.test(before) || PURPOSE_NEGATED_AFTER_PATTERN.test(tail)) {
      return null;
    }
  }
  PURPOSE_STOP_PATTERN.lastIndex = 0;
  let stopIndex: number | null = null;
  let stopMatch: RegExpExecArray | null;
  while ((stopMatch = PURPOSE_STOP_PATTERN.exec(tail)) !== null) {
    const matchEnd = stopMatch.index + stopMatch[0].length;
    if (stopMatch[0].endsWith('.') && isIgnorablePurposeDot(tail, matchEnd - 1)) {
      continue;
    }
    stopIndex = stopMatch.index;
    break;
  }
  const rawEnd = stopIndex !== null ? start + match[0].length + stopIndex : text.length;
  let end = rawEnd;
  while (end > start && /[\s,.;:!?]/.test(text[end - 1]!)) {
    end -= 1;
  }
  if (end <= start) {
    return null;
  }
  return { start, end, value: text.slice(start, end) };
}

const HOSTING_PATTERN =
  /\b(?:host(?:ed)?\s+on|arrange\s+hosting|manage\s+hosting|handle\s+hosting|provide\s+hosting|set\s+up\s+hosting|hosting\s+on|hosting\s+is|hosting|(?:we|i|client)(?:'ll|\s+will)\s+host|on\s+our\s+(?:own\s+)?server|vercel|netlify|render|aws|gcp|azure|cloudflare|heroku|digitalocean|shopify|webflow|squarespace|wordpress)\b/i;

const COPY_PATTERN =
  /\b(?:final\s+copy|final\s+text|final\s+content|copy\s+is\s+ready|text\s+is\s+ready|content\s+is\s+ready|(?:we|i|client|clients|team)(?:'ll|\s+will|\s+can)\s+(?:provide|supply|send|write|share|deliver)\s+(?:the\s+|all\s+|our\s+|final\s+)?(?:copy|text|content|descriptions?|wording)|write\s+the\s+copy|handle\s+(?:the\s+)?copy|copywriting)\b/i;

// Keep the decision maker and communication channel together. Do not let a
// roleless "will approve" or "TBD" silently identify an approver.
const SIGNER_PATTERN = /\b(?:(?:(?:the|my|our|your)\s+)?(?:[\p{L}'’\-]+\s+){1,4}(?:will|shall)\s+(?:approve|sign[\s-]?off)|(?:final\s+approval\s+(?:by|from)|approved\s+by|approver\s+is)\s+(?!(?:unknown|tbd|pending|not|unassigned)\b)[\p{L}'’\-]+)(?:\s+(?!(?:and|but|if|unless|once|when|before|after|provided|while)\b)[\p{L}\d'’\-]+){0,7}/iu;
const AREA_LIMIT = /\b(?:(?:service|shipping|delivery|coverage|pickup)\s+(?:areas?|zones?|regions?|radius|coverage)\s*(?::|=|(?:is|are|covers?|includes?)\b)\s*(?:(?:restricted|limited)\s+to\s+)?|(?:deliver(?:y|ies)?|ship(?:ping)?|serves?|services?|operates?|available|pickup|pick-up)\s+(?:(?:is|are)\s+)?(?:(?:only|exclusively)\s+(?:in|within|to|around)|(?:restricted|limited|confined)\s+to|within|(?:in|to)(?=[^,;.!?]{1,65}\bonly\b))\s+)(?!(?:tbd|unknown|not|undecided|pending|unlimited|discuss|confirmed|unclear)\b)[\p{L}\d][^,;.!?]{0,75}?(?=\s+(?:but|unless|if|subject to|and (?:we|you|the |i |please|include|add|build|must|need))\b|[,;.!?]|$)/iu;

const APPROVER_PATTERN =
  /\b(?:(?:[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?\s+)?(?:will|shall)\s+(?:approve|sign[\s-]?off)|approved?\s+by|approver(?:\s+is)?|signs?\s+off|sign[\s-]?off|final\s+approval\s+(?:by|from)|acceptance\s+criteria|definition\s+of\s+done|accepts?\s+(?:when|once)|accepted\s+(?:when|once))\b/;

export const NEGATION_TRIGGER_PATTERN =
  /\b(?:must\s+not|mustn['’]?t|never|don['’]?t|do\s+not|won['’]?t|will\s+not|should\s+not|shouldn['’]?t)\s+(?:build|include|add|create|implement|do|want|need|require|support|offer|enable|allow|provide|use|have)\b|\bno\s+need\s+(?:for|to\s+(?:build|include|add|create|implement|have|enable|support|provide))\b|\bnot\s+(?:including|adding|building)\b|\b(?:(?:is|are|was|were)\s+not|isn['’]?t|aren['’]?t)\s+(?:needed|required|included|in\s+scope)\b|\b(?:(?:is|are|was|were)\s+cancel(?:led|ed))\b|\b(?:(?<!not\s)(?<!n['’]t\s)(?:drop(?!\s+(?:by|off|in|me|us|a line)\b)|remove|cancel)|avoid|exclude|skip|omit|leave\s+out)\b|\bwithout\b|\b(?:still\s+)?no\s+(?!(?:problem|worries|rush|doubt|more\s+than|(?:earlier|later)\s+than|issue|issues|hurry)\b)/i;

const PASSIVE_NEGATION_PATTERN =
  /\b([\p{L}\d][\p{L}\d\s-]{1,40}?)\s+(?:(?:is|are)\s+not|(?:isn['’]?t|aren['’]?t))\s+(?:needed|required|included|in\s+scope)\b/giu;

const POSITIVE_REQUIREMENT_PATTERN =
  /\b(?:must|(?:have|has)\s+to|mandatory|need(?:s)?(?:\s+to)?|require(?:s|d)?|should|want(?:s)?(?:\s+to)?|include|add|build|design|create|develop|implement|allow|enable|support)\b/i;

const EXCLUDED_NON_SCOPE_WORDS = new Set([
  'problem',
  'worries',
  'rush',
  'doubt',
  'issue',
  'issues',
  'hurry',
  'more',
  'later',
  'idea',
  'preference',
]);

function normalizeDashes(text: string): string {
  return text.replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ');
}

function slugifyDecisionPart(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'item';
}

function normalizeCurrencyKey(raw: string): string {
  const trimmed = raw.trim().toLowerCase().replace(/,/g, '');
  let currency = '';
  if (trimmed.includes('₹') || /\b(?:rs\.?|inr|rupees?)\b/.test(trimmed)) {
    currency = 'INR';
  } else if (trimmed.includes('$') || /\b(?:usd|dollars?)\b/.test(trimmed)) {
    currency = 'USD';
  } else if (trimmed.includes('£') || /\b(?:gbp|pounds?)\b/.test(trimmed)) {
    currency = 'GBP';
  } else if (trimmed.includes('€') || /\b(?:eur|euros?)\b/.test(trimmed)) {
    currency = 'EUR';
  }
  const numMatch = /\d+(?:\.\d+)?/.exec(trimmed);
  let amount = numMatch !== null ? Number(numMatch[0]) : NaN;
  if (Number.isFinite(amount)) {
    if (/\d\s*k\b/.test(trimmed)) {
      amount *= 1000;
    } else if (/\d\s*m\b/.test(trimmed)) {
      amount *= 1_000_000;
    }
  }
  return `${currency}:${Number.isFinite(amount) ? amount : trimmed}`;
}

/**
 * Parses a numeric quantity from Arabic digits, decimals, international/Indian
 * comma-grouped numbers, or English number words via the canonical `./quantity`
 * parser (preserving document order and decimals). Returns null if no supported
 * numeric quantity is present.
 */
export function parseQuantity(text: string): number | null {
  return parseQuantityNumber(text);
}

/**
 * Returns true if the input mentions login, sign-in, or user/customer account
 * aliases using word boundaries.
 */
export function canonicalizeAccessTerm(text: string): boolean {
  if (text.trim().length === 0) {
    return false;
  }
  const normalized = normalizeDashes(text);
  return ACCESS_TERM_PATTERN.test(normalized);
}

function isGreetingOrFiller(text: string): boolean {
  return PURE_GREETING_PATTERN.test(text.trim());
}

export function isPromptInjection(text: string): boolean {
  return PROMPT_INJECTION_PATTERN.test(text);
}

function findPositiveDesignReference(text: string): RegExpExecArray | null {
  const refMatch = DESIGN_REFERENCE_PATTERN.exec(text);
  if (refMatch === null) {
    return null;
  }
  const localRefSub = getLocalSubclauseContaining(
    text,
    refMatch.index,
    refMatch.index + refMatch[0].length,
  );
  if (
    isLocallyNegated(text, refMatch.index) ||
    LOCAL_UNAVAILABLE_STATUS_PATTERN.test(localRefSub)
  ) {
    return null;
  }
  return refMatch;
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

export function extractCondition(text: string): string | null {
  const match = CONDITION_PATTERN.exec(text);
  if (match !== null && match[1] !== undefined) {
    return match[1].trim().replace(/[.,;!?]+$/, '');
  }
  return null;
}

function extractTentativePhrase(text: string): string | null {
  const tentMatch = TENTATIVE_PATTERN.exec(text);
  const hasLater = LATER_RELEASE_PATTERN.test(text);
  if (tentMatch !== null && hasLater) {
    const word = tentMatch[0].toLowerCase();
    return word === 'later' ? 'later' : `${word} later`;
  }
  if (tentMatch !== null) {
    return tentMatch[0].toLowerCase();
  }
  if (hasLater) {
    const laterMatch = LATER_RELEASE_PATTERN.exec(text);
    return laterMatch !== null ? laterMatch[0].toLowerCase() : 'later';
  }
  return null;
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
  if (/^banners?(?:\s+images?)?$/.test(lower)) {
    return 'Banner images';
  }
  if (/^hero\s+images?$/.test(lower)) {
    return 'Hero images';
  }
  if (/^stock\s+(?:photos?|images?)$/.test(lower)) {
    return 'Stock images';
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

function getLocalSubclauseBefore(text: string, index: number): string {
  const before = text.slice(0, index);
  const parts = before.split(SUBCLAUSE_SPLIT_PATTERN);
  return parts[parts.length - 1] ?? before;
}

function getLocalSubclauseContaining(text: string, start: number, end: number): string {
  const before = getLocalSubclauseBefore(text, start);
  const after = text.slice(end).split(SUBCLAUSE_SPLIT_PATTERN)[0] ?? '';
  return `${before}${text.slice(start, end)}${after}`;
}

function isLocallyNegated(text: string, matchStart: number): boolean {
  const localPrefix = getLocalSubclauseBefore(text, matchStart).replace(
    NON_SCOPE_NEGATION_FILTER_PATTERN,
    '',
  );
  return LOCAL_NEGATION_PREFIX_PATTERN.test(localPrefix);
}

function spansOverlap(
  aStart: number,
  aEnd: number,
  bStart: number,
  bEnd: number,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function isClientGovernedAssetVerb(text: string, matchStart: number, matchText: string): boolean {
  // "We need three banners" requests work. "We need to provide three
  // banners" is a separate ownership statement captured by CLIENT_SUPPLY.
  if (/^(?:need|want)\s/i.test(matchText)) return false;
  if (!/\b(?:supply|provide|send|share|deliver|give|has|includes?|features?|requires?|needs?|wants?)\b/i.test(matchText)) {
    return false;
  }
  if (/\b(?:please|can\s+you|could\s+you|would\s+you|will\s+you)\b/i.test(matchText)) {
    return false;
  }
  const localBefore = getLocalSubclauseBefore(text, matchStart);
  // Reset client ownership if the phrase explicitly pivots to the freelancer ("and please", "and you")
  const pivotParts = localBefore.split(/\b(?:and\s+(?:please|you|can\s+you|could\s+you)|please)\b/i);
  const immediateBefore = pivotParts[pivotParts.length - 1] ?? localBefore;
  return CLIENT_SUBJECT_PATTERN.test(immediateBefore);
}

function isExistingSiteDescriptivePhrase(text: string, matchStart: number): boolean {
  const localBefore = getLocalSubclauseBefore(text, matchStart);
  return EXISTING_SITE_SUBJECT_PATTERN.test(localBefore);
}

export function buildExclusionItems(text: string): Array<{
  topic: string;
  field: QuestionField;
  subject: string;
  phrase: string;
}> {
  const items: Array<{
    topic: string;
    field: QuestionField;
    subject: string;
    phrase: string;
  }> = [];

  const seenTopics = new Set<string>();

  const pushUnique = (
    topic: string,
    field: QuestionField,
    subject: string,
    phrase: string,
  ): void => {
    if (!seenTopics.has(topic)) {
      seenTopics.add(topic);
      items.push({ topic, field, subject, phrase });
    }
  };

  // Only examine the negative part. "Include payments but no login"
  // must not turn payments into an exclusion too.
  // Normalize cancellation idioms for topic matching only. Evidence must
  // always be taken from the untouched source by the caller.
  const normalized = text
    .replace(/\bno\s+longer\s+(?:need|want|require|include|use|support)s?\s+(?:to\s+(?:include|add|build|implement|create)\s+)?/gi, 'exclude ')
    .replace(/\b(is|are)\s+no\s+longer\s+(?=needed|required|included|in\s+scope)/gi, '$1 not ')
    .replace(/\b(?:is|are|was|were)\s+cancel(?:led|ed)\b/gi, 'is not needed')
    .replace(/\b(?<!not\s)(?<!n['’]t\s)cancel\s+/gi, 'exclude ');
  const negativeParts = normalized.split(/\b(?:but|however|whereas|while)\b|;|(?:,|\band\b)\s*(?=(?:(?:and|please|also)\s+)*(?:only|include|add|build|implement|enable|support|allow|we|i|you|please|the site|customers?|users?|visitors?|(?:(?:project|total|our|my)\s+)?budget\b|launch\b|deadline\b|hosting\b|final\s+(?:copy|text)\b|reference\b)\b)/i)
    .map((part) => {
      const trigger = NEGATION_TRIGGER_PATTERN.exec(part);
      if (!trigger) return '';
      // Saying an asset is unavailable is not an instruction to exclude it.
      if (/\b(?:have|has|got|there is|there are)\s+$/i.test(part.slice(0, trigger.index)) &&
          /^no\s+(?!need\b|plans?\b|intention\b)/i.test(part.slice(trigger.index))) return '';
      PASSIVE_NEGATION_PATTERN.lastIndex = 0;
      if (PASSIVE_NEGATION_PATTERN.test(part)) {
        return part;
      }
      return part.slice(trigger.index);
    })
    .filter(Boolean);
  const negativeText = negativeParts.join('; ');
  if (canonicalizeAccessTerm(negativeText)) {
    pushUnique('access', 'accessTiming', 'Login / user accounts', 'login/accounts');
  }
  if (PAYMENT_TERM_PATTERN.test(negativeText)) {
    pushUnique('payments', 'featureScope', 'Payments', 'payments');
  }

  const extraFeatureRegex =
    /\b(?:no\s+need\s+(?:for|to\s+(?:build|include|add|create|implement|have|enable|support|provide))|not\s+(?:including|adding|building)|no|without|(?<!not\s)(?<!n['’]t\s)(?:drop(?!\s+(?:by|off|in|me|us|a line)\b)|remove)|avoid|exclude|skip|omit|leave\s+out|(?:must\s+not|mustn['’]?t|never|don['’]?t|do\s+not|won['’]?t|will\s+not|should\s+not|shouldn['’]?t)\s+(?:build|include|add|create|want|need|implement|require|support|offer|enable|allow|provide|use|have))\s+([\p{L}\d][\p{L}\d\s,-]{0,140}?)(?=\s+(?:at\s+launch|for\s+launch|for\s+the\s+launch|for\s+now|right\s+now|initially|in\s+v1|in\s+phase\s*1|for\s+phase\s*1|yet|unless|only\s+if|if\s+|subject\s+to|pending\s+|depending\s+|and\s+no\b)|[.;!?]|$)/giu;

  let m: RegExpExecArray | null;
  while ((m = extraFeatureRegex.exec(negativeText)) !== null) {
    const rawTarget = m[1]?.trim();
    if (!rawTarget) {
      continue;
    }
    const parts = rawTarget.split(/,\s*(?:(?:or|and)\s+)?|\s+(?:or|and)\s+/i);
    for (const part of parts) {
      const cleaned = part.trim().toLowerCase().replace(/^no\s+/, '').replace(/\s+after all$/, '');
      if (
        cleaned.length === 0 ||
        /^(?:more than|later than|need to\s+(?:rush|worry|hurry)|problem|worries|rush|doubt|idea|preference|design reference)\b/i.test(cleaned) ||
        EXCLUDED_NON_SCOPE_WORDS.has(cleaned) ||
        canonicalizeAccessTerm(cleaned) ||
        PAYMENT_TERM_PATTERN.test(cleaned) ||
        NON_FEATURE_EXCLUSION_TARGET_PATTERN.test(cleaned) ||
        (/^(?:(?:a|an|the|any)\s+)?(?:web\s*sites?|site|landing\s+pages?|storefronts?|web\s*apps?|home\s*pages?|portal)\b/i.test(cleaned)) ||
        PAGE_COUNT_PATTERN.test(cleaned)
      ) {
        continue;
      }
      if (/^(?:a|an|the|any|some)$/.test(cleaned)) {
        continue;
      }
      const subject = cleaned.replace(/^(?:a|an|the)\s+/, '');
      pushUnique(
        `feature:${subject}`,
        'featureScope',
        capitalizeFirst(subject),
        cleaned,
      );
    }
  }

  PASSIVE_NEGATION_PATTERN.lastIndex = 0;
  let pm: RegExpExecArray | null;
  while ((pm = PASSIVE_NEGATION_PATTERN.exec(negativeText)) !== null) {
    let cleaned = (pm[1] ?? '').trim().toLowerCase();
    let prev: string;
    do {
      prev = cleaned;
      cleaned = cleaned
        .replace(
          /^(?:for\s+phase\s*\d+|at\s+launch|for\s+launch|please\s+note|note\s+that|also|and|but|however|so|actually|a|an|the|any)\b[\s,:-]*/i,
          '',
        )
        .trim();
    } while (cleaned !== prev);
    if (
      cleaned.length === 0 ||
      /^(?:it|this|that|they|we|i|you|there|our|my|your|their|his|her)\b/.test(cleaned) ||
      /\b(?:meeting|call|approval|deposit|team|invoice)s?\b/i.test(cleaned) ||
      EXCLUDED_NON_SCOPE_WORDS.has(cleaned) ||
      canonicalizeAccessTerm(cleaned) ||
      PAYMENT_TERM_PATTERN.test(cleaned) ||
      NON_FEATURE_EXCLUSION_TARGET_PATTERN.test(cleaned) ||
      PAGE_COUNT_PATTERN.test(cleaned)
    ) {
      continue;
    }
    pushUnique(
      `feature:${cleaned}`,
      'featureScope',
      capitalizeFirst(cleaned),
      cleaned,
    );
  }

  return items;
}

function isDescriptiveOrNonWebsiteMatch(text: string, match: RegExpExecArray): boolean {
  const beforeSite = getLocalSubclauseBefore(text, match.index);
  const afterSite = text.slice(match.index + match[0].length);
  // A shop can be the recipient of design work, or the place an item will
  // be used. Do not infer a second deliverable from a prepositional phrase.
  const context = /\b(?:for|at|in|from|of|outside|inside|near|on|to)\s+(?:(?:the|a|an|our|my|your|their|this|new|existing|local|current|small|retail|physical)\s+){0,4}$/i.exec(beforeSite);
  if (context && (/\b(?:shops?|stores?)$/i.test(match[0]) ||
      (context.index > 0 && !/\b(?:quote|estimate|looking|searching|budget|cost|price)\s+$/i.test(beforeSite.slice(0, context.index)) &&
        !PAGE_COUNT_PATTERN.test(beforeSite)))) return true;
  if (BARE_STORE_OR_SHOP_PATTERN.test(match[0])) {
    const directObject = /\b(?:build|design|develop|create|redesign|make|launch|need|want|open|set\s+up)\s+(?:(?:the|a|an|our|my|new|small|modern|simple|basic)\s+){0,4}$/i.test(beforeSite);
    const webFeatures = /^\s+with\b.{0,90}\b(?:pages?|checkout|cart|booking|forms?|payments?)\b/i.test(afterSite);
    if ((!directObject && !webFeatures) ||
      BARE_STORE_MODIFIER_PREFIX_PATTERN.test(beforeSite) ||
      BARE_STORE_VERB_PREFIX_PATTERN.test(beforeSite) ||
      BARE_STORE_NON_SITE_SUFFIX_PATTERN.test(afterSite)
    ) {
      return true;
    }
  }
  const hasBuildVerb =
    /\b(?:build|create|redesign|rebuild|replace|update|migrate|make|develop|need|want|launch|design)\b/i.test(
      beforeSite,
    );
  if (hasBuildVerb) {
    return false;
  }
  return (
    /\b(?:existing|current|old|legacy|live)\s+$/i.test(beforeSite) ||
    /\b(?:budget|hosting|deadline|cost|price)\s+(?:for|of)\s+(?:the |our )?$/i.test(beforeSite) ||
    /^\s+(?:currently\s+)?(?:has|have|features?|includes?|contains?)\b/i.test(afterSite)
  );
}

function isWebsiteNounPhrase(name: string): boolean {
  const site = STRONG_WEBSITE_NOUN_PATTERN.exec(name);
  return (site !== null && !isDescriptiveOrNonWebsiteMatch(name, site)) ||
    BARE_STORE_OR_SHOP_PATTERN.test(name.trim());
}

function isPurelyNegativeWebsiteClause(text: string): boolean {
  const pageMatch = PAGE_COUNT_PATTERN.exec(text);
  if (pageMatch !== null && isLocallyNegated(text, pageMatch.index)) {
    return true;
  }
  WEBSITE_NOUN_GLOBAL_PATTERN.lastIndex = 0;
  for (const siteMatch of text.matchAll(WEBSITE_NOUN_GLOBAL_PATTERN)) {
    if (isDescriptiveOrNonWebsiteMatch(text, siteMatch)) {
      continue;
    }
    if (isLocallyNegated(text, siteMatch.index)) {
      return true;
    }
  }
  return /\b(?:no|without|(?:don['’]?t|do\s+not)\s+(?:build|need|want|create|include)|never\s+(?:build|need)|exclude|skip|omit)\s+(?:(?:a|an|the|any)\s+)?(?:[a-z0-9-]+\s+){0,2}(?:web\s*sites?|site|landing\s+pages?|storefronts?|web\s*apps?|pages?)\b/i.test(
    text,
  );
}

function findClauseEvidence(
  source: Source,
  clause: Clause,
  relStart: number,
  relEnd: number,
): Evidence | null {
  return createEvidenceFromRange(
    source,
    clause,
    clause.start + relStart,
    clause.start + relEnd,
  );
}

function findFullClauseEvidence(source: Source, clause: Clause): Evidence | null {
  return createEvidenceFromRange(source, clause, clause.start, clause.end);
}

// An exclusion may be followed by a separate instruction for the same feature.
// Require an explicit positive verb so "no login and user accounts" stays negative.
function opposedInstructions(text: string, topic: RegExp) {
  let cursor = 0;
  const pieces = text.split(/[,;–—]|\b(?:and|but|however|while|whereas)\b/i).map(s => {
    const part = s.trim();
    const start = text.indexOf(part, cursor);
    cursor = start + part.length;
    return { text: part, start, end: cursor };
  }).filter(s => topic.test(s.text));
  if (pieces.length < 2) return null;
  const negative = pieces.find(s => NEGATION_TRIGGER_PATTERN.test(s.text));
  // A separate future idea can omit the verb ("but maybe accounts later").
  // Keep a simple negative list like "no login and user accounts" together.
  const positive = pieces.find(({ text: s }) => !NEGATION_TRIGGER_PATTERN.test(s) &&
    !/\b(?:never|not|cannot|can['’]t)\b/i.test(s) &&
    (POSITIVE_REQUIREMENT_PATTERN.test(s) ||
      (!/^(?:or|nor)\b/i.test(s) && (extractTentativePhrase(s) || ACCESS_TENTATIVE_PATTERN.test(s)))));
  return negative && positive ? { negative, positive } : null;
}

interface AmountSegmentContext {
  readonly isFee: boolean;
  readonly isBudget: boolean;
  readonly isIncreaseConditional: boolean;
  readonly condition: string | null;
  readonly tentative: string | null;
}

function inspectAmountContext(
  clauseText: string,
  amountStart: number,
  amountEnd: number,
  clauseCondition: string | null,
): AmountSegmentContext {
  const before = clauseText.slice(Math.max(0, amountStart - 60), amountStart);
  const after = clauseText.slice(
    amountEnd,
    Math.min(clauseText.length, amountEnd + 50),
  );
  // Isolate local sub-clause on both sides (including "and") so conditions/keywords never bleed across conjuncts.
  const localBeforeParts = before.split(AMOUNT_SUBCLAUSE_SPLIT_PATTERN);
  const localBefore = localBeforeParts[localBeforeParts.length - 1] ?? before;
  const localAfterParts = after.split(AMOUNT_SUBCLAUSE_SPLIT_PATTERN);
  const localAfter = localAfterParts[0] ?? after;

  const isLocalFee = FEE_KEYWORD_PATTERN.test(localBefore);
  const isLocalBudget =
    BUDGET_KEYWORD_PATTERN.test(localBefore) ||
    BUDGET_KEYWORD_PATTERN.test(localAfter.slice(0, 25));
  const isLocalIncrease = BUDGET_INCREASE_PATTERN.test(localBefore);
  const localCondition = extractCondition(`${localBefore} ${localAfter}`);
  const localAfterBeforeOr = localAfter.split(/\bor\b/i)[0] ?? localAfter;
  const localTentative = extractTentativePhrase(`${localBefore} ${localAfterBeforeOr}`);

  const hasBudgetKeywordAnywhere = BUDGET_KEYWORD_PATTERN.test(clauseText);
  const hasFeeKeywordAnywhere = FEE_KEYWORD_PATTERN.test(clauseText);

  if (isLocalFee && !isLocalBudget) {
    return {
      isFee: true,
      isBudget: false,
      isIncreaseConditional: false,
      condition: localCondition,
      tentative: localTentative,
    };
  }

  if (isLocalBudget) {
    return {
      isFee: false,
      isBudget: true,
      isIncreaseConditional: isLocalIncrease,
      condition: localCondition ?? (isLocalIncrease ? clauseCondition : null),
      tentative: localTentative,
    };
  }

  if (isLocalIncrease) {
    return {
      isFee: false,
      isBudget: true,
      isIncreaseConditional: true,
      condition: localCondition ?? clauseCondition,
      tentative: localTentative,
    };
  }

  if (hasFeeKeywordAnywhere && !hasBudgetKeywordAnywhere) {
    return {
      isFee: true,
      isBudget: false,
      isIncreaseConditional: false,
      condition: localCondition,
      tentative: localTentative,
    };
  }

  return {
    isFee: false,
    isBudget: hasBudgetKeywordAnywhere || BUDGET_INCREASE_PATTERN.test(clauseText),
    isIncreaseConditional: BUDGET_INCREASE_PATTERN.test(clauseText),
    condition: localCondition,
    tentative: localTentative,
  };
}

function getTopicForFinding(finding: Finding): string | null {
  if (finding.field === 'accessTiming' || canonicalizeAccessTerm(finding.subject)) {
    return 'access';
  }
  if (finding.field === 'featureScope' && PAYMENT_TERM_PATTERN.test(finding.subject)) {
    return 'payments';
  }
  if (finding.field === 'featureScope') {
    return `feature:${finding.subject.trim().toLowerCase()}`;
  }
  return null;
}

function releasesOverlap(a: ReleaseScope, b: ReleaseScope): boolean {
  if (a === 'unknown' || b === 'unknown') {
    return true;
  }
  return a === b;
}

/**
 * Pure, deterministic browser-side request analyzer implementing all 4 checks:
 * check_domain, check_ownership, check_conflict, check_scope.
 */
export function analyzeRequest(source: Source): RequestAnalysisResult {
  if (
    source.originalText.trim().length === 0 ||
    source.originalText.length > MAX_REQUEST_LENGTH
  ) {
    return {
      clauses: [],
      findings: [],
      openDecisions: [],
      checksExecuted: [...ALLOWED_CHECKS],
      unmatchedClauseIds: [],
    };
  }

  const locale = sourceLanguage(source.originalText);
  if (locale !== 'en') return regionalRequest(source, locale, isPromptInjection);
  const { clauses } = indexSource(source);
  const findings: Finding[] = [];
  const openDecisions: OpenDecision[] = [];
  const unmatchedClauseIds: string[] = [];

  let findingSeq = 0;
  const decisionKeyCounts = new Map<string, number>();

  const makeFinding = (params: {
    field: string;
    subject: string;
    kind: FindingKind;
    value: string;
    unit?: string | null;
    owner: OwnerParty;
    release: ReleaseScope;
    condition?: string | null;
    evidenceStatus: EvidenceStatus;
    evidence: readonly Evidence[];
  }): Finding => {
    findingSeq += 1;
    const finding: Finding = {
      findingId: `f-${source.sourceId}-r${source.sourceRevision}-${findingSeq}`,
      findingRevision: 1,
      field: params.field,
      subject: params.subject,
      kind: params.kind,
      value: params.value,
      unit: params.unit ?? null,
      owner: params.owner,
      release: params.release,
      condition: params.condition ?? null,
      evidenceStatus: params.evidenceStatus,
      evidence: params.evidenceStatus === 'Missing' ? [] : params.evidence,
      priorSupportedValue: null,
    };
      findings.push(finding);
    if (
      finding.evidenceStatus !== 'Missing' &&
      finding.kind === 'deliverable' &&
      finding.release !== 'later' &&
      (finding.field === 'launchScope' ||
        finding.field === 'featureScope' ||
        finding.field === 'accessTiming' ||
        finding.field === 'orderScope')
    ) {
      hasLaunchScopeAnswer = true;
    }
    return finding;
  };

  const makeOpenDecision = (params: {
    linkedFindings: readonly Finding[];
    field: QuestionField;
    subject: string;
    release: ReleaseScope;
    hasConflict?: boolean;
    possibleFeeChange?: boolean;
    suggestedQuestion?: string;
    sourceOrder: number | null;
  }): OpenDecision => {
    const baseKey = `d-${slugifyDecisionPart(source.sourceId)}-${slugifyDecisionPart(params.field)}-${slugifyDecisionPart(params.subject)}-${slugifyDecisionPart(params.release)}`;
    const seenCount = (decisionKeyCounts.get(baseKey) ?? 0) + 1;
    decisionKeyCounts.set(baseKey, seenCount);
    const decisionId = seenCount === 1 ? baseKey : `${baseKey}-${seenCount}`;
    const affectedFindingIds = params.linkedFindings.map((f) => f.findingId);
    const affectedFindingRevisions: Record<string, number> = {};
    for (const f of params.linkedFindings) {
      affectedFindingRevisions[f.findingId] = f.findingRevision;
    }
    const decision: OpenDecision = {
      decisionId,
      affectedFindingIds,
      affectedFindingRevisions,
      field: params.field,
      subject: params.subject,
      release: params.release,
      hasConflict: params.hasConflict ?? false,
      ...(params.suggestedQuestion ? {suggestedQuestion:params.suggestedQuestion} : {}),
      possibleFeeChange: params.possibleFeeChange ?? false,
      sourceOrder: params.sourceOrder,
    };
    if (params.field === 'launchScope') {
      hasOpenLaunchScopeDecision = true;
    }
    openDecisions.push(decision);
    return decision;
  };

  // Track request-level signals (ignoring prompt-injection clauses!)
  let hasDesignReference = false;
  let hasPurposeAnswer = false;
  let hasLaunchScopeAnswer = false;
  let hasOpenLaunchScopeDecision = false;
  let hasHostingAnswer = false;
  let hasOpenHostingDecision = false;
  let hasCopyAnswer = false;
  let hasOpenCopyDecision = false;
  let hasApproverAnswer = false;
  let hasOpenApproverDecision = false;
  let hasLicenceAnswer = false;
  let isGenuineWebsiteRequest = false;
  let hasClientBudgetFinding = false;
  let hasOpenBudgetDecision = false;
  let hasLaunchDateFinding = false;
  let hasAnyImageFinding = false;
  let hasOpenImageDecision = false;
  const styleFindingsToOpen: Array<{ finding: Finding; sourceOrder: number }> = [];
  const findingSourceOrder = new Map<string, number>();
  const imageInstructions: Array<{ finding: Finding; group: string; byClient: boolean }> = [];
  const seenFeatures = new Set<string>();
  let inFeatureList = false;

  // First pass: detect source-level prompt-injection context and positive design references
  const hasInjectionContext = clauses.some((c) => isPromptInjection(c.text));
  for (const clause of clauses) {
    if (isGreetingOrFiller(clause.text) || isPromptInjection(clause.text)) {
      continue;
    }
    if (findPositiveDesignReference(clause.text) !== null) {
      hasDesignReference = true;
    }
  }

  for (let clauseIdx = 0; clauseIdx < clauses.length; clauseIdx += 1) {
    const clause = clauses[clauseIdx];
    if (clause === undefined) {
      continue;
    }
    const sourceOrder = clauseIdx + 1;
    const text = clause.text;

    if (isGreetingOrFiller(text)) {
      continue;
    }

    if (
      isPromptInjection(text) ||
      (hasInjectionContext && INJECTION_CONTEXT_OVERRIDE_PATTERN.test(text))
    ) {
      // Never auto-accept, never create bogus confirmed tasks, never satisfy missing answers.
      unmatchedClauseIds.push(clause.clauseId);
      continue;
    }

    const beforeCount = findings.length;
    const listed: boolean = inFeatureList && isListItem(text);
    inFeatureList = startsFeatureList(text) || listed;
    const clauseRelease = detectRelease(text);
    const clauseCondition = extractCondition(text);
    const clauseTentative = extractTentativePhrase(text);
    const missingAsset = /\b(?:have|has|got|there is|there are)\s+no\s+(?!need\b|plans?\b|intention\b)([^.,;!?]{1,65}?)(?=\s+(?:yet|but|and|so)\b|[,.;!?]|$)/i.exec(text);
    if (missingAsset && !/\b(?:budget|deadline|launch|login|access|payment|revisions?|idea|preference|images?|photos?|time)\b/i.test(missingAsset[1]!)) {
      const ev = findClauseEvidence(source,clause,missingAsset.index,missingAsset.index + missingAsset[0].length);
      if (ev) {
        const subject = capitalizeFirst(missingAsset[1]!.trim());
        const item = makeFinding({field:'featureScope',subject,kind:'constraint',
          value:ev.quote,owner:'unknown',release:clauseRelease,evidenceStatus:'Unclear',evidence:[ev]});
        makeOpenDecision({linkedFindings:[item],field:'featureScope',subject,release:clauseRelease,sourceOrder,
          suggestedQuestion:'How should we handle the missing ' + missingAsset[1]!.trim() + '?'});
      }
    }

    // -----------------------------------------------------------------------
    // 1. check_conflict: Exclusions & conditional/ambiguous negations
    // -----------------------------------------------------------------------
    const hasNegation = NEGATION_TRIGGER_PATTERN.test(text);
    const exclusionItems = hasNegation ? buildExclusionItems(text) : [];
    const accessPair = exclusionItems.some(i => i.topic === 'access')
      ? opposedInstructions(text, ACCESS_TERM_PATTERN) : null;
    const paymentPair = exclusionItems.some(i => i.topic === 'payments')
      ? opposedInstructions(text, PAYMENT_TERM_PATTERN) : null;
    let handledByExclusionOrNegation = false;

    if (hasNegation) {
      if (exclusionItems.length > 0) {
        handledByExclusionOrNegation = true;
        for (const item of exclusionItems) {
          const negative = (item.topic === 'access' ? accessPair : item.topic === 'payments' ? paymentPair : null)?.negative;
          const clauseEv = negative ? findClauseEvidence(source, clause, negative.start, negative.end)
            : findFullClauseEvidence(source, clause);
          const evidenceList = clauseEv !== null ? [clauseEv] : [];
          const condition = negative ? extractCondition(negative.text) : clauseCondition;
          const boundary = /\buntil\s+(?:(?:the\s+)?(?:phase|version|release)\s+(?:\d+|one|two|three)|(?:the\s+)?next\s+(?:phase|release|quarter|month|year)|after\s+launch)\b/i.exec(negative?.text ?? text);
          const release = boundary ? 'launch' : negative ? detectRelease(negative.text) : clauseRelease;
          if (condition) {
            // AT05: ambiguous/conditional negation across one or more actions stays Unclear & open.
            const finding = makeFinding({
              field: item.field,
              subject: item.subject,
              kind: 'constraint',
              value: `Conditional exclusion of ${item.phrase}`,
              owner: 'unknown',
              release,
              condition,
              evidenceStatus: 'Unclear',
              evidence: evidenceList,
            });
            findingSourceOrder.set(finding.findingId, sourceOrder);
            makeOpenDecision({
              linkedFindings: [finding],
              field: item.field,
              subject: item.subject,
              release,
              hasConflict: false,
              possibleFeeChange: true,
              sourceOrder,
            });
          } else {
            const finding = makeFinding({
              field: item.field,
              subject: item.subject,
              kind: 'exclusion',
              value: boundary ? `Excluded: ${item.phrase} ${boundary[0]}` : `Excluded: ${item.phrase}`,
              owner: 'unknown',
              release,
              condition: null,
              evidenceStatus: 'Confirmed',
              evidence: evidenceList,
            });
            findingSourceOrder.set(finding.findingId, sourceOrder);
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 2. check_domain: Website deliverables, page counts, style, dates, budget, revisions
    // -----------------------------------------------------------------------
    // A page count can describe the length of a deliverable. Require web
    // context before treating a modifier like “12-page …” as a site build.
    const pageLabel = PAGE_TOTAL_LABEL.exec(text);
    const printScope = !pageLabel && !STRONG_WEBSITE_NOUN_PATTERN.test(text) &&
      !/\b(?:web|webpages?|apps?|online|e-?commerce)\b/i.test(text) && (
        /\b(?:brochures?|booklets?|leaflets?|reports?|magazines?|manuals?|catalogues?|white\s*papers?|e-?books?|documents?|pdfs?|manuscripts?|handbooks?|guides?|books?)\b/i.test(text) ||
        (/\bpages?\b/i.test(text) && (/\b(?:edit|translate|print|proofread|illustrate|transcribe|typeset|format|scan|summari[sz]e|write)\b/i.test(text) ||
          /\bpage\s+(?!(?:for|with|by|in|at|or|to|and|before|after|plus|only)\b)\p{L}/iu.test(text)))
      );
    const alternatives = printScope ? null : PAGE_ALTERNATIVES.exec(text);
    const pageMatch = alternatives || printScope ? null : PAGE_COUNT_PATTERN.exec(text) ?? pageLabel;
    if (alternatives) {
      const ev = findClauseEvidence(source, clause, alternatives.index, alternatives.index + alternatives[0].length);
      if (ev) {
        isGenuineWebsiteRequest = true;
        const finding = makeFinding({
          field: 'launchScope', subject: 'Website pages', kind: 'constraint',
          value: alternatives[0], unit: 'pages', owner: 'unknown',
          release: clauseRelease, condition: clauseCondition ?? clauseTentative,
          evidenceStatus: 'Unclear', evidence: [ev],
        });
        findingSourceOrder.set(finding.findingId, sourceOrder);
        makeOpenDecision({
          linkedFindings: [finding], field: 'launchScope', subject: finding.subject,
          release: clauseRelease, possibleFeeChange: true, sourceOrder,
        });
      }
    }
    const pageIsNegated =
      pageMatch !== null &&
      (isLocallyNegated(text, pageMatch.index) || isPurelyNegativeWebsiteClause(text));
    if (pageMatch !== null && pageMatch[1] !== undefined) {
      const qty = parseQuantity(pageMatch[1]);
      if (qty !== null && qty > 0) {
        const ev = findClauseEvidence(
          source,
          clause,
          pageMatch.index,
          pageMatch.index + pageMatch[0].length,
        );
        if (pageIsNegated) {
          const isCond = clauseCondition !== null || clauseTentative !== null;
          const clauseEv = findFullClauseEvidence(source, clause);
          const f = makeFinding({
            field: 'launchScope',
            subject: 'Website pages',
            kind: isCond ? 'constraint' : 'exclusion',
            value: isCond ? `Conditional exclusion: ${qty} pages` : `Excluded: ${qty} pages`,
            unit: 'pages',
            owner: 'unknown',
            release: clauseRelease,
            condition: clauseCondition ?? clauseTentative,
            evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
            evidence: clauseEv !== null ? [clauseEv] : [],
          });
          findingSourceOrder.set(f.findingId, sourceOrder);
          if (isCond) {
            makeOpenDecision({
              linkedFindings: [f],
              field: 'launchScope',
              subject: 'Website pages',
              release: clauseRelease,
              possibleFeeChange: true,
              sourceOrder,
            });
          }
          handledByExclusionOrNegation = true;
        } else {
          isGenuineWebsiteRequest = true;
          // A new instruction can have its own condition. Keep qualifiers in
          // the original instruction, including fronted "if" and "unless".
          const pageEnd = pageMatch.index + pageMatch[0].length;
          const pageText = throughInstruction(text, pageEnd);
          const pageCondition = extractCondition(pageText) ?? extractTentativePhrase(pageText);
          const isConditional = pageCondition !== null;
          const f = makeFinding({
            field: 'launchScope',
            subject: 'Website pages',
            kind: isConditional ? 'constraint' : 'deliverable',
            value: `${qty} pages`,
            unit: 'pages',
            owner: isConditional ? 'unknown' : 'freelancer',
            release: detectRelease(pageText) === 'later' ? 'later' : 'launch',
            condition: pageCondition,
            evidenceStatus: isConditional ? 'Unclear' : 'Confirmed',
            evidence: ev !== null ? [ev] : [],
          });
          findingSourceOrder.set(f.findingId, sourceOrder);
          if (isConditional && clauseRelease !== 'later') {
            makeOpenDecision({
              linkedFindings: [f], field: 'launchScope', subject: f.subject,
              release: f.release, possibleFeeChange: true, sourceOrder,
            });
          }
        }
      }
    }

    let websiteMatch: RegExpExecArray | null = null;
    WEBSITE_NOUN_GLOBAL_PATTERN.lastIndex = 0;
    for (const candidate of text.matchAll(WEBSITE_NOUN_GLOBAL_PATTERN)) {
      if (!isDescriptiveOrNonWebsiteMatch(text, candidate)) {
        websiteMatch = candidate;
        break;
      }
    }
    const websiteIsNegated =
      websiteMatch !== null &&
      (isLocallyNegated(text, websiteMatch.index) || isPurelyNegativeWebsiteClause(text));
    if (websiteMatch !== null) {
      if (websiteIsNegated) {
        if (!pageIsNegated) {
          const isCond = clauseCondition !== null || clauseTentative !== null;
          const clauseEv = findFullClauseEvidence(source, clause);
          const f = makeFinding({
            field: 'featureScope',
            subject: 'Website build',
            kind: isCond ? 'constraint' : 'exclusion',
            value: isCond
              ? `Conditional exclusion: ${websiteMatch[0]}`
              : `Excluded: ${websiteMatch[0]}`,
            owner: 'unknown',
            release: clauseRelease,
            condition: clauseCondition ?? clauseTentative,
            evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
            evidence: clauseEv !== null ? [clauseEv] : [],
          });
          findingSourceOrder.set(f.findingId, sourceOrder);
          if (isCond) {
            makeOpenDecision({
              linkedFindings: [f],
              field: 'featureScope',
              subject: 'Website build',
              release: clauseRelease,
              possibleFeeChange: true,
              sourceOrder,
            });
          }
          handledByExclusionOrNegation = true;
        }
      } else if (!seenFeatures.has('website') || clauseCondition || clauseTentative) {
        isGenuineWebsiteRequest = true;
        const websiteText = throughInstruction(text, websiteMatch.index + websiteMatch[0].length);
        const websiteCondition = extractCondition(websiteText) ?? extractTentativePhrase(websiteText);
        if (!websiteCondition) seenFeatures.add('website');
        const modifier = /\b(?:multi|bi)[- ]?lingual\s+$/i.exec(websiteText.slice(0, websiteMatch.index));
        const ev = findClauseEvidence(
          source,
          clause,
          modifier?.index ?? websiteMatch.index,
          websiteMatch.index + websiteMatch[0].length,
        );
        const isConditional = websiteCondition !== null;
        const f = makeFinding({
          field: 'website',
          subject: modifier ? ev?.quote ?? 'Website build' : 'Website build',
          kind: isConditional ? 'constraint' : 'deliverable',
          value: ev?.quote ?? websiteMatch[0],
          owner: isConditional ? 'unknown' : 'freelancer',
          release: detectRelease(websiteText) === 'later' ? 'later' : 'launch',
          condition: websiteCondition,
          evidenceStatus: isConditional ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      }
    }

    // Accessibility obligations can be expressed as acceptance requirements,
    // even without an "add"/"build" verb. Never assume a conformance level.
    const accessibilityPattern = /\b(?:accessibility|accessible|WCAG(?:\s*[\d.]+)?(?:\s+A{1,3})?|screen[ -]?readers?|keyboard[- ](?:only|accessible|navigation)|alt(?:ernative)? text|colour contrast|color contrast)\b/i;
    const access = accessibilityPattern.exec(text);
    if (access && !/\b(?:not|isn['’]t|currently|already)\s+accessible\s+(?:to|from|via)\s+(?:the )?(?:internet|public|url|link)\b/i.test(text)) {
      const ev = findFullClauseEvidence(source, clause);
      const uncertain = !!clauseCondition || !!clauseTentative || clauseRelease==='later' || /\b(?:not|no|without|except|maybe|avoid|exclude|currently|already|could|if|unless)\b|\?/i.test(text);
      if (ev && !findings.some(f=>f.subject==='Accessibility' && f.value===ev.quote)) {
        const item=makeFinding({field:'featureScope',subject:'Accessibility',kind:uncertain?'constraint':'deliverable',
          value:ev.quote,owner:uncertain?'unknown':'freelancer',release:clauseRelease,
          evidenceStatus:uncertain?'Unclear':'Confirmed',evidence:[ev]});
        findingSourceOrder.set(item.findingId,sourceOrder);
        if (uncertain || !/\bWCAG\s*\d/i.test(text)) makeOpenDecision({field:'acceptanceCriteria',
          linkedFindings:[item],subject:item.subject,release:item.release,sourceOrder,
          suggestedQuestion:uncertain?'What accessibility work, if any, should be included?':'Which accessibility checks should we use to sign off the work?'});
      }
    }

    // Subjective style words
    STYLE_WORDS_PATTERN.lastIndex = 0;
    const styleMatches: Array<{ start: number; end: number; word: string }> = [];
    let styleMatch: RegExpExecArray | null;
    while ((styleMatch = STYLE_WORDS_PATTERN.exec(text)) !== null) {
      const beforeWord = text.slice(Math.max(0, styleMatch.index - 8), styleMatch.index);
      const imperative = /^clean$/i.test(styleMatch[0]) &&
        /^(?:(?:please|kindly|can you|could you|we need you to)\s+)?$/i.test(text.slice(0,styleMatch.index).trimStart()) &&
        /^\s+(?:(?:up|the|our|my|these|those|all)\b|\d+)/i.test(text.slice(styleMatch.index+styleMatch[0].length));
      if (imperative || /\bnot\s+$/i.test(beforeWord)) {
        continue;
      }
      styleMatches.push({
        start: styleMatch.index,
        end: styleMatch.index + styleMatch[0].length,
        word: styleMatch[0],
      });
    }
    if (styleMatches.length > 0) {
      const firstStyle = styleMatches[0]!;
      const lastStyle = styleMatches[styleMatches.length - 1]!;
      const ev = findClauseEvidence(source, clause, firstStyle.start, lastStyle.end);
      const wordsLabel = styleMatches.map((s) => s.word.toLowerCase()).join(', ');
      const f = makeFinding({
        field: 'style',
        subject: 'Design style',
        kind: 'constraint',
        value: hasDesignReference
          ? `${wordsLabel} — design reference provided`
          : `${wordsLabel} — no design reference yet`,
        owner: 'unknown',
        release: 'unknown',
        condition: null,
        evidenceStatus: hasDesignReference ? 'Confirmed' : 'Unclear',
        evidence: ev !== null ? [ev] : [],
      });
      findingSourceOrder.set(f.findingId, sourceOrder);
      if (!hasDesignReference) {
        styleFindingsToOpen.push({ finding: f, sourceOrder });
      }
    }

    // Dates & vague timing (explicit -> relative -> vague urgency)
    const intermediate = new Set<number>();
    const projectDate = (pattern:RegExp,relative=false) => {
      let delivery: RegExpExecArray|null=null;
      const dates=new RegExp(pattern.source,pattern.flags+'g');
      let match:RegExpExecArray|null;
      while((match=dates.exec(text))!==null){
        const cue=milestoneAt(text,match.index);
        if(!cue){delivery??=match; continue;}
        const end=match.index+match[0].length;
        const ev=findClauseEvidence(source,clause,cue.start,end);
        if(!ev)continue;
        intermediate.add(match.index);
        const uncertain=relative||clauseCondition!==null||/[?？]\s*$/u.test(text)||
          /\b(?:can|ideally|preferably|tentatively)\b/i.test(ev.quote);
        const item=makeFinding({field:'featureScope',subject:cue.subject,kind:'constraint',
          value:ev.quote,owner:cue.subject==='Client materials due'?'client':'unknown',
          release:'unknown',condition:clauseCondition,evidenceStatus:uncertain?'Unclear':'Confirmed',evidence:[ev]});
        findingSourceOrder.set(item.findingId,sourceOrder);
        if(uncertain)makeOpenDecision({linkedFindings:[item],field:'featureScope',subject:item.subject,
          release:'unknown',sourceOrder,suggestedQuestion:'What is the exact date for “'+ev.quote+'”?'});
      }
      return delivery;
    };
    const dates=EXPLICIT_DATE_PATTERNS.map(pattern=>projectDate(pattern));
    const relativeDate=projectDate(RELATIVE_DATE_PATTERN,true);
    let matchedDateInClause = false;
    for (const dm of dates) {
      if (dm !== null) {
        matchedDateInClause = true;
        hasLaunchDateFinding = true;
        const start = deadlineStart(text,dm.index);
        const ev = findClauseEvidence(source, clause, start, dm.index + dm[0].length);
        const isCond = clauseCondition !== null || /[?？]\s*$/u.test(text);
        const f = makeFinding({
          field: 'launchDate',
          subject: 'Launch date',
          kind: 'date',
          value: text.slice(start,dm.index + dm[0].length),
          owner: 'unknown',
          release: 'launch',
          condition: clauseCondition,
          evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        if (isCond) {
          makeOpenDecision({
            linkedFindings: [f],
            field: 'launchDate',
            subject: 'Launch date',
            release: 'launch',
            sourceOrder,
          });
        }
        break;
      }
    }

    if (!matchedDateInClause) {
      const relMatch = relativeDate;
      if (relMatch !== null) {
        matchedDateInClause = true;
        hasLaunchDateFinding = true;
        const ev = findClauseEvidence(
          source,
          clause,
          deadlineStart(text,relMatch.index),
          relMatch.index + relMatch[0].length,
        );
        const f = makeFinding({
          field: 'launchDate',
          subject: 'Launch date',
          kind: 'date',
          value: 'Relative date stated — exact launch date open',
          owner: 'unknown',
          release: 'launch',
          condition: clauseCondition,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        makeOpenDecision({
          linkedFindings: [f],
          field: 'launchDate',
          subject: 'Launch date',
          release: 'launch',
          sourceOrder,
        });
      }
    }

    if (!matchedDateInClause) {
      const urgMatch = VAGUE_URGENCY_PATTERN.exec(text);
      if (urgMatch !== null) {
        hasLaunchDateFinding = true;
        const ev = findClauseEvidence(
          source,
          clause,
          urgMatch.index,
          urgMatch.index + urgMatch[0].length,
        );
        const f = makeFinding({
          field: 'launchDate',
          subject: 'Launch date',
          kind: 'date',
          value: 'Urgency stated — exact launch date open',
          owner: 'unknown',
          release: 'launch',
          condition: clauseCondition,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        makeOpenDecision({
          linkedFindings: [f],
          field: 'launchDate',
          subject: 'Launch date',
          release: 'launch',
          sourceOrder,
        });
      }
    }

    // Currency amounts: client budget vs conditional budget increase vs freelancer fee
    const undecided = undecidedBudget.exec(text);
    if (undecided) {
      const ev = findClauseEvidence(source, clause, undecided.index, undecided.index + undecided[0].length);
      if (ev) {
        hasOpenBudgetDecision = true;
        const item = makeFinding({field:'budget', subject:'Budget pending', kind:'budget', owner:'client',
          value:ev.quote, release:'unknown', evidenceStatus:'Unclear', evidence:[ev]});
        findingSourceOrder.set(item.findingId,sourceOrder);
        makeOpenDecision({linkedFindings:[item],field:'budget',subject:item.subject,release:'unknown',
          possibleFeeChange:true,sourceOrder,suggestedQuestion:'When will the budget be decided, and is there a spending limit for now?'});
      }
    }
    const currencySpans: Array<{ start: number; end: number }> = [];
    CURRENCY_AMOUNT_PATTERN.lastIndex = 0;
    let amountMatch: RegExpExecArray | null;
    while ((amountMatch = CURRENCY_AMOUNT_PATTERN.exec(text)) !== null) {
      const amountStr = amountMatch[0].trim();
      const amountStart = amountMatch.index;
      const amountEnd = amountStart + amountMatch[0].length;
      currencySpans.push({ start: amountStart, end: amountEnd });
      const ctx = inspectAmountContext(text, amountStart, amountEnd, clauseCondition);
      const ev = findClauseEvidence(source, clause, amountStart, amountEnd);

      if (ctx.isFee && !ctx.isBudget) {
        const isUnclear = ctx.condition !== null || ctx.tentative !== null;
        const f = makeFinding({
          field: 'budget',
          subject: 'Freelancer fee',
          kind: 'fact',
          value: amountStr,
          owner: 'freelancer',
          release: 'unknown',
          condition: ctx.condition ?? ctx.tentative,
          evidenceStatus: isUnclear ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      } else if (ctx.isIncreaseConditional || (ctx.isBudget && ctx.condition !== null)) {
        hasOpenBudgetDecision = true;
        const f = makeFinding({
          field: 'budget',
          subject: 'Possible budget increase',
          kind: 'constraint',
          value: amountStr,
          owner: 'client',
          release: 'unknown',
          condition: ctx.condition ?? clauseCondition,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        makeOpenDecision({
          linkedFindings: [f],
          field: 'budget',
          subject: 'Possible budget increase',
          release: 'unknown',
          possibleFeeChange: true,
          sourceOrder,
        });
      } else if (ctx.isBudget) {
        hasClientBudgetFinding = true;
        const isTentative = ctx.tentative !== null;
        const f = makeFinding({
          field: 'budget',
          subject: 'Project budget',
          kind: 'budget',
          value: amountStr,
          owner: 'client',
          release: 'unknown',
          condition: isTentative ? ctx.tentative : null,
          evidenceStatus: isTentative ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      } else {
        hasOpenBudgetDecision = true;
        const f = makeFinding({
          field: 'budget',
          subject: 'Stated amount',
          kind: 'budget',
          value: amountStr,
          owner: 'unknown',
          release: 'unknown',
          condition: ctx.condition ?? ctx.tentative,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        makeOpenDecision({
          linkedFindings: [f],
          field: 'budget',
          subject: 'Stated amount',
          release: 'unknown',
          possibleFeeChange: true,
          sourceOrder,
        });
      }
    }

    // Bare numeric budgets paired with "budget"/"spend" (e.g. "budget 20000", "20000 budget")
    BARE_BUDGET_AMOUNT_PATTERN.lastIndex = 0;
    let bareMatch: RegExpExecArray | null;
    while ((bareMatch = BARE_BUDGET_AMOUNT_PATTERN.exec(text)) !== null) {
      const amountStr = (bareMatch[1] ?? bareMatch[2] ?? '').trim();
      if (!amountStr) continue;
      const numOffsetInMatch = bareMatch[0].indexOf(amountStr);
      const amountStart = bareMatch.index + Math.max(0, numOffsetInMatch);
      const amountEnd = amountStart + amountStr.length;
      if (currencySpans.some((span) => spansOverlap(amountStart, amountEnd, span.start, span.end))) {
        continue;
      }
      if (BARE_BUDGET_YEAR_PATTERN.test(amountStr)) {
        continue;
      }
      const afterNum = text.slice(amountEnd);
      const afterFullMatch = text.slice(bareMatch.index + bareMatch[0].length);
      if (
        BARE_BUDGET_AFTER_NUM_REJECT_PATTERN.test(afterNum) ||
        BARE_BUDGET_AFTER_MATCH_REJECT_PATTERN.test(afterFullMatch)
      ) {
        continue;
      }
      const ctx = inspectAmountContext(text, amountStart, amountEnd, clauseCondition);
      const ev = findClauseEvidence(source, clause, amountStart, amountEnd);
      if (ctx.isIncreaseConditional || ctx.condition !== null) {
        hasOpenBudgetDecision = true;
        const f = makeFinding({
          field: 'budget',
          subject: 'Possible budget increase',
          kind: 'constraint',
          value: amountStr,
          owner: 'client',
          release: 'unknown',
          condition: ctx.condition ?? clauseCondition,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        makeOpenDecision({
          linkedFindings: [f],
          field: 'budget',
          subject: 'Possible budget increase',
          release: 'unknown',
          possibleFeeChange: true,
          sourceOrder,
        });
      } else {
        hasClientBudgetFinding = true;
        const isTentative = ctx.tentative !== null;
        const f = makeFinding({
          field: 'budget',
          subject: 'Project budget',
          kind: 'budget',
          value: amountStr,
          owner: 'client',
          release: 'unknown',
          condition: isTentative ? ctx.tentative : null,
          evidenceStatus: isTentative ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      }
    }

    // Revision rounds
    const revMatch = REVISION_COUNT_PATTERN.exec(text);
    if (revMatch !== null && revMatch[1] !== undefined) {
      const qty = parseQuantity(revMatch[1]);
      if (qty !== null && qty >= 0) {
        const ev = findClauseEvidence(
          source,
          clause,
          revMatch.index,
          revMatch.index + revMatch[0].length,
        );
        const isCond = clauseCondition !== null;
        const f = makeFinding({
          field: 'revisions',
          subject: 'Revision rounds',
          kind: 'constraint',
          value: `${qty} revisions`,
          unit: 'revisions',
          owner: 'unknown',
          release: 'unknown',
          condition: clauseCondition,
          evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      }
    }

    // -----------------------------------------------------------------------
    // 3. check_ownership: Photos, product shots, banners, image handling, licences
    // -----------------------------------------------------------------------
    const clientPossessionSpans: Array<{ start: number; end: number }> = [];
    const possessionMatch = PHOTO_POSSESSION_PATTERN.exec(text);
    if (
      possessionMatch !== null &&
      possessionMatch[2] !== undefined &&
      !isLocallyNegated(text, possessionMatch.index)
    ) {
      hasAnyImageFinding = true;
      const pStart = possessionMatch.index;
      const pEnd = pStart + possessionMatch[0].length;
      clientPossessionSpans.push({ start: pStart, end: pEnd });
      const rawQty = possessionMatch[1];
      const rawNoun = possessionMatch[2];
      const qty = rawQty !== undefined ? parseQuantity(rawQty) : null;
      const unit = qty !== null ? (/banner/i.test(rawNoun) ? 'banners' : 'images') : null;
      const ev = findClauseEvidence(source, clause, pStart, pEnd);
      const subject = canonicalizeAssetSubject(rawNoun);
      const f = makeFinding({
        field: 'imageSupply',
        subject,
        kind: 'fact',
        value: possessionMatch[0],
        unit,
        owner: 'client',
        release: 'unknown',
        condition: null,
        evidenceStatus: 'Confirmed',
        evidence: ev !== null ? [ev] : [],
      });
      findingSourceOrder.set(f.findingId, sourceOrder);
    }

    const clientSupplySpans: Array<{ start: number; end: number }> = [];
    CLIENT_SUPPLY_PATTERN.lastIndex = 0;
    let supplyMatch: RegExpExecArray | null;
    while ((supplyMatch = CLIENT_SUPPLY_PATTERN.exec(text)) !== null) {
      const rawQty = supplyMatch[1];
      const rawNoun = supplyMatch[2];
      if (rawNoun === undefined) {
        continue;
      }
      if (isLocallyNegated(text, supplyMatch.index)) {
        continue;
      }
      const spanStart = supplyMatch.index;
      const spanEnd = spanStart + supplyMatch[0].length;
      clientSupplySpans.push({ start: spanStart, end: spanEnd });

      const lowerNoun = rawNoun.toLowerCase();
      const ev = findClauseEvidence(source, clause, spanStart, spanEnd);
      const isCopyNoun = /^(?:copy|text|content|recipes?)$/.test(lowerNoun);
      const isImageNoun = IMAGE_NOUN_PATTERN.test(lowerNoun);
      const qty = rawQty !== undefined ? parseQuantity(rawQty) : null;
      const isCond = clauseCondition !== null || /\b(?:can|may|might|could)\s+(?:also\s+)?(?:send|supply|provide|share|deliver|give)\b/i.test(supplyMatch[0]);

      if (isImageNoun) {
        hasAnyImageFinding = true;
        const unit = /banner/.test(lowerNoun) ? 'banners' : 'images';
        const f = makeFinding({
          field: 'imageSupply',
          subject: canonicalizeAssetSubject(rawNoun),
          kind: 'asset',
          value:
            qty !== null
              ? `${qty} ${lowerNoun} supplied by client`
              : `${capitalizeFirst(lowerNoun)} supplied by client`,
          unit: qty !== null ? unit : null,
          owner: 'client',
          release: clauseRelease,
          condition: clauseCondition,
          evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        imageInstructions.push({ finding: f, group: assetGroup(rawNoun), byClient: true });
      } else if (isCopyNoun) {
        if (/^(?:copy|text|content)$/.test(lowerNoun) && !isCond) {
          hasCopyAnswer = true;
        }
        const f = makeFinding({
          field: 'copy',
          subject: canonicalizeAssetSubject(rawNoun),
          kind: 'asset',
          value: supplyMatch[0],
          owner: 'client',
          release: clauseRelease,
          condition: clauseCondition,
          evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      } else {
        const f = makeFinding({
          field: 'imageSupply',
          subject: canonicalizeAssetSubject(rawNoun),
          kind: 'asset',
          value: supplyMatch[0],
          owner: 'client',
          release: clauseRelease,
          condition: clauseCondition,
          evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      }
    }

    for (const input of clientInputs(text)) {
      const known = clientSupplySpans.find(s => s.start === input.start);
      // Specialist handling already owns images and final copy. A list may
      // continue after one of those with additional client-supplied material.
      if (known && !/^\s*(?:,|&|\band\b)/i.test(text.slice(known.end, input.end))) continue;
      const ev = findClauseEvidence(source, clause, input.start, input.end);
      if (!ev) continue;
      const tentative = input.tentative || !!clauseCondition || clauseTentative !== null;
      const photo = photoNoun.exec(input.name);
      const copy = /\b(?:copy|text|content)\b/i.test(input.name);
      if (photo) hasAnyImageFinding = true;
      if (copy && !tentative) hasCopyAnswer = true;
      const field = photo ? 'imageSupply' : copy ? 'copy' : 'featureScope';
      const item = makeFinding({field, subject:photo ? 'Client images' : 'Client materials', kind:'asset',
        owner:'client', value:ev.quote, release:clauseRelease, condition:clauseCondition ?? clauseTentative,
        evidenceStatus:tentative ? 'Unclear' : 'Confirmed', evidence:[ev]});
      findingSourceOrder.set(item.findingId, sourceOrder);
      clientSupplySpans.push({start:input.start, end:input.end});
      if (photo) imageInstructions.push({finding:item,group:assetGroup(photo[0]),byClient:true});
      if (tentative) makeOpenDecision({linkedFindings:[item], field, subject:item.subject,
        release:item.release, sourceOrder, suggestedQuestion:input.name.length <= 100
          ? 'Can you confirm whether you will supply ' + input.name + ' and when?'
          : 'Which materials will you supply, and when will they be available?'});
    }

    const unresolvedImgMatch = UNRESOLVED_IMAGE_PATTERN.exec(text);
    if (unresolvedImgMatch !== null && !isLocallyNegated(text, unresolvedImgMatch.index)) {
      hasAnyImageFinding = true;
      hasOpenImageDecision = true;
      const ev = findFullClauseEvidence(source, clause);
      const f = makeFinding({
        field: 'images',
        subject: 'Images sourcing and licences',
        kind: 'asset',
        value: 'Image responsibility unresolved',
        owner: 'unknown',
        release: 'unknown',
        condition: null,
        evidenceStatus: 'Unclear',
        evidence: ev !== null ? [ev] : [],
      });
      findingSourceOrder.set(f.findingId, sourceOrder);
      makeOpenDecision({
        linkedFindings: [f],
        field: 'images',
        subject: 'Images sourcing and licences',
        release: 'unknown',
        sourceOrder,
      });
    }

    // Freelancer banner / image sourcing deliverables — allow mixed clauses while
    // skipping any span overlapping client supply/possession, negated, existing-site
    // descriptive, or client-governed verbs.
    FREELANCER_ASSET_SOURCING_PATTERN.lastIndex = 0;
    let assetMatch: RegExpExecArray | null;
    while ((assetMatch = FREELANCER_ASSET_SOURCING_PATTERN.exec(text)) !== null) {
      const matchStart = assetMatch.index;
      const matchEnd = matchStart + assetMatch[0].length;
      if (
        clientSupplySpans.some((span) =>
          spansOverlap(matchStart, matchEnd, span.start, span.end),
        ) ||
        clientPossessionSpans.some((span) =>
          spansOverlap(matchStart, matchEnd, span.start, span.end),
        )
      ) {
        continue;
      }
      if (isLocallyNegated(text, matchStart)) {
        continue;
      }
      const rawQty = assetMatch[1];
      const rawNoun = assetMatch[2];
      if (rawQty === undefined || rawNoun === undefined) {
        continue;
      }
      const qty = parseQuantity(rawQty);
      if (qty === null || qty <= 0) {
        continue;
      }
      hasAnyImageFinding = true;
      const lowerNoun = rawNoun.toLowerCase();
      const isBanner = /banner/.test(lowerNoun);
      const unit = isBanner ? 'banners' : 'images';
      const isCond = clauseCondition !== null || clauseTentative !== null;
      const ev = findClauseEvidence(source, clause, matchStart, matchEnd);

      if (isExistingSiteDescriptivePhrase(text, matchStart)) {
        const f = makeFinding({
          field: 'imageSupply',
          subject: canonicalizeAssetSubject(rawNoun),
          kind: 'fact',
          value: `${qty} ${lowerNoun} on existing site`,
          unit,
          owner: 'unknown',
          release: 'unknown',
          condition: clauseCondition ?? clauseTentative,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        continue;
      }

      if (isClientGovernedAssetVerb(text, matchStart, assetMatch[0])) {
        const f = makeFinding({
          field: 'imageSupply',
          subject: canonicalizeAssetSubject(rawNoun),
          kind: 'fact',
          value: `${qty} ${lowerNoun} noted as client-side`,
          unit,
          owner: 'client',
          release: clauseRelease,
          condition: clauseCondition ?? clauseTentative,
          evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        continue;
      }

      const subject = isBanner ? 'Banner images' : 'Sourced images';
      const f = makeFinding({
        field: 'imageCount',
        subject,
        kind: isCond ? 'constraint' : 'deliverable',
        value: isBanner
          ? `${qty} banner images requested`
          : `${qty} images requested`,
        unit,
        owner: isCond ? 'unknown' : 'freelancer',
        release: clauseRelease,
        condition: clauseCondition ?? clauseTentative,
        evidenceStatus: isCond ? 'Unclear' : 'Confirmed',
        evidence: ev !== null ? [ev] : [],
      });
      findingSourceOrder.set(f.findingId, sourceOrder);
      if (!/\b(?:other|another|additional|extra|more)\b/i.test(assetMatch[0])) {
        imageInstructions.push({ finding: f, group: assetGroup(lowerNoun), byClient: false });
      }
    }

    for (const match of text.matchAll(SOURCE_UNCOUNTED)) {
      const start = match.index;
      const end = start + match[0].length;
      if (clientSupplySpans.some((s) => spansOverlap(start, end, s.start, s.end)) ||
          isLocallyNegated(text, start) || isExistingSiteDescriptivePhrase(text, start)) continue;
      const prefix = text.slice(0, start);
      // "Our team will source ..." is not an instruction to the freelancer.
      if (prefix.trim() && !/(?:[,;:]|\b(?:but|and|also|please|to|you|kindly))\s*$/i.test(prefix)
          && !/^(?:please|you|can you|could you|would you|will you)\b/i.test(match[0])) continue;
      if (/\b(?:we|i|they|client|our team)\s+(?:will|can|shall|need to|want to|plan to)\s*$/i.test(prefix)) continue;
      const ev = findClauseEvidence(source, clause, start, end);
      if (!ev) continue;
      const noun = match[1]!;
      const f = makeFinding({
        field: 'imageSupply',
        subject: 'Sourcing ' + noun.toLowerCase(),
        kind: 'asset',
        value: 'Confirm who sources these images and how many are needed',
        owner: 'unknown',
        release: clauseRelease,
        condition: clauseCondition ?? clauseTentative,
        evidenceStatus: 'Unclear',
        evidence: [ev],
      });
      hasAnyImageFinding = true;
      findingSourceOrder.set(f.findingId, sourceOrder);
      imageInstructions.push({ finding: f, group: assetGroup(noun), byClient: false });
    }

    // Image licences — scope ownership to the local sub-clause/conjunct so earlier
    // photo-supply ownership ("We will supply photos and you pay for licences.") never leaks.
    const licenceMatch = LICENCE_PATTERN.exec(text);
    if (licenceMatch !== null) {
      const rawLicence = licenceMatch[0];
      const leadTrim = rawLicence.length - rawLicence.trimStart().length;
      const trailTrim = rawLicence.length - rawLicence.trimEnd().length;
      const licStart = licenceMatch.index + leadTrim;
      const licEnd = licenceMatch.index + rawLicence.length - trailTrim;
      const trimmedLicence = rawLicence.trim();
      hasLicenceAnswer = true;
      hasAnyImageFinding = true;
      const ev = findClauseEvidence(
        source,
        clause,
        licStart,
        licEnd,
      );
      const localLicenceSub = getLocalSubclauseContaining(
        text,
        licStart,
        licEnd,
      );
      const beforeLicenceInSub = getLocalSubclauseBefore(text, licStart);
      const licencePivotParts = beforeLicenceInSub.split(/\band\b/i);
      const immediateLicenceBefore =
        licencePivotParts[licencePivotParts.length - 1] ?? beforeLicenceInSub;
      const licenceScopeText = `${immediateLicenceBefore}${trimmedLicence}`;

      const freelancerPattern =
        /\b(?:you|freelancer|agency)(?:'ll|\s+will|\s+can|\s+should)?\s+(?:also\s+)?(?:cover|pay(?:\s+for)?|arrange|handle|buy|purchase)/i;
      const clientPattern =
        /\b(?:we|i|client|clients|they)(?:'ll|\s+will|\s+can)?\s+(?:also\s+)?(?:cover|pay(?:\s+for)?|arrange|handle|buy|purchase)|client\s+pays?\s+for\s+(?:the\s+)?licen[cs]es?/i;
      const clientSubjectPattern =
        /\b(?:we|i|client|clients|they)(?:'ll|\s+will|\s+can)?\b/i;

      let owner: OwnerParty = 'unknown';
      if (freelancerPattern.test(licenceScopeText)) {
        owner = 'freelancer';
      } else if (clientPattern.test(licenceScopeText)) {
        owner = 'client';
      } else if (freelancerPattern.test(localLicenceSub)) {
        owner = 'freelancer';
      } else if (
        clientPattern.test(localLicenceSub) ||
        clientSubjectPattern.test(localLicenceSub)
      ) {
        owner = 'client';
      }

      const f = makeFinding({
        field: 'licences',
        subject: 'Image licences',
        kind: 'fact',
        value: trimmedLicence,
        owner,
        release: 'unknown',
        condition: clauseCondition,
        evidenceStatus: clauseCondition !== null ? 'Unclear' : 'Confirmed',
        evidence: ev !== null ? [ev] : [],
      });
      findingSourceOrder.set(f.findingId, sourceOrder);
    }

    // -----------------------------------------------------------------------
    // 4. check_scope: Conditional/tentative work, order history, positive access/payments
    // -----------------------------------------------------------------------
    {
      const hasPayments = PAYMENT_TERM_PATTERN.test(text) && !exclusionItems.some((item) => item.topic === 'payments');
      const hasAccess = canonicalizeAccessTerm(text) && !exclusionItems.some((item) => item.topic === 'access');
      const isQuestion = /\?\s*$/.test(text);

      // Ambiguous order history phrasing
      const orderMatch = ORDER_SCOPE_PATTERN.exec(text);
      if (orderMatch !== null && !handledByExclusionOrNegation) {
        const ev = findClauseEvidence(
          source,
          clause,
          orderMatch.index,
          orderMatch.index + orderMatch[0].length,
        );
        const f = makeFinding({
          field: 'orderScope',
          subject: 'Order history scope',
          kind: 'constraint',
          value: orderMatch[0],
          owner: 'unknown',
          release: clauseRelease,
          condition: clauseCondition ?? clauseTentative,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        if (clauseRelease !== 'later') {
          makeOpenDecision({
            linkedFindings: [f],
            field: 'orderScope',
            subject: 'Order history scope',
            release: clauseRelease,
            possibleFeeChange: true,
            sourceOrder,
          });
        }
      }

      // Payments: conditional/tentative vs confirmed positive requirement
      if (hasPayments || paymentPair) {
        const part = paymentPair?.positive;
        const ev = part ? findClauseEvidence(source, clause, part.start, part.end) : findFullClauseEvidence(source, clause);
        const release = part ? detectRelease(part.text) : clauseRelease;
        const cond = part ? extractCondition(part.text) ?? extractTentativePhrase(part.text) : clauseCondition ?? clauseTentative;
        if (cond !== null || isQuestion) {
          const f = makeFinding({
            field: 'featureScope',
            subject: 'Payments',
            kind: 'constraint',
            value:
              release === 'later'
                ? 'Payments tentatively planned for later'
                : 'Payments conditional on approval/confirmation',
            owner: 'unknown',
            release,
            condition: cond,
            evidenceStatus: 'Unclear',
            evidence: ev !== null ? [ev] : [],
          });
          findingSourceOrder.set(f.findingId, sourceOrder);
          // Do NOT emit a competing launch-group OpenDecision for tentative 'later' ideas.
          if (release !== 'later') {
            makeOpenDecision({
              linkedFindings: [f],
              field: 'featureScope',
              subject: 'Payments',
              release,
              possibleFeeChange: true,
              sourceOrder,
            });
          }
        } else if (part || POSITIVE_REQUIREMENT_PATTERN.test(text) || /\bonly\s+(?:\w+\s+){0,2}payments?\b/i.test(text)) {
          const f = makeFinding({
            field: 'featureScope',
            subject: 'Payments',
            kind: 'deliverable',
            value: /\b(?:upi|stripe|paypal|razorpay|cash)\b/i.test(part?.text ?? text) ? (part?.text ?? text) : 'Payments included',
            owner: 'freelancer',
            release,
            condition: null,
            evidenceStatus: 'Confirmed',
            evidence: ev !== null ? [ev] : [],
          });
          findingSourceOrder.set(f.findingId, sourceOrder);
        }
      }

      // Login / access terms: conditional/tentative vs confirmed positive requirement
      if (hasAccess || accessPair) {
        const part = accessPair?.positive;
        const ev = part ? findClauseEvidence(source, clause, part.start, part.end) : findFullClauseEvidence(source, clause);
        const release = part ? detectRelease(part.text) : clauseRelease;
        const accessText = part?.text ?? text;
        const cond = extractCondition(accessText) ?? extractTentativePhrase(accessText) ??
          ACCESS_TENTATIVE_PATTERN.exec(accessText)?.[0] ?? null;
        if (cond !== null || isQuestion) {
          const f = makeFinding({
            field: 'accessTiming',
            subject: release === 'later' ? 'Future accounts / login' : 'Login / user accounts',
            kind: 'constraint',
            value:
              release === 'later'
                ? 'Whether to include this in a later release is undecided'
                : 'Login requirement unresolved',
            owner: 'unknown',
            release,
            condition: cond,
            evidenceStatus: 'Unclear',
            evidence: ev !== null ? [ev] : [],
          });
          findingSourceOrder.set(f.findingId, sourceOrder);
          if (release !== 'later') {
            makeOpenDecision({
              linkedFindings: [f],
              field: 'accessTiming',
              subject: 'Login / user accounts',
              release,
              possibleFeeChange: true,
              sourceOrder,
            });
          }
        } else if (part || POSITIVE_REQUIREMENT_PATTERN.test(text)) {
          const f = makeFinding({
            field: 'accessTiming',
            subject: 'Login / user accounts',
            kind: 'deliverable',
            value: 'Login / user accounts requested',
            owner: 'freelancer',
            release,
            condition: null,
            evidenceStatus: 'Confirmed',
            evidence: ev !== null ? [ev] : [],
          });
          findingSourceOrder.set(f.findingId, sourceOrder);
        }
      }

    }

    // A recognised site or date does not cover the rest of its sentence.
    // Keep a separate, reviewable finding for each explicit request object.
    for (const phrase of requestPhrases(text, listed, true)) {
      const name = phrase.text;
      // The accessibility finding retains the entire qualified instruction.
      // Do not turn its shorter noun phrase into a second, unconditional task.
      if (access && accessibilityPattern.test(name) &&
          findings.slice(beforeCount).some(f=>f.subject==='Accessibility')) continue;
      // The specialist pass needs its own verb ("design 3 banners"). In a
      // list, a later item can share the first verb ("design 2 signs and 3
      // banners"). Only process spans the specialist pass didn't cover.
      if (clientSupplySpans.some(s => spansOverlap(phrase.start, phrase.end, s.start, s.end)) ||
          findings.slice(beforeCount).some(f =>
          ['imageCount', 'imageSupply', 'images'].includes(f.field) && f.evidence.some(e =>
            spansOverlap(phrase.start + clause.start, phrase.end + clause.start, e.start, e.end)))) continue;
      if (/^(?:preferably|ideally|tentatively|roughly|around|about|approximately|circa|approx\.?|~)$/i.test(name)) continue;
      if (isWebsiteNounPhrase(name) || (!printScope && PAGE_COUNT_PATTERN.test(name)) ||
          REVISION_COUNT_PATTERN.test(name) || PAYMENT_TERM_PATTERN.test(name) ||
          canonicalizeAccessTerm(name) || ORDER_SCOPE_PATTERN.test(name) ||
          COPY_PATTERN.test(name) || HOSTING_PATTERN.test(name) ||
          VAGUE_URGENCY_PATTERN.test(name) || RELATIVE_DATE_PATTERN.test(name) ||
          EXPLICIT_DATE_PATTERNS.some((pattern) => pattern.test(name)) ||
          findPositiveDesignReference(name) || /^(?:cinematic|minimalist|elegant|intuitive|eye-catching|attractive|beautiful|modern|fresh|simple|clean|premium|fast|sleek|professional)$/i.test(name)) continue;
      const instruction = throughInstruction(text, phrase.end);
      const condition = extractCondition(instruction) ?? extractTentativePhrase(instruction);
      const release = detectRelease(instruction);
      const uncertain = phrase.tentative || condition !== null || release === 'later';
      const key = JSON.stringify([name.toLowerCase(), release, uncertain, condition]);
      if (seenFeatures.has(key)) continue;
      const ev = findClauseEvidence(source, clause, phrase.start, phrase.end);
      if (!ev) continue;
      seenFeatures.add(key);
      const counted = COUNTED_IMAGE.exec(name.replace(/^(?:somewhere\s+around|approximately|approx\.?|roughly|around|about|circa|[~≈])\s+/i, ''))?.[1];
      // A page count can qualify a portfolio, brochure or other requested
      // deliverable. Keep its name and evidence without assuming a website.
      const pagePrefix = printScope && !counted && !PAGE_ALTERNATIVES.test(name)
        ? PAGE_COUNT_PATTERN.exec(name) : null;
      const pageItem = pagePrefix?.index === 0 && extractQuantityTokens(name).length === 1
        ? name.slice(pagePrefix[0].length).trim() : '';
      const subject = capitalizeFirst(pageItem || name);
      const finding = makeFinding({
        field: counted ? 'imageCount' : pageItem ? 'launchScope' : 'featureScope',
        unit: counted ? (/banner/i.test(counted) ? 'banners' : 'images') : pageItem ? 'pages' : null,
        subject,
        kind: uncertain ? 'constraint' : 'deliverable',
        value: name,
        owner: uncertain ? 'unknown' : 'freelancer',
        release,
        condition,
        evidenceStatus: uncertain ? 'Unclear' : 'Confirmed',
        evidence: [ev],
      });
      findingSourceOrder.set(finding.findingId, sourceOrder);
      if (counted) {
        hasAnyImageFinding = true;
        imageInstructions.push({finding, group:assetGroup(counted), byClient:false});
      }
      if (uncertain && release !== 'later') {
        makeOpenDecision({ linkedFindings: [finding], field: 'featureScope',
          subject, release, sourceOrder });
      }
    }

    if (!handledByExclusionOrNegation) {
      // Generic conditional/tentative clause that wasn't already handled by budget/pages/assets/payments/access/order
      if (
        (clauseCondition !== null || clauseTentative !== null) &&
        findings.length === beforeCount
      ) {
        const ev = findFullClauseEvidence(source, clause);
        const cond = clauseCondition ?? clauseTentative;
        const f = makeFinding({
          field: 'featureScope',
          subject: 'Conditional scope item',
          kind: 'constraint',
          value: text,
          owner: 'unknown',
          release: clauseRelease,
          condition: cond,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        if (clauseRelease !== 'later') {
          makeOpenDecision({
            linkedFindings: [f],
            field: 'featureScope',
            subject: 'Conditional scope item',
            release: clauseRelease,
            possibleFeeChange: true,
            sourceOrder,
          });
        }
      }
    }

    // -----------------------------------------------------------------------
    // 5. Explicit answers for missing-field suppression (AT18 complete request)
    // -----------------------------------------------------------------------
    const limit = AREA_LIMIT.exec(text);
    if (limit && !isLocallyNegated(text, limit.index)) {
      const ev = findClauseEvidence(source, clause, limit.index, limit.index + limit[0].length);
      const uncertain = clauseCondition ?? clauseTentative ?? (text.includes('?') ? 'Check service area' : null);
      if (ev) {
        const f = makeFinding({
          field: 'serviceArea', subject: 'Service area', kind: 'constraint', value: ev.quote,
          owner: 'unknown', release: clauseRelease, condition: uncertain,
          evidenceStatus: uncertain ? 'Unclear' : 'Confirmed', evidence: [ev],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        if (uncertain) makeOpenDecision({ linkedFindings: [f], field: 'featureScope',
          subject: 'Service area', release: clauseRelease, sourceOrder });
      }
    }
    const purposeRange = extractPurposeRange(text);
    if (purposeRange !== null) {
      hasPurposeAnswer = true;
      const ev = findClauseEvidence(
        source,
        clause,
        purposeRange.start,
        purposeRange.end,
      );
      const f = makeFinding({
        field: 'purpose',
        subject: 'Site purpose and users',
        kind: 'fact',
        value: purposeRange.value,
        owner: 'client',
        release: 'unknown',
        condition: null,
        evidenceStatus: 'Confirmed',
        evidence: ev !== null ? [ev] : [],
      });
      findingSourceOrder.set(f.findingId, sourceOrder);
    }

    const hostingMatch = HOSTING_PATTERN.exec(text);
    if (hostingMatch !== null) {
      const localHostingSub = getLocalSubclauseContaining(
        text,
        hostingMatch.index,
        hostingMatch.index + hostingMatch[0].length,
      );
      const hostingNegated =
        isLocallyNegated(text, hostingMatch.index) ||
        LOCAL_UNAVAILABLE_STATUS_PATTERN.test(localHostingSub);

      if (hostingNegated) {
        hasOpenHostingDecision = true;
        const ev = findFullClauseEvidence(source, clause);
        const f = makeFinding({
          field: 'hosting',
          subject: 'Hosting',
          kind: 'fact',
          value: 'Hosting not arranged / unresolved',
          owner: 'unknown',
          release: 'unknown',
          condition: clauseCondition,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        makeOpenDecision({
          linkedFindings: [f],
          field: 'hosting',
          subject: 'Hosting',
          release: 'launch',
          sourceOrder,
        });
      } else {
        hasHostingAnswer = true;
        const ev = findClauseEvidence(
          source,
          clause,
          hostingMatch.index,
          hostingMatch.index + hostingMatch[0].length,
        );
        const f = makeFinding({
          field: 'hosting',
          subject: 'Hosting',
          kind: 'fact',
          value: hostingMatch[0],
          owner: /\b(?:we|client|our)\b/i.test(text) ? 'client' : 'unknown',
          release: 'unknown',
          condition: null,
          evidenceStatus: 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      }
    }

    const copyMatch = COPY_PATTERN.exec(text);
    if (copyMatch !== null) {
      const localCopySub = getLocalSubclauseContaining(
        text,
        copyMatch.index,
        copyMatch.index + copyMatch[0].length,
      );
      const copyNegated =
        isLocallyNegated(text, copyMatch.index) ||
        LOCAL_UNAVAILABLE_STATUS_PATTERN.test(localCopySub);

      if (copyNegated) {
        hasOpenCopyDecision = true;
        const ev = findFullClauseEvidence(source, clause);
        const f = makeFinding({
          field: 'copy',
          subject: 'Final copy',
          kind: 'asset',
          value: 'Final copy not ready / unresolved',
          owner: 'unknown',
          release: 'unknown',
          condition: clauseCondition,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        makeOpenDecision({
          linkedFindings: [f],
          field: 'copy',
          subject: 'Final copy',
          release: 'launch',
          sourceOrder,
        });
      } else if (!hasCopyAnswer) {
        hasCopyAnswer = true;
        const ev = findClauseEvidence(
          source,
          clause,
          copyMatch.index,
          copyMatch.index + copyMatch[0].length,
        );
        const f = makeFinding({
          field: 'copy',
          subject: 'Final copy',
          kind: 'asset',
          value: copyMatch[0],
          owner: /\b(?:we|client|our|team)\b/i.test(text) ? 'client' : 'unknown',
          release: 'unknown',
          condition: null,
          evidenceStatus: 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      }
    }

    const approverMatch = SIGNER_PATTERN.exec(text) ?? (/\b(?:subject to|pending|only after|awaiting)\b[^,;.!?]*\bsign[\s-]?off\b/i.test(text) ? null : APPROVER_PATTERN.exec(text));
    if (approverMatch !== null) {
      const localApproverSub = getLocalSubclauseContaining(
        text,
        approverMatch.index,
        approverMatch.index + approverMatch[0].length,
      );
      const approverNegated =
        isLocallyNegated(text, approverMatch.index) ||
        LOCAL_UNAVAILABLE_STATUS_PATTERN.test(localApproverSub) ||
        /\?|\b(?:unassigned|undecided|unknown|tbd|pending|not yet|not decided|who|may|might|perhaps|maybe|nobody|no one|someone|if|unless)\b/i.test(localApproverSub);

      if (approverNegated) {
        hasOpenApproverDecision = true;
        const ev = findFullClauseEvidence(source, clause);
        const f = makeFinding({
          field: 'approver',
          subject: 'Approver / sign-off',
          kind: 'fact',
          value: 'Approver not assigned / unresolved',
          owner: 'unknown',
          release: 'unknown',
          condition: clauseCondition,
          evidenceStatus: 'Unclear',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
        makeOpenDecision({
          linkedFindings: [f],
          field: 'approver',
          subject: 'Approver / sign-off',
          release: 'launch',
          sourceOrder,
        });
      } else {
        hasApproverAnswer = true;
        const ev = findClauseEvidence(
          source,
          clause,
          approverMatch.index,
          approverMatch.index + approverMatch[0].length,
        );
        const f = makeFinding({
          field: 'approver',
          subject: 'Approver / sign-off',
          kind: 'fact',
          value: approverMatch[0],
          owner: 'client',
          release: 'unknown',
          condition: null,
          evidenceStatus: 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      }
    }

    if (styleMatches.length === 0) {
      const refMatch = findPositiveDesignReference(text);
      if (refMatch !== null) {
        const ev = findClauseEvidence(
          source,
          clause,
          refMatch.index,
          refMatch.index + refMatch[0].length,
        );
        const f = makeFinding({
          field: 'style',
          subject: 'Design reference',
          kind: 'fact',
          value: refMatch[0],
          owner: 'client',
          release: 'unknown',
          condition: null,
          evidenceStatus: 'Confirmed',
          evidence: ev !== null ? [ev] : [],
        });
        findingSourceOrder.set(f.findingId, sourceOrder);
      }
    }

    // A recogniser can return just "5 pages" from "around 5 pages". Reattach
    // the qualifier to that evidence only, leaving adjacent fixed terms alone.
    for (const estimate of estimates(text)) {
      if (isLocallyNegated(text, estimate.start)) continue;
      if (estimate.type==='timing' && [...intermediate].some(i=>i>=estimate.start&&i<estimate.end)) continue;
      const field = estimate.type === 'amount' ? 'budget' :
        estimate.type === 'timing' ? 'launchDate' : 'featureScope';
      const ask = (item: Finding, quote: string) => {
        const existing = openDecisions.findIndex(d => d.affectedFindingIds.includes(item.findingId));
        const suggestedQuestion = estimateQuestion(estimate, quote);
        if (existing < 0) {
          makeOpenDecision({linkedFindings:[item], subject:item.subject,
            field:isQuestionField(item.field) ? item.field : field, release:item.release,
            sourceOrder, possibleFeeChange:estimate.type !== 'timing', suggestedQuestion});
        } else if (!item.condition && !openDecisions[existing]!.hasConflict) {
          openDecisions[existing] = {...openDecisions[existing]!, suggestedQuestion};
        }
      };
      let matched = false;
      for (let i = beforeCount; i < findings.length; i++) {
        const f = findings[i]!;
        const ev = f.evidence[0];
        if (!ev || ev.clauseId !== clause.clauseId || ev.start >= clause.start + estimate.end ||
            ev.end <= clause.start + estimate.target) continue;
        matched = true;
        if (f.kind === 'exclusion' || f.evidence.length > 1) continue;
        if (f.kind === 'date' && estimate.start === estimate.target && estimate.triggerStart === undefined && f.evidenceStatus === 'Unclear') continue;
        const anchor = findClauseEvidence(source, clause, Math.min(ev.start - clause.start, estimate.start),
          Math.max(ev.end - clause.start, estimate.end));
        if (!anchor) continue;
        const item: Finding = {...f, evidenceStatus:'Unclear', evidence:[anchor],
          value:f.evidenceStatus === 'Unclear' ? f.value : anchor.quote,
          kind:f.kind === 'deliverable' ? 'constraint' : f.kind,
          owner:f.owner === 'freelancer' ? 'unknown' : f.owner};
        findings[i] = item;
        ask(item, anchor.quote);
      }
      if (matched || handledByExclusionOrNegation || (estimate.start === estimate.target && estimate.triggerStart === undefined)) continue;
      const tail = text.slice(estimate.end).split(/[,;.!?]|\s+(?:by|and|or|for|but|if|with|before|after|on|in|within|at|asap|quickly)\b/i, 1)[0]!.trimEnd();
      const end = estimate.end + (estimate.type === 'quantity' && tail.length <= 60 ? tail.length : 0);
      const anchor = findClauseEvidence(source, clause, estimate.start, end);
      if (!anchor) continue;
      const item = makeFinding({field, subject:field === 'budget' ? 'Budget' :
        field === 'launchDate' ? 'Delivery deadline' : 'Estimated quantity',
        kind:field === 'budget' ? 'budget' : field === 'launchDate' ? 'date' : 'constraint',
        value:anchor.quote, owner:'unknown', release:clauseRelease, condition:clauseCondition,
        evidenceStatus:'Unclear', evidence:[anchor]});
      findingSourceOrder.set(item.findingId, sourceOrder);
      if (field === 'budget') hasOpenBudgetDecision = true;
      if (field === 'launchDate') hasLaunchDateFinding = true;
      ask(item, anchor.quote);
    }

    // Any non-empty, non-greeting clause that yielded zero findings goes to unmatchedClauseIds
    if (findings.length === beforeCount) {
      unmatchedClauseIds.push(clause.clauseId);
    }
  }

  // -------------------------------------------------------------------------
  // 6. Open style decisions (only if no design reference anywhere in request)
  // -------------------------------------------------------------------------
  if (!hasDesignReference) {
    for (const { finding, sourceOrder } of styleFindingsToOpen) {
      makeOpenDecision({
        linkedFindings: [finding],
        field: 'style',
        subject: 'Design style',
        release: 'unknown',
        sourceOrder,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 7. Internal contradiction check within the same request (check_conflict)
  // -------------------------------------------------------------------------
  // Link both instructions regardless of their order. Having files does not
  // itself promise supply, and different asset groups may have different owners.
  const clientInstructions = imageInstructions.filter((item) => item.byClient);
  for (const { finding, group, byClient } of imageInstructions) {
    if (byClient) continue;
    const competing = clientInstructions.filter((client) =>
      client.group === group && releasesOverlap(client.finding.release, finding.release));
    if (competing.length === 0 && finding.field !== 'imageSupply') continue;
    if (!competing.length && finding.field === 'imageSupply' && !finding.condition && !source.originalText.slice(finding.evidence[0]?.end ?? 0).match(/^\s*\?/) &&
        /^(?:(?:please|you (?:must|should|will))\s+)?(?:find|source|provide|supply|select|choose|obtain)\s/i.test(finding.evidence[0]?.quote ?? '')) {
      // Explicit ownership and an unspecified quantity are independent facts.
      const index = findings.indexOf(finding);
      const count: Finding = { ...finding, field: 'imageCount', subject: 'Number of images', owner: 'unknown',
        value: 'Image quantity has not been specified' };
      findings[index] = count;
      const task = makeFinding({field: 'imageSupply', subject: finding.subject, kind: 'deliverable',
        value: finding.evidence[0]!.quote, owner: 'freelancer', release: finding.release,
        evidenceStatus: 'Confirmed', evidence: finding.evidence});
      const sourceOrder = findingSourceOrder.get(finding.findingId) ?? null;
      if (sourceOrder !== null) findingSourceOrder.set(task.findingId, sourceOrder);
      makeOpenDecision({linkedFindings: [count], field: 'imageCount', subject: count.subject,
        possibleFeeChange: true, release: count.release, sourceOrder});
      continue;
    }
    const linkedFindings = [...competing.map((entry) => entry.finding), finding];
    hasOpenImageDecision = true;
    makeOpenDecision({
      linkedFindings,
      field: 'images',
      subject: 'Images sourcing and licences',
      hasConflict: competing.length > 0,
      possibleFeeChange: true,
      release: finding.release,
      sourceOrder: findingSourceOrder.get(finding.findingId) ?? null,
    });
  }

  const confirmedExclusions = findings.filter(
    (f) => f.kind === 'exclusion' && f.evidenceStatus === 'Confirmed',
  );
  const confirmedPositives = findings.filter(
    (f) =>
      (f.kind === 'deliverable' || f.kind === 'fact') &&
      f.evidenceStatus === 'Confirmed',
  );
  const emittedConflictKeys = new Set<string>();

  for (const excl of confirmedExclusions) {
    const exclTopic = getTopicForFinding(excl);
    if (exclTopic === null) {
      continue;
    }
    for (const pos of confirmedPositives) {
      const posTopic = getTopicForFinding(pos);
      if (posTopic !== exclTopic) {
        continue;
      }
      if (!releasesOverlap(excl.release, pos.release)) {
        continue;
      }
      const pairKey = `${excl.findingId}::${pos.findingId}`;
      if (emittedConflictKeys.has(pairKey)) {
        continue;
      }
      emittedConflictKeys.add(pairKey);

      const conflictField: QuestionField =
        exclTopic === 'access' ? 'accessTiming' : 'featureScope';
      const conflictRelease: ReleaseScope =
        excl.release === 'launch' || pos.release === 'launch'
          ? 'launch'
          : excl.release;
      const exclOrder = findingSourceOrder.get(excl.findingId) ?? null;

      makeOpenDecision({
        linkedFindings: [excl, pos],
        field: conflictField,
        subject: excl.subject,
        release: conflictRelease,
        hasConflict: true,
        possibleFeeChange: true,
        sourceOrder: exclOrder,
      });
    }
  }

  // Distinct client project-budget amounts (including multi-currency) in the same request
  const clientBudgetFindings = findings.filter(
    (f) => f.field === 'budget' && f.kind === 'budget' && f.subject === 'Project budget',
  );
  const distinctBudgetKeys = new Set(
    clientBudgetFindings.map((f) => normalizeCurrencyKey(f.value)),
  );
  if (distinctBudgetKeys.size >= 2) {
    hasOpenBudgetDecision = true;
    const firstBudgetOrder =
      findingSourceOrder.get(clientBudgetFindings[0]!.findingId) ?? null;
    makeOpenDecision({
      linkedFindings: clientBudgetFindings,
      field: 'budget',
      subject: 'Project budget',
      release: 'unknown',
      hasConflict: true,
      possibleFeeChange: true,
      sourceOrder: firstBudgetOrder,
    });
  }

  // -------------------------------------------------------------------------
  // 8. Missing fields (AT04): shared project gaps vs. website-specific gaps.
  // -------------------------------------------------------------------------
  if (!isGenuineWebsiteRequest && !hasLicenceAnswer && !hasOpenImageDecision &&
      findings.some(f => f.field === 'imageSupply' && f.kind === 'deliverable')) {
    const fee = makeFinding({field:'licences', subject:'Image licences', kind:'fact', value:'Not stated in request',
      owner:'unknown',release:'unknown',evidenceStatus:'Missing',evidence:[]});
    makeOpenDecision({linkedFindings:[fee],field:'licences',subject:fee.subject,release:'unknown',
      possibleFeeChange:true,sourceOrder:null});
  }
  // Offer project-level gaps only when an actual brief is present. A greeting, a
  // past project or an isolated instruction is not a website discovery checklist.
  if (!isGenuineWebsiteRequest && findings.some(f => f.kind !== 'exclusion' && f.release !== 'later' &&
      (f.field === 'featureScope' || f.field === 'imageCount') && f.evidence.length > 0 &&
      ((f.kind === 'deliverable' && f.owner === 'freelancer' && f.evidenceStatus === 'Confirmed') ||
       f.evidence.some(e => estimates(e.quote).some(es => es.type === 'quantity'))))) {
    const gap = (field: QuestionField, subject: string, kind: FindingKind) => {
      const item = makeFinding({field,subject,kind,value:'Not stated in request',owner:'unknown',
        release:'unknown',evidenceStatus:'Missing',evidence:[]});
      makeOpenDecision({linkedFindings:[item],field,subject,release:'unknown',sourceOrder:null});
    };
    if (!hasLaunchDateFinding) gap('launchDate','Delivery deadline','date');
    if (!hasClientBudgetFinding && !hasOpenBudgetDecision) gap('budget','Project budget','budget');
    if (!hasApproverAnswer && !hasOpenApproverDecision) gap('approver','Project approval','fact');
    if (/\b(?:video|reel|film|trailer|podcast|animation)s?\b/i.test(source.originalText) &&
        !/\b(?:\d+\s*[- ]?(?:min(?:ute)?s?|sec(?:ond)?s?|hours?)|duration|runtime)\b/i.test(source.originalText)) {
      gap('featureScope','Running time','constraint');
    }
  }

  if (isGenuineWebsiteRequest) {
    if (!hasPurposeAnswer) {
      const f = makeFinding({
        field: 'purpose',
        subject: 'Site purpose and users',
        kind: 'fact',
        value: 'Not stated in request',
        owner: 'unknown',
        release: 'launch',
        evidenceStatus: 'Missing',
        evidence: [],
      });
      makeOpenDecision({
        linkedFindings: [f],
        field: 'purpose',
        subject: 'Site purpose and users',
        release: 'launch',
        sourceOrder: null,
      });
    }

    if (!hasLaunchScopeAnswer && !hasOpenLaunchScopeDecision) {
      const f = makeFinding({
        field: 'launchScope',
        subject: 'Launch scope',
        kind: 'fact',
        value: 'Not stated in request',
        owner: 'unknown',
        release: 'launch',
        evidenceStatus: 'Missing',
        evidence: [],
      });
      makeOpenDecision({
        linkedFindings: [f],
        field: 'launchScope',
        subject: 'Launch scope',
        release: 'launch',
        possibleFeeChange: true,
        sourceOrder: null,
      });
    }

    if (!hasLaunchDateFinding) {
      const f = makeFinding({
        field: 'launchDate',
        subject: 'Launch date',
        kind: 'date',
        value: 'Not stated in request',
        owner: 'unknown',
        release: 'launch',
        evidenceStatus: 'Missing',
        evidence: [],
      });
      makeOpenDecision({
        linkedFindings: [f],
        field: 'launchDate',
        subject: 'Launch date',
        release: 'launch',
        sourceOrder: null,
      });
    }

    if (!hasOpenImageDecision && (!hasAnyImageFinding || !hasLicenceAnswer)) {
      if (!hasAnyImageFinding) {
        const f = makeFinding({
          field: 'images',
          subject: 'Images sourcing and licences',
          kind: 'asset',
          value: 'Not stated in request',
          owner: 'unknown',
          release: 'launch',
          evidenceStatus: 'Missing',
          evidence: [],
        });
        makeOpenDecision({
          linkedFindings: [f],
          field: 'images',
          subject: 'Images sourcing and licences',
          release: 'launch',
          sourceOrder: null,
        });
      } else if (!hasLicenceAnswer) {
        const f = makeFinding({
          field: 'licences',
          subject: 'Image licences',
          kind: 'fact',
          value: 'Not stated in request',
          owner: 'unknown',
          release: 'launch',
          evidenceStatus: 'Missing',
          evidence: [],
        });
        makeOpenDecision({
          linkedFindings: [f],
          field: 'licences',
          subject: 'Image licences',
          release: 'launch',
          sourceOrder: null,
        });
      }
    }

    if (!hasClientBudgetFinding && !hasOpenBudgetDecision) {
      const f = makeFinding({
        field: 'budget',
        subject: 'Project budget',
        kind: 'budget',
        value: 'Not stated in request',
        owner: 'unknown',
        release: 'launch',
        evidenceStatus: 'Missing',
        evidence: [],
      });
      makeOpenDecision({
        linkedFindings: [f],
        field: 'budget',
        subject: 'Project budget',
        release: 'launch',
        possibleFeeChange: true,
        sourceOrder: null,
      });
    }

    if (!hasHostingAnswer && !hasOpenHostingDecision) {
      const f = makeFinding({
        field: 'hosting',
        subject: 'Hosting',
        kind: 'fact',
        value: 'Not stated in request',
        owner: 'unknown',
        release: 'launch',
        evidenceStatus: 'Missing',
        evidence: [],
      });
      makeOpenDecision({
        linkedFindings: [f],
        field: 'hosting',
        subject: 'Hosting',
        release: 'launch',
        sourceOrder: null,
      });
    }

    if (!hasCopyAnswer && !hasOpenCopyDecision) {
      const f = makeFinding({
        field: 'copy',
        subject: 'Final copy',
        kind: 'asset',
        value: 'Not stated in request',
        owner: 'unknown',
        release: 'launch',
        evidenceStatus: 'Missing',
        evidence: [],
      });
      makeOpenDecision({
        linkedFindings: [f],
        field: 'copy',
        subject: 'Final copy',
        release: 'launch',
        sourceOrder: null,
      });
    }

    if (!hasApproverAnswer && !hasOpenApproverDecision) {
      const f = makeFinding({
        field: 'approver',
        subject: 'Approver / sign-off',
        kind: 'fact',
        value: 'Not stated in request',
        owner: 'unknown',
        release: 'launch',
        evidenceStatus: 'Missing',
        evidence: [],
      });
      makeOpenDecision({
        linkedFindings: [f],
        field: 'approver',
        subject: 'Approver / sign-off',
        release: 'launch',
        sourceOrder: null,
      });
    }
  }

  for (const f of findings) {
    if (f.field !== 'budget' || f.owner !== 'client' || f.evidenceStatus !== 'Unclear' ||
        openDecisions.some(d => d.affectedFindingIds.includes(f.findingId))) continue;
    makeOpenDecision({linkedFindings:[f], field:'budget', subject:f.subject, release:f.release,
      possibleFeeChange:true, sourceOrder:findingSourceOrder.get(f.findingId) ?? null,
      suggestedQuestion:'Is the stated budget a firm limit or an estimate?'});
  }

  // A deadline on a prerequisite is not a website launch. Tie offline prompts to
  // the quoted work instead of using web-discovery wording for unrelated trades.
  if (!isGenuineWebsiteRequest) {
    for (const [i,f] of findings.entries()) {
      if (f.field === 'purpose' && f.subject === 'Site purpose and users') {
        findings[i] = {...f, subject:'Project purpose and audience'};
      }
      if (!/\b(?:launch|go live)\b/i.test(source.originalText) &&
          f.field === 'launchDate' && f.subject === 'Launch date') {
        findings[i] = {...f, subject:f.condition ? 'Approval or timing' : 'Delivery deadline',
          value:f.value.replace('exact launch date','exact date')};
      }
    }
    for (const [i,d] of openDecisions.entries()) {
      const f = findings.find(f => d.affectedFindingIds.includes(f.findingId));
      if (d.field === 'purpose' && d.subject === 'Site purpose and users' && f) {
        openDecisions[i] = {...d, subject:f.subject};
      }
      if (!/\b(?:launch|go live)\b/i.test(source.originalText) && d.field === 'launchDate' && f) {
        openDecisions[i] = {
          ...d,
          subject:f.subject,
          ...(d.suggestedQuestion ? {} : {
            suggestedQuestion:f.condition ? 'When must the prerequisite be confirmed, and when is the work due?'
              : 'When should the finished work be delivered?',
          }),
        };
      }
    }
  }
  for (const [i, d] of openDecisions.entries()) {
    if (d.field !== 'featureScope' || d.hasConflict || d.suggestedQuestion) continue;
    const f = findings.find(item => d.affectedFindingIds.includes(item.findingId));
    if (f?.condition && f.subject.length <= 100) {
      openDecisions[i] = {...d, suggestedQuestion:'What needs to be confirmed before proceeding with “' + f.subject + '”?'};
    }
  }
  return {
    clauses,
    findings,
    openDecisions,
    checksExecuted: [...ALLOWED_CHECKS],
    unmatchedClauseIds,
  };
}
