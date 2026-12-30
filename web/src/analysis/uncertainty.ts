import { QUANTITY_TOKEN_PATTERN_STR } from './quantity';

export interface Estimate {
  start: number;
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
  return found;
}

export function estimateForRange(text: string, start: number, end: number) {
  return estimates(text).find(e => start < e.end && e.target < end);
}

export function estimateQuestion(e: Estimate, quote: string): string {
  const topic = quote.length <= 90 && !/[@<>\r\n]/.test(quote) ? ' for “' + quote + '”' : '';
  if (e.type === 'amount') return topic ? 'Is “' + quote + '” a firm limit or an estimate?'
    : 'Is the stated budget a firm limit or an estimate?';
  if (e.type === 'timing') return 'What date should I plan for, and is it a firm deadline or a target?';
  return 'What exact quantity should I use' + topic + ' when estimating the work?';
}
