import { extractQuantityTokens } from './quantity';
import { estimates } from './uncertainty';
import { withoutTrailingDeadline } from './dateContext';

/**
 * Extract the objects of requests, independently of the product vocabulary.
 * Offsets always point into the untouched clause. Domain rules still own
 * dates, counts, access, money, assets and other specialised fields.
 */
export interface RequestPhrase {
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly tentative: boolean;
}

const heading = /^(?:(?:website|app|project|core|required|key|requested|main|must[- ]have)\s+)?(?:features?|functionality|requirements?|deliverables?|scope|must[- ]haves?|pages?|sections?|screens?|modules?|please include|we need|include)\s*(?::|-|include\b|are\b)\s*/i;
const bullet = /^\s*(?:[-*•–—]|\d+[.)])\s+/u;
const lookingFor = /^(?:(?:i['’]m|we['’]re|we are|i am)\s+)?(?:looking|searching)\s+(?:for|to)\s+/i;
const request = /^(?:(?:we|i|our team|the client|(?:our|my|the)\s+[\p{L}-]+(?:\s+[\p{L}-]+)?)(?:['’]d like|\s+(?:would like|wants?|needs?|requires?))(?:\s+(?:you\s+)?to)?|(?:it|we|the (?:site|website|app|system|platform))\s+(?:should|must|needs? to|shall|will)\s+(?:have|include|offer|support|provide|feature|contain|show|display|allow|enable)|(?:must|should)\s+(?:have|include|support)|(?:can|could|would|will)\s+you|(?:need|want|require)s?)\s+/iu;
const action = /^(?:clean(?: up)?|restore|repair|mix|transcribe|proofread|digitize|digitise|plan|photograph|retouch|shoot|coordinate|organi[sz]e|paint|draw|renovate|coach|consult|audit|tutor|edit|produce|write|compose|record|film|animate|translate|prepare|redesign|illustrate|draft|print|format|convert|export|automate|generate|organize|organise|analy[sz]e|add|include|implement|build|create|develop|design|integrate|support|enable|provide|set up|make|deliver|offer|show|display|install|incorporate|give us)\s+/i;
const actor = /^(?:[\p{L}-]+(?:\s+[\p{L}-]+)?\s+(?:must|should|can|need to|shall)\s+(?:be able to\s+)?|(?:let|allow|enable)\s+[\p{L}-]+\s+(?:to\s+)?)/iu;
const container = /\b(?:website|site|portal|storefront|platform|dashboard|application|app|page|store|shop|system|tool|project|solution|service|product|it)(?:\s*:\s*|\s+(?:(?:that|which)\s+)?(?:includes?|features?|offers?|supports?|has|with|featuring|containing|lets?|allows?|where|needs?|to)\s+)/i;
const containerContext = /\b(?:website|site|portal|storefront|platform|dashboard|application|app|page|store|shop|system|tool|project|portfolio)\b/i;
const withDetails = /\s+(?:with|including|featuring|that includes|that supports|where)\s+/i;
const leadingWith = /^(?:with|including|featuring)\s+/i;
const nonFeatureWithObject = /^(?:help|your|our|my|this|that|time|regards|thanks)\b/i;
const standaloneSiteLead = /^(?:(?:a|an|the|our|new|modern|simple|basic|small|online|web|e-?commerce|digital|retail)\s+)*(?:website|site|storefront|web\s*app|online\s+store|web\s+store|store|shop)$/i;
const quoteOrBookingFormPhrase = /\b(?:contact|enquir(?:y|ies)|inquir(?:y|ies)|booking|quote|callback|lead)\s+form\b|\bbooking\b/i;
const descriptive = /\b(?:current|existing|old|previous|live|legacy)\s+(?:website|site|app|system|page|store|platform)\s+(?:has|had|already|supports?|offers?|includes?|with)\b/i;
const clientAction = /^(?:we|i|they|our team)(?:(?:['’]ll|['’]ve)\s+|\s+(?:have|will|can|already|supply|provide|send)\b)/i;
const indirectAsk = /\b(?:please|kindly)\s+(?=(?:include|create|add|build|design|integrate|implement|set up|enable)\b)/i;
const introducesList = /\b(?:website|site|project|app|platform|brief|launch|release|version|phase)\b/i;
const negative = /\b(?:no|not|never|without|exclude|remove|cancel(?:led|ed)?|drop|omit|skip|don['’]?t|won['’]?t|shouldn['’]?t|can['’]?t|avoid|instead of|except)\b/i;
const metadata = /\b(?:today|tomorrow|asap|urgent(?:ly)?|quickly|soon|spend|fees?|licen[cs]es?|hosting|hosted|deadline|revisions?|approval|approver|sign[- ]off|reference|logo files|final (?:text|copy|content)|existing|currently|already|please advise|how much|what it costs)\b/i;
const estimate = /\b(?:quotes?|budget|costs?|price|estimates?)\b(?!\s+(?:calculator|builder|generator|tracker|filter|range|slider|list|comparison|table|estimator|request|form|tool|page|widget)\b)/i;
const asset = /\b(?:photos?|pictures?|assets?|banners?|images?|photography|shots?)\b(?!\s+(?:gallery|galleries|carousel|upload|uploader|editor|viewer|search|slider|picker|library|page|grid|tool|album|sharing|management)\b)/i;
const filler = /^(?:it|this|that|something|anything|everything|help|all|none|both|more|later|you|us|a|the|some|as well|asap|thanks?|please|to|to be confirmed|tbd|what|how|when|why|where|who|do|whether|please let|let me know|send|supply|find|provide|handle|pay|confirm|discuss|decide|tell|know|check if|make sure|ensure|arrange hosting|launch|go live|finish|done|ready|we|i|they|he|she|our team|my team|call|talk|check|reply|email(?!\s+(?:confirmation|form|sign[\s-]?up|newsletter|capture|alerts?|notifications?|templates?|list|field|verification|marketing|integration|subscription)\b)|meet|schedule|review|share|postpone)\b/i;
const timing = /\s+(?:at launch|for (?:the )?launch|in (?:v[12]|phase \d+)|later|eventually|after launch|asap|quickly|urgently|only if|if|unless|subject to|provided that|depending on|before launch|as well|please)\b/i;

export function startsFeatureList(text: string): boolean {
  const match = heading.exec(text.trim());
  return match !== null && match[0].length === text.trim().length;
}

export function isListItem(text: string): boolean {
  return bullet.test(text);
}

// Stop at a new instruction, not a plain list item or "but only if ...".
// Keep leading conditions and questions, which can qualify the whole list.
export function throughInstruction(text: string, end: number): string {
  if (text.includes('?')) return text;
  const boundary = text.slice(end).search(
    /(?:,|\b(?:and|but|however|whereas)\b)\s*(?:(?:please|also|and|but|we|i)\s+)*(?:(?:may|might|could|will)\s+(?:also\s+)?)?(?:include|add|provide|enable|support|implement|allow|with|maybe|possibly|optionally|(?:our\s+|the\s+)?(?:budget|deadline|delivery date)\b(?!\s+(?:calculator|tracker|tool))|need|want|request|require)\b/i,
  );
  return boundary < 0 ? text : text.slice(0, end + boundary);
}

export function requestPhrases(text: string, inList: boolean, includeCountedAssets = false, separateDate = true): RequestPhrase[] {
  const phrases: RequestPhrase[] = [];
  // A conjunction only continues an active request. A new verb may restart
  // it after a contrast, e.g. "no chat, but include an appointment finder".
  const postRequest = /\s+(?:(?:is|are)\s+)?(?:needed|requested|required|mandatory|essential)[.!]?\s*$/i;
  let active = inList || postRequest.test(text);
  const cautiousPattern = /\?|\b(?:might|maybe|perhaps|possibly|could|consider|optional|if|unless|depending on|subject to|provided that|only after|contingent on|pending|nice to have|ideally|would be nice|either)\b/i;
  let cautious = false;
  const separators = /,(?!\d|\s*give\s+or\s+take\b)|;|\s+(?=without\b|with\s+no\b)|\s+(?:and|(?<!\bgive\s+)or(?!\s+(?:so|take|before|after)\b)|plus|but|however|also|as well as)\s+|\s+[&+]\s+|$/gi;
  let next = 0;
  let previous = '';
  for (const separator of text.matchAll(separators)) {
    const start = next;
    next = separator.index + separator[0].length;
    const connector = previous;
    previous = separator[0].trim().toLowerCase();
    let part = text.slice(start, separator.index).trim().replace(/[.!?]+$/, '').trim();
    part = part.replace(/^(?:hi|hello|hey|thanks)[!:\s-]+/i, '');
    if (!part) continue;
    if (/^(?:but|however)\b/i.test(part) || connector === 'but' || connector === 'however') active = false;
    part = part.replace(/^(?:but|however|and|or|also|plus)\s+/i, '');
    const isBullet = isListItem(part);
    part = part.replace(bullet, '').replace(/^(?:please|kindly|also|maybe|perhaps|ideally)\s+/i, '');
    if (separateDate) part = withoutTrailingDeadline(part);
    if (negative.test(part) || clientAction.test(part) || descriptive.test(part)) {
      active = false;
      continue;
    }
    if (active) part = part.replace(/^(?:with|including|featuring)\s+/i, '');
    else if (leadingWith.test(part)) {
      const candidate = part.replace(leadingWith, '');
      if (nonFeatureWithObject.test(candidate)) {
        continue;
      }
      part = candidate;
      active = true;
    }
    const leadIsStandaloneSite = !active && standaloneSiteLead.test(part) && previous === ',';
    const ask = indirectAsk.exec(part);
    if (ask && introducesList.test(part.slice(0, ask.index))) {
      part = part.slice(ask.index + ask[0].length);
    }
    const listHeading = heading.exec(part);
    if (listHeading) part = part.slice(listHeading[0].length);
    const subjectAction = /^(?:(?:it|(?:the|our) [\p{L}-]+)\s+(?:should|must|shall|needs? to)\s+)(?=(?:answer|send|notify|track|deliver|record|collect|calculate|handle|process|generate|export|import|summari[sz]e|accept|capture|book|schedule|sync|automate|list|sort|verify|monitor|show|display|connect|convert|recommend|create|manage|store|filter|translate|match)\b)/iu;
    const lead = request.exec(part) ?? subjectAction.exec(part) ?? lookingFor.exec(part);
    if (lead) part = part.slice(lead[0].length).replace(/^please\s+/i, '');
    const verb = action.exec(part);
    const ability = actor.test(part) && !/^(?:it|we|you|i|they|this|that)\s/i.test(part);
    if (verb && !ability && !/^(?:clean|restore|repair|mix|transcribe|proofread|digitize|digitise|plan|photograph|retouch|shoot|coordinate|organi[sz]e|paint|draw|renovate|coach|consult|audit|tutor|edit|translate|convert|automate|redesign|format|export|analy[sz]e)\b/i.test(verb[0])) part = part.slice(verb[0].length);
    const wrapper = container.exec(part) ?? (containerContext.test(part) && withDetails.exec(part));
    if (wrapper) {
      part = part.slice(wrapper.index + wrapper[0].length);
    }
    if (lead || verb || listHeading || ability || isBullet || wrapper || leadIsStandaloneSite) {
      active = true;
    } else if (!active) {
      continue;
    }
    if (leadIsStandaloneSite) continue;
    if (isBullet && !inList && !lead && !verb && !listHeading) cautious = true;
    // "Visitors can browse" could describe an existing capability.
    if (ability && /\bcan\b/i.test(part)) cautious = true;
    part = part.replace(postRequest, '').split(timing, 1)[0]!.trim()
      .replace(/,\s*(?:give\s+or\s+take|or\s+so|ideally|preferably|tentatively)\s*$/i, '')
      .replace(/^(?:a|an|the)\s+/i, '');
    // Ignore standalone trailing preference clauses ("ideally before launch").
    if (/^(?:before\s+(?:the\s+)?launch|after\s+(?:the\s+)?launch|give\s+or\s+take|or\s+so)$/i.test(part)) continue;
    // Separate the duration from the quantity ("10 or so signs in about two weeks").
    part = part.split(/\s+(?:in|within)\s+(?=(?:about|around|roughly|approximately)\s+\S+\s+(?:hours?|days?|weeks?|months?)\b)/i, 1)[0]!;
    if (/^(?:\d+(?:\.\d+)?\s*[- ]?(?:sec(?:ond)?s?|min(?:ute)?s?|hrs?|hours?)(?:\s+long)?|only|tbc)$/i.test(part)) continue;
    const isFormOrBooking = quoteOrBookingFormPhrase.test(part);
    if (part.length < 2 || part.length > 100 || part.split(/\s+/).length > 12 ||
        !/\p{L}/u.test(part) || /[@<>{}=:$₹£€]|https?:|www\.|\d{6}/i.test(part) ||
        filler.test(part) || metadata.test(part) || (estimate.test(part) && !isFormOrBooking) ||
        (asset.test(part) && (!includeCountedAssets || !extractQuantityTokens(part).length)) || negative.test(part)) continue;
    // The phrase is always a literal slice, even with repeated text and emoji.
    const offset = text.slice(start, separator.index).lastIndexOf(part);
    if (offset < 0) continue;
    const instruction = throughInstruction(text, start + offset + part.length);
    // A flexible deadline after the task qualifies the date, not the work.
    const deadline = estimates(instruction).find(signal =>
      signal.type === 'timing' && signal.start >= start + offset + part.length &&
      signal.triggerStart !== undefined);
    const task = deadline ? instruction.slice(0, deadline.start) + instruction.slice(deadline.end) : instruction;
    phrases.push({
      text: part, start: start + offset, end: start + offset + part.length,
      tentative: cautious || previous === 'or' || connector === 'or' ||
        cautiousPattern.test(task.replace(/\bideally\s+(?=by\b|in\b|before\b|within\b|for\b)/gi, '')),
    });
  }
  return phrases;
}
