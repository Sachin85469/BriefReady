import { estimates } from '../../analysis/uncertainty';

export function EvidenceQuote({text}: {text: string}) {
  const matches = estimates(text);
  if (!matches.length) return <>“{text}”</>;
  let cursor = 0;
  return <>“{matches.map(({start, triggerEnd}) => {
    const before = text.slice(cursor, start);
    cursor = triggerEnd;
    return <span key={start}>{before}<mark className="estimate-trigger">{text.slice(start, triggerEnd)}</mark></span>;
  })}{text.slice(cursor)}” <small className="decision-note">Needs clarification</small></>;
}
