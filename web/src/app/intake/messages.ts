export type ChatLine = {sender: string; text: string};

// Android and iOS WhatsApp text exports, including directional control marks,
// 12/24-hour times, dot separators and multiline messages. Unrecognised
// formats stay editable as plain text. Never guess who represents the client.
const header = /^[\u200e\u200f\ufeff\s]*\[?\d{1,4}[./-]\d{1,2}[./-]\d{1,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s*[ap]\.?m\.?)?[\u200e\u200f]*\]?\s*(?:[-–—]\s+)?(.+)$/i;
export function parseChat(raw: string): ChatLine[] {
  if (raw.length>500000) throw new RangeError();
  const lines: ChatLine[]=[];
  let current: ChatLine | undefined;
  for (const line of raw.split(/\r?\n/)) {
    const body=header.exec(line)?.[1];
    if (body===undefined) {
      if (current) current.text+='\n'+line;
      continue;
    }
    const parts=/^([^:\n]{1,100}):\s?(.*)$/.exec(body);
    current=parts ? {sender:parts[1]!.trim(),text:parts[2]!} : undefined;
    if (current) lines.push(current);
    if (lines.length>500) throw new RangeError();
  }
  return lines.filter(item=>item.sender && item.text.trim());
}

export const selectedText=(rows:ChatLine[],selected:Set<number>)=>
  rows.filter((_,index)=>selected.has(index)).map(row=>row.text).join('\n');

export function transcriptText(raw:string) {
  return raw.replace(/^\uFEFF/,'').replace(/^WEBVTT[^\n]*(?:\n|$)/,'')
    .replace(/^(?:\d+\r?\n)?(?:\d\d:)?\d\d:\d\d[.,]\d{3}\s*-->\s*(?:\d\d:)?\d\d:\d\d[.,]\d{3}[^\n]*(?:\n|$)/gm,'')
    .replace(/(?:\r?\n){2,}/g,'\n').trim();
}
