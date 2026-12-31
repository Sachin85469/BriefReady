import { TRANSLATIONS } from '../app/i18n/translations'
import { createContext, useContext, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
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
  readonly language?: "en" | "hi" | "mr"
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

type PanelLanguage = NonNullable<QuestionPanelProps["language"]>
const Language = createContext<PanelLanguage>("en")
const labels: Record<string, [string, string]> = {
  "Move earlier": ["पहले रखें", "आधी ठेवा"],
  "Move later": ["बाद में रखें", "नंतर ठेवा"],
  "The intended users and their goals guide what the site needs to do.":["उपयोगकर्ता और उनके लक्ष्य तय करते हैं कि साइट क्या करेगी।","वापरकर्ते आणि त्यांची उद्दिष्टे साइटचे काम ठरवतात."],
  "The release plan depends on settling its scope and timing.":["योजना के लिए काम और समय तय करना ज़रूरी है।","नियोजनासाठी काम आणि वेळ ठरवणे आवश्यक आहे."],
  "Image quantities, responsibilities and licences affect the estimate.":["तस्वीरों की संख्या, ज़िम्मेदारी और लाइसेंस से लागत बदलती है।","चित्रांची संख्या, जबाबदारी आणि परवाने यांचा खर्चावर परिणाम होतो."],
  "The budget and the number of revisions guide the quote.":["बजट और संशोधनों की संख्या से कीमत तय होती है।","बजेट आणि बदलांच्या फेऱ्या दर ठरवतात."],
  "Responsibility for hosting and text affects the work to include.":["होस्टिंग और सामग्री की ज़िम्मेदारी से काम बदलता है।","होस्टिंग व मजकुराची जबाबदारी कामाचे स्वरूप ठरवते."],
  "The approval process determines when the work is complete.":["मंज़ूरी से तय होता है कि काम कब पूरा है।","काम कधी पूर्ण होते हे मंजुरीच्या पद्धतीवर ठरते."],
  "A design reference gives the reviewer and designer a common target.":["डिज़ाइन का उदाहरण अपेक्षाएँ साफ़ करता है।","रचनेचे उदाहरण अपेक्षा स्पष्ट करते."],
  "This open decision needs clarification before its scope is clear.":["काम तय करने के लिए यह जवाब चाहिए।","काम ठरवण्यासाठी हे उत्तर आवश्यक आहे."],
  "The linked terms conflict and need clarification.":["जुड़ी हुई शर्तें आपस में मेल नहीं खातीं।","संबंधित अटी एकमेकांशी जुळत नाहीत."],
  "An existing commitment depends on this decision.":["मौजूदा वादा इस निर्णय पर निर्भर है।","सध्याचे वचन या निर्णयावर अवलंबून आहे."],
  "The reply introduces a choice that could change the fee.":["इस जवाब से शुल्क बदल सकता है।","या उत्तराने शुल्क बदलू शकते."],
  "No linked finding": ["कोई बिंदु जुड़ा नहीं", "मुद्दा जोडलेला नाही"],
  "View finding": ["बिंदु देखें", "मुद्दा पाहा"],
  "Conflict": ["विरोधाभास", "विसंगती"],
  "Commitment at risk": ["वादा बदल सकता है", "ठरलेले काम बदलू शकते"],
  "Possible fee change": ["शुल्क बदल सकता है", "शुल्क बदलू शकते"],
  "Edited": ["संपादित", "संपादित"],
  "Client wording": ["क्लाइंट से पूछें", "क्लायंटला विचारा"],
  "Enter client wording or remove this question before copying.": ["कॉपी करने से पहले प्रश्न लिखें या हटा दें।", "कॉपी करण्यापूर्वी प्रश्न लिहा किंवा काढा."],
  "Wording needs review. A linked decision or finding changed.": ["जुड़ा बिंदु या निर्णय बदला है। प्रश्न जाँचें।", "जोडलेला मुद्दा किंवा निर्णय बदलला. प्रश्न तपासा."],
  "Mark wording reviewed": ["जाँच पूरी हुई", "तपासणी झाली"],
  "Why ask": ["क्यों पूछें", "का विचारावे"],
  "Remove": ["हटाएँ", "काढा"],
  "Select": ["चुनें", "निवडा"],
  "Swap in": ["बदलें", "बदला"],
  "Replace a selected question": ["चुना हुआ प्रश्न बदलें", "निवडलेला प्रश्न बदला"],
  "Client questions": ["क्लाइंट के लिए प्रश्न", "क्लायंटसाठी प्रश्न"],
  "Updating questions for this draft…": ["प्रश्न अपडेट हो रहे हैं…", "प्रश्न अद्ययावत होत आहेत…"],
  "of 3 selected": ["/ 3 चुने गए", "/ 3 निवडले"],
  "Manual selection": ["आपका चयन", "तुमची निवड"],
  "Default selection": ["शुरुआती चयन", "मूळ निवड"],
  "Reset selection and wording": ["मूल चयन और प्रश्न वापस लाएँ", "मूळ निवड व प्रश्न परत आणा"],
  "No open questions.": ["कोई प्रश्न बाकी नहीं।", "कोणतेही प्रश्न बाकी नाहीत."],
  "Selected questions": ["चुने गए प्रश्न", "निवडलेले प्रश्न"],
  "Go to": ["देखें", "पाहा"],
  "No questions selected.": ["कोई प्रश्न नहीं चुना।", "एकही प्रश्न निवडला नाही."],
  "Other open questions": ["अन्य अनसुलझे प्रश्न", "इतर अनुत्तरित प्रश्न"],
  "All open questions are selected.": ["सभी प्रश्न चुने गए हैं।", "सर्व प्रश्न निवडले आहेत."],
  "Before you quote": ["कीमत बताने से पहले", "किंमत सांगण्यापूर्वी"],
  "Could change": ["बदलाव संभव", "बदल शक्य"],
  "No open items affecting price or timing.": ["कीमत या समय पर असर डालने वाला कोई प्रश्न बाकी नहीं।", "किंमत किंवा वेळ बदलणारे प्रश्न बाकी नाहीत."],
  "price": ["कीमत", "किंमत"],
  "timing": ["समय", "वेळ"],
  "and": ["और", "आणि"],
  "Purpose and users": ["उद्देश्य और उपयोगकर्ता", "उद्देश व वापरकर्ते"],
  "Site goal": ["साइट का उद्देश्य", "साइटचा उद्देश"],
  "Users": ["उपयोगकर्ता", "वापरकर्ते"],
  "Launch": ["लॉन्च", "प्रकाशन"],
  "Launch scope": ["लॉन्च का दायरा", "प्रकाशनाची व्याप्ती"],
  "Feature scope": ["सुविधा का दायरा", "सुविधेची व्याप्ती"],
  "Access timing": ["प्रवेश का समय", "प्रवेशाची वेळ"],
  "Order scope": ["ऑर्डर का दायरा", "ऑर्डरची व्याप्ती"],
  "Launch date": ["लॉन्च की तारीख", "प्रकाशनाची तारीख"],
  "Images": ["तस्वीरें", "चित्रे"],
  "Image supply": ["तस्वीरें कौन देगा", "चित्रे कोण देणार"],
  "Image count": ["तस्वीरों की संख्या", "चित्रांची संख्या"],
  "Image licences": ["तस्वीरों की अनुमति", "चित्रांचे परवाने"],
  "Budget and revisions": ["बजट और संशोधन", "बजेट व दुरुस्त्या"],
  "Budget": ["बजट", "बजेट"],
  "Revisions": ["संशोधन", "दुरुस्त्या"],
  "Hosting and copy": ["होस्टिंग और सामग्री", "होस्टिंग व मजकूर"],
  "Hosting": ["होस्टिंग", "होस्टिंग"],
  "Final copy": ["अंतिम सामग्री", "अंतिम मजकूर"],
  "Sign-off": ["अंतिम मंज़ूरी", "अंतिम मंजुरी"],
  "Approver": ["मंज़ूरी देने वाला", "मंजुरी देणारे"],
  "Acceptance criteria": ["स्वीकृति के मानदंड", "स्वीकृतीचे निकष"],
  "Style": ["शैली", "शैली"],
  "launch": ["लॉन्च", "प्रकाशन"],
  "later": ["बाद में", "नंतर"],
  "for": ["के लिए", "साठी"],
  "Replace": ["बदलें", "बदला"],
  "with": ["से", "ऐवजी"],
  "Review wording": ["प्रश्न जाँचें", "प्रश्न तपासा"],
  "Conflicts outside selection": ["चयन से बाहर विरोधाभास", "निवडीबाहेरील विसंगती"],
}
export function translator(language: PanelLanguage) {
  return (text: string) => language === "en" ? text : labels[text]?.[language === "hi" ? 0 : 1] ?? (Object.hasOwn(TRANSLATIONS[language].workspace.subjects,text) ? TRANSLATIONS[language].workspace.subjects[text]! : text)
}

function titleFor(question: RankedQuestion, t: (s: string) => string) {
  const subject = question.subject === "website" ? "" : question.subject
  const release = question.release === "unknown" ? "" : question.release
  const fieldLabel = isBankField(question.field) ? fieldLabels[question.field] : question.field || "Other website detail"
  return [t(fieldLabel), t(subject), t(release)].filter(Boolean).join(" · ")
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
  const t = translator(useContext(Language))
  if (!findings.length) return <span className="brq-no-link">{t("No linked finding")}</span>
  return <div className="brq-links">{findings.map((finding, i) =>
    <button type="button" className="brq-link" key={JSON.stringify([finding.findingId, finding.findingRevision])}
      data-finding-id={finding.findingId}
      aria-label={`${t("View finding")} ${i+1}, ${t("for")} ${titleFor(question, t)}`}
      onClick={() => onFocus(question, finding)}>
      {t("View finding")}{findings.length > 1 && ` ${i+1}`}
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
  const t = translator(useContext(Language))
  const title = titleFor(question, t)
  const id = question.questionId
  const position = selected.findIndex(q => q.questionId === id)
  const missingWording = question.selected && !question.wording.trim()
  const edit = (wording: string) => onEvent({ type: "edit", questionId: id, wording, draftRevision })

  return <li className="brq-row">
    <article aria-labelledby={editorId + "-title"}>
      <div className="brq-row-heading">
        <h4 id={editorId + "-title"}>{title}</h4>
        {question.priorityGroup === "conflict" && <span className="brq-flag brq-conflict">
          <span aria-hidden="true">⚠ </span>{hasConflict ? t("Conflict") : t("Commitment at risk")}
        </span>}
        {question.priorityGroup === "replyFee" && <span className="brq-flag">{t("Possible fee change")}</span>}
        {question.edited && !question.needsReview && <span className="brq-edited">{t("Edited")}</span>}
      </div>
      <label className="brq-label" htmlFor={editorId}>{t("Client wording")}<span className="brq-sr"> {t("for")} {title}</span></label>
      <textarea id={editorId} rows={2} value={question.wording}
        aria-invalid={missingWording || undefined}
        aria-describedby={missingWording || question.needsReview ? editorId + "-review" : undefined}
        onChange={event => edit(event.currentTarget.value)} />
      {missingWording && <p className="brq-review" id={editorId + "-review"} role="status">
        {t("Enter client wording or remove this question before copying.")}
      </p>}
      {!missingWording && question.needsReview && <div className="brq-review">
        <span id={editorId + "-review"}>{t("Wording needs review. A linked decision or finding changed.")}</span>
        <button type="button" className="brq-link" aria-label={`${t("Mark wording reviewed")} ${t("for")} ${title}`}
          onClick={event => {
            event.currentTarget.ownerDocument.getElementById(editorId)?.focus()
            edit(question.wording)
          }}>{t("Mark wording reviewed")}</button>
      </div>}
      <p className="brq-reason"><strong>{t("Why ask")}</strong> {t(question.reason)}</p>
      <div className="brq-row-footer">
        <FindingLinks question={question} findings={findings} onFocus={onFocus} />
        <div className="brq-actions">
          {position >= 0 && selected.length > 1 && ([-1,1] as const).map(direction => {
            const label = t(direction < 0 ? "Move earlier" : "Move later")
            return <button type="button" key={direction} aria-label={label + " · " + title}
              disabled={position + direction < 0 || position + direction >= selected.length}
              onClick={()=>onEvent({type:"move",direction,questionId:id,draftRevision})}>
              <span aria-hidden="true">{direction < 0 ? "↑ " : "↓ "}</span>{label}
            </button>
          })}
          {question.selected
            ? <button type="button" aria-label={`${t("Remove")} ${title}`}
                onClick={e => onMove({ type: "remove", questionId: id, draftRevision }, id, false, e.currentTarget)}>{t("Remove")}</button>
            : <>
                {selected.length < 3 && <button type="button" aria-label={`${t("Select")} ${title}`}
                  onClick={e => onMove({ type: "select", questionId: id, draftRevision }, id, true, e.currentTarget)}>{t("Select")}</button>}
                {selected.length > 0 && <button type="button" aria-label={`${t("Swap in")} ${title}`}
                  aria-expanded={swapOpen} aria-controls={editorId + "-swap"}
                  onClick={() => setSwapOpen(open => !open)}>{t("Swap in")}</button>}
              </>}
        </div>
      </div>
      {!question.selected && selected.length > 0 && <div id={editorId + "-swap"} hidden={!swapOpen} className="brq-swap">
        <span>{t("Replace a selected question")}</span>
        <div className="brq-actions">{selected.map(out =>
          <button type="button" key={out.questionId} aria-label={`${t("Replace")} ${titleFor(out, t)} ${t("with")} ${title}`}
            onClick={e => onMove({ type: "swap", outId: out.questionId, inId: id, draftRevision }, id, true, e.currentTarget)}>
            {titleFor(out, t)}
          </button>
        )}</div>
      </div>}
    </article>
  </li>
}

export function QuestionPanel({ language = "en", decisions, draftRevision, state, onEvent }: QuestionPanelProps) {
  const t = translator(language)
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
    return <section ref={panel} className="brq-panel" aria-label={t("Client questions")}>
      <h2>{t("Client questions")}</h2><p role="status">{t("Updating questions for this draft…")}</p>
    </section>
  }
  const risks = state.rankedQuestions.filter(q => q.quoteImpact.length > 0)
  const unselectedConflicts = remaining.filter(q => details.get(q.questionId)!.hasConflict)
  const reviewCount = [...selected, ...remaining].filter(q => q.needsReview).length

  return <Language.Provider value={language}><section ref={panel} className="brq-panel" aria-labelledby={prefix + "-title"}>
    <header className="brq-header">
      <div><h2 id={prefix + "-title"}>{t("Client questions")}</h2>
        <p role="status" className="brq-status">
          {selected.length} {t("of 3 selected")} <span>· {state.mode === "manual" ? t("Manual selection") : t("Default selection")}</span>
          {reviewCount > 0 && <span> · {reviewCount} {language === "en" ? (reviewCount === 1 ? "question needs" : "questions need") + " wording review" : t("Review wording")}</span>}
        </p>
      </div>
      {state.rankedQuestions.length > 0 && <button type="button" className="brq-reset"
        onClick={() => onEvent({ type: "reset", draftRevision })}>{t("Reset selection and wording")}</button>}
    </header>
    <div className="brq-layout">
      <div className="brq-main">
        {state.rankedQuestions.length === 0 ? <p className="brq-empty">{t("No open questions.")}</p> : <>
          <section aria-labelledby={prefix + "-selected"}>
            <h3 id={prefix + "-selected"}>{t("Selected questions")}</h3>
            {unselectedConflicts.length > 0 && <div className="brq-review brq-conflict">
              <p role="alert">{language !== "en" ? `${t("Conflicts outside selection")} · ${unselectedConflicts.length}` : unselectedConflicts.length === 1
                ? "One open conflict is outside your selection."
                : `${unselectedConflicts.length} open conflicts are outside your selection.`}</p>
              {unselectedConflicts.map(q => <button key={q.questionId} type="button" className="brq-link"
                aria-controls={editorId(q.questionId)}
                onClick={e => e.currentTarget.ownerDocument.getElementById(editorId(q.questionId))?.focus()}>
                {t("Go to")} {titleFor(q, t)}
              </button>)}
            </div>}
            {selected.length ? <ol className="brq-rows">{selected.map(row)}</ol> : <p className="brq-empty">{t("No questions selected.")}</p>}
          </section>
          <section aria-labelledby={prefix + "-remaining"}>
            <h3 id={prefix + "-remaining"}>{t("Other open questions")}</h3>
            {remaining.length ? <ul className="brq-rows">{remaining.map(row)}</ul> : <p className="brq-empty">{t("All open questions are selected.")}</p>}
          </section>
        </>}
      </div>
      <aside className="brq-quote" aria-labelledby={prefix + "-quote"}>
        <h3 id={prefix + "-quote"}>{t("Before you quote")}</h3>
        {risks.length ? <ul>{risks.map(q => <li key={q.questionId}>
          <strong>{titleFor(q, t)}</strong>
          <p>{t("Could change")} {q.quoteImpact.map(t).join(` ${t("and")} `)}</p>
          <FindingLinks question={q} findings={details.get(q.questionId)!.findings} onFocus={focusFinding} />
        </li>)}</ul> : <p>{t("No open items affecting price or timing.")}</p>}
      </aside>
    </div>
  </section></Language.Provider>
}
