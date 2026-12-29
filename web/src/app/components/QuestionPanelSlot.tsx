import type { Question } from '../../contracts';
import type { QuestionPanelActions } from '../integration/adapters';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';

interface QuestionPanelSlotProps {
  readonly questions: readonly Question[];
  readonly actions: QuestionPanelActions;
  readonly isModuleConnected: boolean;
}

/**
 * Controlled integration slot for Kalpak's Q4 question panel.
 * Stores zero ranking or generation logic.
 */
export function QuestionPanelSlot({
  questions,
  actions,
  isModuleConnected,
}: QuestionPanelSlotProps) {
  const { language } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];

  return (
    <section className="ws-surface workspace-stack" aria-labelledby="q-slot-heading">
      <div className="ws-panel-head" style={{ marginBlockEnd: 0 }}>
        <h2 id="q-slot-heading" className="ws-panel-title">
          {tx.questionSlotTitle}
        </h2>
      </div>
      {!isModuleConnected && questions.length === 0 ? (
        <p className="decision-note">{tx.questionSlotNote}</p>
      ) : (
        <ul className="decision-cards">
          {questions.map((q) => (
            <li key={q.questionId} className="decision-card">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={q.selected}
                  onChange={() => actions.onToggleSelect(q.questionId)}
                />
                <span>{q.wording}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
