import { extractQuantityTokens, QUANTITY_TOKEN_PATTERN_STR } from './quantity';

export interface Estimate {
  start: number;
  /** For a trailing qualifier, the source span starts before the highlighted word. */
  triggerStart?: number;
  triggerEnd: number;
  target: number;
  end: number;
  type: 'quantity' | 'amount' | 'timing';
}

// Offsets are relative to the original clause, never a normalised copy.
// Keep the match short so an adjacent fixed deliverable stays independent.
const modifier = /\b(?:approximately|approx\.?(?!\w)|roughly|around|about|circa|preferably|ideally|tentatively|somewhere around)\b\.?|[~≈]|\b(?:quickly|asap|soon|urgently|as soon as possible)\b/giu;
const urgency = /^(?:quickly|asap|soon|urgently|as soon as possible)$/iu;
const amount = /^(?:[$₹€£¥]|(?:rs\.?|inr|usd|eur|gbp|cad|aud)\s*)\s*\d[\d,.]*(?:\s*(?:k|m|lakhs?|crores?))?\b/iu;
const timing = /^(?:(?:by|on|before|in|within|for)\s+)?(?:(?:this|next|early|late)\s+)?(?:today|tomorrow|weekend|week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|\d+\s*(?:hours?|days?|weeks?|months?|am|pm)|\d{1,4}[-/:]\d{1,2}(?:[-/]\d{1,4})?)\b/iu;
// Case-sensitive month guard: avoids matching lowercase modal verb "may" ("ideally may help").
const mayTiming = /^(?:(?:by|on|before|in|within|for)\s+(?:(?:early|late)\s+)?May(?:\s+\d{1,2}(?:st|nd|rd|th)?)?|(?:this|next|early|late)\s+May(?:\s+\d{1,2}(?:st|nd|rd|th)?)?|May\s+\d{1,2}(?:st|nd|rd|th)?)(?![\p{L}\p{N}])/u;
const count = new RegExp('^(?:\\d[\\d,.]*(?:\\s*(?:k|m|lakhs?|crores?))?\\b|' + QUANTITY_TOKEN_PATTERN_STR + ')(?![\\p{L}\\p{N}])', 'iu');

// A trailing preference belongs to the nearest matching value, not all of
// "4 screens by 9 June, ideally". A following "ideally by Friday" is a prefix.
const postfix = /\b(?:or\s+so|give\s+or\s+take|approximately|approx|roughly|tentative(?:ly)?|preferably|ideally|if possible|subject to confirmation)\b/giu;
const dateEnd = /\b(?:(?:\d{1,2}(?:st|nd|rd|th)?\s+)?(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?:,?\s+\d{4})?|(?:mon|tues|wednes|thurs|fri|satur|sun)day|today|tomorrow|\d{1,4}[-/:]\d{1,2}(?:[-/]\d{1,4})?(?:\s*[ap]m)?|\d+\s*[ap]m)$/iu;
const dateEndMay = /(?:\b\d{1,2}(?:st|nd|rd|th)?\s+)?May(?:\s+\d{1,2}(?:st|nd|rd|th)?)?(?:,?\s+\d{4})?$/u;
const moneyEnd = /(?:(?:[$₹€£¥]|\b(?:rs\.?|inr|usd|eur|gbp|cad|aud))\s*\d[\d,.]*(?:\s*(?:k|m|lakhs?|crores?))?|\d[\d,.]*\s*(?:[$₹€£¥]|(?:k|m|lakhs?|crores?)\b))$/iu;

