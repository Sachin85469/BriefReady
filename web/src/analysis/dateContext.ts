export const EXPLICIT_DATE_PATTERNS: readonly RegExp[] = [
  /\b\d{4}-\d{2}-\d{2}\b/i,
  /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)(?:\s*,?\s*\d{4})?\b/i,
  /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s*,?\s*\d{4})?\b/i,
  /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/,
];

export const RELATIVE_DATE_PATTERN =
  /\b(?:(?:on or before|on or after|no later than|no earlier than|not before|not after|by|on|before|after|this|next|due)\s+(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)|next\s+week|next\s+month|end\s+of\s+(?:the\s+)?(?:month|week)|this\s+weekend|this\s+week|tomorrow|later\s+this\s+month|next\s+quarter|in\s+a\s+few\s+(?:days|weeks))\b/i;

// A deadline can be an upper or lower bound. Preserve that distinction in
// both the draft and any later comparison with a client reply.
export function deadlineStart(text: string, index: number) {
  return /\b(?:no (?:earlier|later) than|not (?:before|after|later than)|at (?:the )?latest by|on or (?:before|after)|before|after|by the end of|by)\s+$/i
    .exec(text.slice(0,index))?.index ?? index;
}

// Keep dates for quoting, drafts and client inputs out of the delivery slot.
// Anchor the cue to its own date, so a later launch in the same sentence survives.
const milestones = [
  ['Quote deadline', /\b(?:quote|quotation|estimate|proposal)(?:\s+(?:deadline|due|ready))?$/i],
  ['Draft deadline', /\b(?:first|initial|rough|preliminary)\s+(?:draft|mockup|proof|prototype|preview)s?(?:\s+(?:due|ready))?$/i],
  ['Client materials due', /\b(?:we|i|our team|the client|client)(?:['’]ll| will| can| shall)?\s+(?:send|share|supply|provide|deliver|upload)\s+(?:[\w-]+\s+){0,6}(?:photos?|photographs?|images?|assets?|materials?|content|text|copy|files?|footage|logos?)$/i],
] as const;

export function milestoneAt(text:string,index:number) {
  const start=deadlineStart(text,index);
  const prefix=text.slice(0,start).trimEnd()
    .replace(/\s+(?:on|by|before|after|ideally|preferably)$/i,'')
    .replace(/\s+(?:is|are|will be|should be|must be)\s+(?:due|ready|required)$/i,'');
  for(const [subject,pattern] of milestones){
    const cue=pattern.exec(prefix);
    if(cue) return {subject,start:cue.index};
  }
  return null;
}

// The model may return only a date, or a longer quotation that contains it.
// Check the original clause in either case, without exposing the extra text.
export function overlapsMilestone(text:string,start:number,end:number) {
  for (const pattern of [...EXPLICIT_DATE_PATTERNS, RELATIVE_DATE_PATTERN]) {
    for (const match of text.matchAll(new RegExp(pattern.source, pattern.flags+'g'))) {
      if (match.index < end && match.index + match[0].length > start &&
          milestoneAt(text,match.index)) return true;
    }
  }
  return false;
}

// Separate only recognised trailing dates. A quantity such as "by 12 artists"
// is still part of the original request and must not be silently stripped.
export function withoutTrailingDeadline(part:string) {
  for(const pattern of [...EXPLICIT_DATE_PATTERNS,RELATIVE_DATE_PATTERN]){
    const m=pattern.exec(part);
    if(!m || m.index+m[0].length!==part.length)continue;
    const start=deadlineStart(part,m.index);
    if(start===m.index && !/^(?:by|on|due|before|after|no|not|next|this|tomorrow)\b/i.test(m[0]) &&
       !/\bon\s+$/i.test(part.slice(0,start)))continue;
    return part.slice(0,start).replace(/\b(?:on|ideally|preferably|tentatively)\s+$/i,'').trimEnd();
  }
  return part;
}
