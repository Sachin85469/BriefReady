import { estimates } from '../../analysis/uncertainty';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';

export function EvidenceQuote({text}: {text: string}) {
  const {language} = useLanguage();
  const matches = estimates(text);
  if (!matches.length) return <>“{text}”</>;
  let cursor = 0;
  return <>“{matches.map(({start, triggerStart = start, triggerEnd}) => {
    const before = text.slice(cursor, triggerStart);
    cursor = triggerEnd;
    return <span key={triggerStart}>{before}<mark className="estimate-trigger">{text.slice(triggerStart, triggerEnd)}</mark></span>;
  })}{text.slice(cursor)}” <small className="decision-note">{WORKSPACE_EXTRA[language].needsClarification}</small></>;
}