function trailingEstimates(text: string): Estimate[] {
  const result: Estimate[] = [];
  for (const m of text.matchAll(postfix)) {
    const triggerStart = m.index!;
    const triggerEnd = triggerStart + m[0].length;
    if (!/^(?:or\s+so|give\s+or\s+take)$/i.test(m[0]) &&
        !/^\s*(?:$|[),.;!?]|\b(?:and|but|then|before|for|in)\b)/iu.test(text.slice(triggerEnd))) continue;
    const offset = Math.max(0, triggerStart - 100);
    const left = text.slice(offset, triggerStart).replace(/[\s,(\-–—]+$/u, '');
    const date = dateEnd.exec(left) ?? dateEndMay.exec(left);
    const price = moneyEnd.exec(left);
    let type: Estimate['type'] = date ? 'timing' : 'amount';
    let localStart = date?.index ?? price?.index;
    if (localStart === undefined) {
      const qty = extractQuantityTokens(left).at(-1);
      if (!qty) continue;
      const suffix = left.slice(qty.end);
      if (!/^(?:[\s-]+[\p{L}-]+){0,3}$/u.test(suffix) ||
          /\b(?:and|or|but|by|for|with|on|in|to|if|without)\b/i.test(suffix)) continue;
      localStart = qty.start;
      type = /\b(?:hours?|days?|weeks?|months?)$/iu.test(suffix) ? 'timing' :
        /\b(?:dollars?|rupees?|usd|inr|eur|gbp|cad|aud|lakhs?|crores?)$/iu.test(suffix) ||
        /\b(?:budget|cost|price|fee|spend|rate)\s*(?:is|of|:)?\s*$/iu.test(left.slice(0,localStart)) ? 'amount' : 'quantity';
    }
    const start = offset + localStart;
    const end = triggerEnd + (text[triggerEnd] === ')' && text.slice(start,triggerStart).includes('(') ? 1 : 0);
    result.push({start, target:start, triggerStart, triggerEnd, end, type});
  }
  return result;
}

export function estimates(text: string): Estimate[] {
  const found: Estimate[] = [];
  for (const match of text.matchAll(modifier)) {
    const start = match.index!;
    const triggerEnd = start + match[0].length;
    const prefix = text.slice(0, start);
    if (/^about\.?$/i.test(match[0]) &&
        /\b(?:article|post|story|presentation|video|book|guide|blog|write|talk|learn|information|report|documentary|page|content|infographic|details|film|essay|podcast)s?\s*$/i.test(prefix)) continue;
    if (urgency.test(match[0])) {
      found.push({start, triggerEnd, target:start, end:triggerEnd, type:'timing'});
      continue;
    }
    const rest = text.slice(triggerEnd).trimStart();
    const target = text.length - rest.length;
    const range = /^\d+\s*[-–]\s*\d+(?=\s+[\p{L}])/u.exec(rest);
    const date = range ? null : timing.exec(rest) ?? mayTiming.exec(rest);
    const money = amount.exec(rest);
    const token = date ?? money ?? range ?? count.exec(rest);
    if (!token) continue;
    const after = target + token[0].length;
    const duration = !money && !date && /^\s+(?:hours?|days?|weeks?|months?)\b/i.exec(text.slice(after));
    const end = after + (duration ? duration[0].length : 0);
    const budget = money || /\b(?:budget|cost|price|fee|spend|pay|rate)(?:\s+(?:is|of|at|would be))?\s*[:=-]?\s*$/i.test(prefix)
      || /\b(?:lakhs?|crores?)\b/i.test(token[0])
      || /^\s*(?:usd|eur|inr|gbp|cad|aud|dollars?|rupees?|lakhs?|crores?)\b/i.test(text.slice(end));
    found.push({start, triggerEnd, target, end, type:date || duration ? 'timing' : budget ? 'amount' : 'quantity'});
  }
  const trailing = trailingEstimates(text);
  if (!trailing.length) return found;
  return [...found, ...trailing].sort((a,b) => (a.triggerStart ?? a.start) - (b.triggerStart ?? b.start));
}

export function estimateForRange(text: string, start: number, end: number) {
  const hits = estimates(text).filter(e => start < e.end && e.target < end);
  const first = hits[0];
  if (!first || hits.length === 1) return first;
  return {...first, start:Math.min(...hits.map(e=>e.start)), end:Math.max(...hits.map(e=>e.end))};
}

export function estimateQuestion(e: Estimate, quote: string): string {
  const topic = quote.length <= 90 && !/[@<>\r\n]/.test(quote) ? ' for “' + quote + '”' : '';
  if (e.type === 'amount') return topic ? 'Is “' + quote + '” a firm limit or an estimate?'
    : 'Is the stated budget a firm limit or an estimate?';
  if (e.type === 'timing') return 'What date should I plan for, and is it a firm deadline or a target?';
  return 'What exact quantity should I use' + topic + ' when estimating the work?';
}
