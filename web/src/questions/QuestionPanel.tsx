import { useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { getQuestionChoices } from "./questionSelection.ts"
import { isBankField } from "./questionBank.ts"
import type { QuestionOption, QuestionSelectionEvent, QuestionState } from "./questionSelection.ts"
import type { DecisionRef, FindingRef, QuestionDecisionInput, QuestionField, RankedQuestion } from "./rankQuestions.ts"
import "./QuestionPanel.css"

export type QuestionPanelEvent = QuestionSelectionEvent | {
  readonly type: "focusFinding"
  readonly draftRevision: number
  readonly questionId: string
  readonly findingId: string
  readonly findingRevision: number
}

export interface QuestionPanelProps {
  readonly decisions: readonly QuestionDecisionInput[]
  readonly draftRevision: number
  readonly state: QuestionState
  readonly onEvent: (event: QuestionPanelEvent) => void
}

const fieldLabels: Record<QuestionField, string> = {
  purpose: "Purpose and users", goal: "Site goal", users: "Users", launch: "Launch",
  launchScope: "Launch scope", featureScope: "Feature scope", accessTiming: "Access timing",
  orderScope: "Order scope", launchDate: "Launch date", images: "Images", imageSupply: "Image supply",
  imageCount: "Image count", licences: "Image licences", budgetAndRevisions: "Budget and revisions",
  budget: "Budget", revisions: "Revisions", hostingAndCopy: "Hosting and copy", hosting: "Hosting",
  copy: "Final copy", signOff: "Sign-off", approver: "Approver", acceptanceCriteria: "Acceptance criteria",
  style: "Style",
}

function titleFor(question: RankedQuestion) {
  const subject = question.subject === "website" ? "" : question.subject
  const release = question.release === "unknown" ? "" : question.release
  const fieldLabel = isBankField(question.field) ? fieldLabels[question.field] : question.field || "Other website detail"
  return [fieldLabel, subject, release].filter(Boolean).join(" · ")
}

function linkKey(decision: DecisionRef, finding: FindingRef) {
  return JSON.stringify([decision.decisionId, decision.decisionRevision, finding.findingId, finding.findingRevision])
}

// A focus event must point to the same version in both the ranked question and the current draft.
function currentQuestionDetails(questions: readonly RankedQuestion[], decisions: readonly QuestionDecisionInput[]) {
  const live = new Set<string>()
  const conflicts = new Set<string>()
  for (const decision of decisions) {
    if (decision.status === "open") {
      if (decision.conflict) conflicts.add(JSON.stringify([decision.decisionId, decision.decisionRevision]))
      for (const finding of decision.affectedFindings) live.add(linkKey(decision, finding))
    }
  }
  const result = new Map<string, { findings: FindingRef[]; hasConflict: boolean }>()
  for (const question of questions) {
    const unique = new Map<string, FindingRef>()
    for (const decision of question.affectedDecisions) {
      for (const finding of decision.affectedFindings) {
        if (live.has(linkKey(decision, finding))) {
          unique.set(JSON.stringify([finding.findingId, finding.findingRevision]), finding)
        }
      }
    }
    const hasConflict = question.affectedDecisions.some(d => conflicts.has(JSON.stringify([d.decisionId, d.decisionRevision])))
    result.set(question.questionId, { findings: [...unique.values()], hasConflict })
  }
  return result
}

type FocusFinding = (question: RankedQuestion, finding: FindingRef) => void

function FindingLinks({ question, findings, onFocus }: {
  question: RankedQuestion
  findings: readonly FindingRef[]
  onFocus: FocusFinding
}) {
  if (!findings.length) return <span className="brq-no-link">No linked finding</span>
  return <div className="brq-links">{findings.map(finding =>
    <button type="button" className="brq-link" key={JSON.stringify([finding.findingId, finding.findingRevision])}
      aria-label={`View finding ${finding.findingId}, revision ${finding.findingRevision}, for ${titleFor(question)}`}
      onClick={() => onFocus(question, finding)}>
      View {finding.findingId} <span className="brq-revision">· rev {finding.findingRevision}</span>
    </button>
  )}</div>
}

type MoveQuestion = (
  event: QuestionSelectionEvent, id: string, selected: boolean, trigger: HTMLButtonElement,
) => void

function QuestionRow({ question, selected, findings, hasConflict, editorId, draftRevision, onEvent, onMove, onFocus }: {
  question: QuestionOption
  selected: readonly QuestionOption[]
  findings: readonly FindingRef[]
  hasConflict: boolean
  editorId: string
  draftRevision: number
  onEvent: QuestionPanelProps["onEvent"]
  onMove: MoveQuestion
  onFocus: FocusFinding
}) {
  // Only the swap disclosure belongs to this row. Every question value comes from the owner.
  const [swapOpen, setSwapOpen] = useState(false)
  const title = titleFor(question)
  const id = question.questionId
  const missingWording = question.selected && !question.wording.trim()
  const edit = (wording: string) => onEvent({ type: "edit", questionId: id, wording, draftRevision })

  return <li className="brq-row">
    <article aria-labelledby={editorId + "-title"}>
      <div className="brq-row-heading">
        <h4 id={editorId + "-title"}>{title}</h4>
        {question.priorityGroup === "conflict" && <span className="brq-flag brq-conflict">
          <span aria-hidden="true">⚠ </span>{hasConflict ? "Conflict" : "Commitment at risk"}
        </span>}
        {question.priorityGroup === "replyFee" && <span className="brq-flag">Possible fee change</span>}
        {question.edited && !question.needsReview && <span className="brq-edited">Edited</span>}
      </div>
      <label className="brq-label" htmlFor={editorId}>Client wording<span className="brq-sr"> for {title}</span></label>
      <textarea id={editorId} rows={2} value={question.wording}
        aria-invalid={missingWording || undefined}
        aria-describedby={missingWording || question.needsReview ? editorId + "-review" : undefined}
        onChange={event => edit(event.currentTarget.value)} />
      {missingWording && <p className="brq-review" id={editorId + "-review"} role="status">
        Enter client wording or remove this question before copying.
      </p>}
      {!missingWording && question.needsReview && <div className="brq-review">
        <span id={editorId + "-review"}>Wording needs review. A linked decision or finding changed.</span>
        <button type="button" className="brq-link" aria-label={`Mark wording reviewed for ${title}`}
          onClick={event => {
            event.currentTarget.ownerDocument.getElementById(editorId)?.focus()
            edit(question.wording)
          }}>Mark wording reviewed</button>
      </div>}
      <p className="brq-reason"><strong>Why ask</strong> {question.reason}</p>
      <div className="brq-row-footer">
        <FindingLinks question={question} findings={findings} onFocus={onFocus} />
        <div className="brq-actions">
          {question.selected
            ? <button type="button" aria-label={`Remove ${title}`}
                onClick={e => onMove({ type: "remove", questionId: id, draftRevision }, id, false, e.currentTarget)}>Remove</button>
            : <>
                {selected.length < 3 && <button type="button" aria-label={`Select ${title}`}
                  onClick={e => onMove({ type: "select", questionId: id, draftRevision }, id, true, e.currentTarget)}>Select</button>}
                {selected.length > 0 && <button type="button" aria-label={`Swap in ${title}`}
                  aria-expanded={swapOpen} aria-controls={editorId + "-swap"}
                  onClick={() => setSwapOpen(open => !open)}>Swap in</button>}
              </>}
        </div>
      </div>
      {!question.selected && selected.length > 0 && <div id={editorId + "-swap"} hidden={!swapOpen} className="brq-swap">
        <span>Replace a selected question</span>
        <div className="brq-actions">{selected.map(out =>
          <button type="button" key={out.questionId} aria-label={`Replace ${titleFor(out)} with ${title}`}
            onClick={e => onMove({ type: "swap", outId: out.questionId, inId: id, draftRevision }, id, true, e.currentTarget)}>
            {titleFor(out)}
          </button>
        )}</div>
      </div>}
    </article>
  </li>
}

export function QuestionPanel({ decisions, draftRevision, state, onEvent }: QuestionPanelProps) {
  const prefix = useId()
  const panel = useRef<HTMLElement>(null)
  const pendingFocus = useRef<{ id: string; selected: boolean; trigger: HTMLButtonElement } | null>(null)
  const details = useMemo(() => currentQuestionDetails(state.rankedQuestions, decisions), [state.rankedQuestions, decisions])
  const { selected, remaining } = getQuestionChoices(state)
  const editorId = (id: string) => prefix + "-wording-" + encodeURIComponent(id)

  useLayoutEffect(() => {
    const pending = pendingFocus.current
    if (!pending) return
    pendingFocus.current = null
    if (state.draftRevision !== draftRevision || state.selectedIds.includes(pending.id) !== pending.selected) return
    const doc = panel.current?.ownerDocument
    if (doc && (doc.activeElement === pending.trigger || doc.activeElement === doc.body)) {
      doc.getElementById(prefix + "-wording-" + encodeURIComponent(pending.id))?.focus()
    }
  }, [state, draftRevision, prefix])

  const move: MoveQuestion = (event, id, willBeSelected, trigger) => {
    pendingFocus.current = { id, selected: willBeSelected, trigger }
    onEvent(event)
  }
  const focusFinding: FocusFinding = (question, finding) => onEvent({
    type: "focusFinding", draftRevision, questionId: question.questionId,
    findingId: finding.findingId, findingRevision: finding.findingRevision,
  })
  const row = (question: QuestionOption) => <QuestionRow key={question.questionId}
    question={question} selected={selected} {...details.get(question.questionId)!}
    editorId={editorId(question.questionId)} draftRevision={draftRevision} onEvent={onEvent} onMove={move} onFocus={focusFinding} />

  if (draftRevision !== state.draftRevision) {
    return <section ref={panel} className="brq-panel" aria-label="Client questions">
      <h2>Client questions</h2><p role="status">Updating questions for this draft…</p>
    </section>
  }
  const risks = state.rankedQuestions.filter(q => q.quoteImpact.length > 0)
  const unselectedConflicts = remaining.filter(q => details.get(q.questionId)!.hasConflict)
  const reviewCount = [...selected, ...remaining].filter(q => q.needsReview).length

  return <section ref={panel} className="brq-panel" aria-labelledby={prefix + "-title"}>
    <header className="brq-header">
      <div><h2 id={prefix + "-title"}>Client questions</h2>
        <p role="status" className="brq-status">
          {selected.length} of 3 selected <span>· {state.mode === "manual" ? "Manual selection" : "Default selection"}</span>
          {reviewCount > 0 && <span> · {reviewCount} {reviewCount === 1 ? "question needs" : "questions need"} wording review</span>}
        </p>
      </div>
      {state.rankedQuestions.length > 0 && <button type="button" className="brq-reset"
        onClick={() => onEvent({ type: "reset", draftRevision })}>Reset selection and wording</button>}
    </header>
    <div className="brq-layout">
      <div className="brq-main">
        {state.rankedQuestions.length === 0 ? <p className="brq-empty">No open questions.</p> : <>
          <section aria-labelledby={prefix + "-selected"}>
            <h3 id={prefix + "-selected"}>Selected questions</h3>
            {unselectedConflicts.length > 0 && <div className="brq-review brq-conflict">
              <p role="alert">{unselectedConflicts.length === 1
                ? "One open conflict is outside your selection."
                : `${unselectedConflicts.length} open conflicts are outside your selection.`}</p>
              {unselectedConflicts.map(q => <button key={q.questionId} type="button" className="brq-link"
                aria-controls={editorId(q.questionId)}
                onClick={e => e.currentTarget.ownerDocument.getElementById(editorId(q.questionId))?.focus()}>
                Go to {titleFor(q)}
              </button>)}
            </div>}
            {selected.length ? <ol className="brq-rows">{selected.map(row)}</ol> : <p className="brq-empty">No questions selected.</p>}
          </section>
          <section aria-labelledby={prefix + "-remaining"}>
            <h3 id={prefix + "-remaining"}>Other open questions</h3>
            {remaining.length ? <ul className="brq-rows">{remaining.map(row)}</ul> : <p className="brq-empty">All open questions are selected.</p>}
          </section>
        </>}
      </div>
      <aside className="brq-quote" aria-labelledby={prefix + "-quote"}>
        <h3 id={prefix + "-quote"}>Before you quote</h3>
        {risks.length ? <ul>{risks.map(q => <li key={q.questionId}>
          <strong>{titleFor(q)}</strong>
          <p>Could change {q.quoteImpact.join(" and ")}</p>
          <FindingLinks question={q} findings={details.get(q.questionId)!.findings} onFocus={focusFinding} />
        </li>)}</ul> : <p>No open items affecting price or timing.</p>}
      </aside>
    </div>
  </section>
}
