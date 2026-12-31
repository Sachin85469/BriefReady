import type { Question } from '../../contracts';
import {
  QuestionPanel,
  type QuestionPanelEvent,
} from '../../questions/QuestionPanel';
import type { QuestionState } from '../../questions/questionSelection';
import type { QuestionDecisionInput } from '../../questions/rankQuestions';
import { useLanguage } from '../i18n';
import { WORKSPACE_EXTRA } from '../i18n/workspaceExtra';

interface QuestionPanelSlotProps {
  readonly questions: readonly Question[];
  readonly questionState: QuestionState | null;
  readonly questionDecisions: readonly QuestionDecisionInput[];
  readonly draftRevision: number;
  readonly isModuleConnected: boolean;
  readonly onPanelEvent: (event: QuestionPanelEvent) => void;
  readonly onToggleLegacyQuestion: (questionId: string) => void;
}

/**
 * Mounts Kalpak's real controlled QuestionPanel when connected via UI6.
 * Applies our scoped `.brq-theme-bridge` styles without modifying Kalpak's module.
 */
export function QuestionPanelSlot({
  questions,
  questionState,
  questionDecisions,
  draftRevision,
  isModuleConnected,
  onPanelEvent,
  onToggleLegacyQuestion,
}: QuestionPanelSlotProps) {
  const { language } = useLanguage();
  const tx = WORKSPACE_EXTRA[language];

  if (isModuleConnected && questionState) {
    return (
      <div className="ws-surface brq-theme-bridge">
        <QuestionPanel
          language={language}
          decisions={questionDecisions}
          draftRevision={draftRevision}
          state={questionState}
          onEvent={onPanelEvent}
        />
      </div>
    );
  }

  return (
    <section className="ws-surface workspace-stack" aria-labelledby="q-slot-heading">
      <div className="ws-panel-head" style={{ marginBlockEnd: 0 }}>
        <h2 id="q-slot-heading" className="ws-panel-title">
          {tx.questionSlotTitle}
        </h2>
      </div>
      {questions.length === 0 ? (
        <p className="decision-note">{tx.questionSlotNote}</p>
      ) : (
        <ul className="decision-cards">
          {questions.map((q) => (
            <li key={q.questionId} className="decision-card">
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={q.selected}
                  onChange={() => onToggleLegacyQuestion(q.questionId)}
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
