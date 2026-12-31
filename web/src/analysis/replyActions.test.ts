import { describe, expect, it } from 'vitest';
import { appReducer, createInitialState } from '../app/state/reducer';
import { replyOptions } from '../app/state/replyResolution';
import { formatBrief } from '../outputs/briefFormatter';
import { formatChecklist } from '../outputs/checklistFormatter';
import { changeMessage, scopeChange } from '../outputs/scopeChange';
import { serializePublicProject, validateAndParseImport } from '../recovery/validator';
import { analyzeRequest } from './extractors';
import { compareReply } from './replyCompare';

const site = 'We need a website with a booking form. No login at launch.';

describe('Reply timing boundaries',()=>{
  it('does not change launch when the client schedules delivery of assets',()=>{
    const state=reviewReply('We will supply the photos by 14 March.',site+' Launch by 25 April.');
    expect(state.replyChanges.filter(c=>c.field==='launchDate')).toHaveLength(0);
    expect(state.project.findings.some(f=>f.field==='launchDate'&&f.value==='by 25 April')).toBe(true);
  });
  it('keeps a relative bound in the reply quote',()=>{
    const state=reviewReply('The website must go live no later than next Friday.');
    expect(state.replyChanges.find(c=>c.field==='launchDate')?.evidence?.quote).toBe('no later than next Friday');
  });
});

describe('A page-count revision has its own evidence even alongside another edit', () => {
  const base = 'We need a five-page website for our student society. No login at launch.';
  it('tracks the size of a requested deliverable without assuming it is a website',()=>{
    const state = reviewReply('Make it eleven pages.', 'Design an eight-page booklet with no price list.');
    const change = state.replyChanges.find(c=>c.field==='launchScope');
    expect(change?.currentDraftValue).toContain('eight-page booklet');
    expect(change?.replyQuote).toBe('Make it eleven pages.');
    expect(state.project.findings.some(f=>f.subject==='Website pages')).toBe(false);
    expect(state.checklist).not.toContain('eleven');
  });
  it('keeps a conditional reply out of the one-click replacement route',()=>{
    const state=reviewReply('मंजुरी मिळाल्यास लॉगिन जोडा.','सुरुवातीला लॉगिन नको. वेबसाइट हवी आहे.');
    const login=state.replyChanges.find(c=>c.field==='accessTiming')!;
    expect(login.kind).toBe('conflict');
    expect(replyOptions(state.project,login)?.canUse).toBe(false);
    expect(state.checklist).not.toContain('लॉगिन');
    expect(state.message).toContain('मी पाठवलेल्या ब्रीफमधून');
    expect(state.message).toContain('सुरुवातीला लॉगिन नको.');
    expect(state.message).toContain('मंजुरी मिळाल्यास लॉगिन जोडा.');
  });
  it('keeps a Marathi reply linked to the original page count and exclusion',()=>{
    const state=reviewReply('आता सात पाने हवी आहेत. लॉगिन जोडा.','आम्हाला सहा पानांची वेबसाइट हवी आहे. संपर्क फॉर्म जोडा. बजेट ₹२५,००० आहे. १२ जुलैपर्यंत पूर्ण करा. सुरुवातीला लॉगिन नको.');
    expect(state.replyChanges.filter(c=>c.kind==='conflict').map(c=>c.field)).toEqual(['launchScope','accessTiming']);
    const file=validateAndParseImport(serializePublicProject({...state.project,replyChanges:state.replyChanges}));
    expect(file.ok,file.error).toBe(true);
  });
  it.each(['Make it six pages instead of five and include login at launch.',
    'Change five pages to six. Include login at launch.',
    'Change from five to six pages and include login at launch.'])('retains both changes for %s', reply => {
    const state = reviewReply(reply, base);
    expect(state.replyChanges.map(c=>c.field)).toContain('accessTiming');
    const change = state.replyChanges.find(c=>c.field==='launchScope');
    expect(change?.kind).toBe('changed');
    expect(change?.sentValue).toMatch(/5|five/);
    expect(change?.replyQuote).toMatch(/six/);
    expect(state.project.findings.find(f=>f.unit==='pages')?.value).toMatch(/6 pages/);
    expect(state.project.decisions[change!.linkedFindingId!]?.acceptState).not.toBe('Accepted');
    const restored = validateAndParseImport(serializePublicProject({...state.project,replyChanges:state.replyChanges}));
    expect(restored.ok,restored.error).toBe(true);
  });
  it('does not turn an increment into an absolute replacement', () => {
    const state = reviewReply('Please add two more pages.',base);
    expect(state.project.findings.find(f=>f.unit==='pages')?.findingRevision).toBe(1);
  });
});

function reviewReply(replyText: string, request = site) {
  let state = appReducer(createInitialState(), {type:'SET_DRAFT_TEXT', text:request});
  state = appReducer(state, {type:'REVIEW_INPUT'});
  const analysis = analyzeRequest(state.project.activeRequest!);
  state = appReducer(state, {type:'APPLY_ANALYSIS_RESULT', ...analysis});
  for (const f of analysis.findings) {
    if (f.kind === 'deliverable' && f.owner === 'freelancer')
      state = appReducer(state, {type:'SET_FINDING_ACCEPTANCE',findingId:f.findingId,acceptState:'Accepted'});
  }
  state = appReducer(state, {type:'REQUEST_MARK_SENT', draftRevision:state.project.draftRevision,exactText:formatBrief(state.project)});
  state = appReducer(state, {type:'CONFIRM_PENDING_ACTION'});
  state = appReducer(state, {type:'SET_REPLY_TEXT',text:replyText});
  const result = compareReply({currentProject:state.project, sentSnapshot:state.project.sentCopy,
    reply:{kind:'reply',sourceRevision:1, sourceId:state.project.projectId+'-reply', originalText:replyText}});
  state = appReducer(state, {type:'SUBMIT_REPLY', ...result, newFindings:result.findings});
  for (const c of state.replyChanges) {
    const ev = c.evidence!;
    expect(ev.quote).toBe(replyText.slice(ev.start,ev.end));
    expect(state.project.clauses.some(s=>s.clauseId===ev.clauseId && s.start<=ev.start && s.end>=ev.end)).toBe(true);
  }
  const data = scopeChange(state.project, state.replyChanges);
  return {...state, data, message:data ? changeMessage(data,'ask') : '', checklist:formatChecklist(state.project)};
}

describe('independent changes in client replies', () => {
  it('retires and restores only the automatic asset gaps when the reply changes', () => {
    const state = reviewReply('We will supply the copy and photographs.');
    const missing = (p: typeof state.project) => p.findings.filter(f=>f.evidenceStatus==='Missing').map(f=>f.field);
    expect(missing(state.project)).not.toContain('images');
    expect(missing(state.project)).not.toContain('copy');
    expect(missing(state.project)).toContain('licences');
    expect(state.project.openDecisions.filter(d=>d.field==='licences')).toHaveLength(1);
    const current = appReducer(state, {type:'SET_REPLY_TEXT', text:'Thanks.'});
    const reply = {...current.project.reply!, sourceRevision:2, originalText:'Thanks.'};
    const diff = compareReply({currentProject:current.project, sentSnapshot:current.project.sentCopy, reply});
    const next = appReducer(current, {type:'SUBMIT_REPLY', ...diff, newFindings:diff.findings});
    expect(missing(next.project)).toEqual(expect.arrayContaining(['images','copy']));
    expect(missing(next.project)).not.toContain('licences');
    expect(next.project.openDecisions.filter(d=>d.field==='images')).toHaveLength(1);
  });

  it('uses supported manual evidence, and reopens the gap if the link is removed', () => {
    const text = 'Build a website. Photographs will come from our archivist.';
    const state = reviewReply('Thanks.',text);
    const clause = state.project.clauses.find(c=>c.text.includes('archivist'))!;
    expect(state.project.findings.some(f=>f.field==='images')).toBe(true);
    const evidence = {...clause, quote:clause.text};
    const next = appReducer(state,{type:'ADD_FINDING',payload:{kind:'fact',field:'scope',
      subject:'Photo source',value:clause.text,owner:'unknown',release:'unknown',evidenceStatus:'Confirmed',evidence}});
    expect(formatBrief(next.project)).not.toContain('Images sourcing and licences');
    expect(formatBrief(next.project)).toContain('Image licences');
    const findingId = next.project.findings.find(f=>f.subject==='Photo source')!.findingId;
    const unlinked = appReducer(next,{type:'RELINK_EVIDENCE',findingId,evidence:null});
    expect(formatBrief(unlinked.project)).toContain('Images sourcing and licences');
  });
  it.each(['could', 'may', 'might', 'would'])('keeps a tentative budget open (%s)', verb => {
    const res = reviewReply('Budget ' + verb + ' be $1300.');
    const budgets = res.project.findings.filter(f => f.field === 'budget');
    expect(budgets).toHaveLength(1);
    expect(budgets[0]?.evidenceStatus).toBe('Unclear');
    expect(budgets[0]?.evidence[0]?.quote).toContain(verb);
    expect(res.project.openDecisions.some(d => d.field === 'budget')).toBe(true);
  });

  it.each(['We no longer need a booking form.', 'The booking form is no longer required.',
    'Please drop the booking form.', 'We do not want the booking form anymore.'])(
    'reopens a cancellation, leaving unrelated approvals alone: %s', reply => {
      const {project,replyChanges,checklist,data,message} = reviewReply(reply);
      const booking = project.findings.find(f=>f.subject==='Booking form' && f.kind==='deliverable')!;
      expect(replyChanges).toHaveLength(1);
      expect(replyChanges[0]).toMatchObject({kind:'conflict', linkedFindingId:booking.findingId});
      expect(project.decisions[booking.findingId]?.acceptState).toBe('Pending');
      expect(checklist).not.toContain('Booking form');
      expect(checklist).toContain('Website build');
      expect(data?.unchanged).toEqual(['Website build']);
      expect(message).toContain(reply);
    });

  it.each(['Please add login and drop the booking form.',
    'Drop the booking form and enable login.',
    'We no longer need a booking form, but please add login.'])(
    'handles additions and removals separately: %s', reply => {
      const {project,replyChanges,checklist} = reviewReply(reply);
      expect(replyChanges.filter(c=>c.kind==='conflict').map(c=>c.field).sort()).toEqual(['accessTiming','featureScope']);
      const login = replyChanges.find(c=>c.field==='accessTiming')!;
      expect(login.replyQuote).not.toMatch(/booking form/);
      expect(replyOptions(project, login)?.canUse).toBe(true);
      expect(checklist).not.toMatch(/Booking form|Login/);
    });

  it.each(['Budget around $700, ideally by Friday.', 'Ideally by Friday and budget around $700.',
    'Please deliver around 12 March for around $700.'])(
    'captures the amount and target date independently: %s', reply => {
      const {project,replyChanges,message} = reviewReply(reply);
      for (const field of ['budget','launchDate']) {
        expect(replyChanges.filter(c=>c.field===field)).toHaveLength(1);
        expect(project.openDecisions.some(d=>d.field===field && !!d.suggestedQuestion)).toBe(true);
      }
      expect(message).toContain('$700');
      expect(message).toMatch(/Friday|12 March/);
    });

  it('blocks unsupported reply edits, stale quotes and a forged quantity from one-click resolution', () => {
    const state = reviewReply('Please add login.');
    const row = state.replyChanges[0]!;
    const candidate = state.project.findings.find(f =>
      f.evidence.some(e => e.sourceId === state.project.reply?.sourceId))!;
    expect(replyOptions(state.project, row)?.canUse).toBe(true);
    expect(replyOptions(state.project, {...row, replyQuote:'Replace the entire site.'})).toBeNull();
    const edited = appReducer(state, {type:'EDIT_FINDING',
      payload:{...candidate, value:'Add login plus a paid plan', isMaterialChange:true}});
    expect(replyOptions(edited.project, row)?.canUse).toBe(false);
    const after = appReducer(edited, {type:'SET_REPLY_CHANGE_RESOLUTION',
      changeId:row.changeId, resolution:'resolved', choice:'reply'});
    expect(after.project).toBe(edited.project);

    const quantity = reviewReply('Please find ten banners.', 'Please find two banners.');
    const change = quantity.replyChanges[0]!;
    expect(replyOptions(quantity.project, change)?.canUse).toBe(true);
    const findings = quantity.project.findings.map(f => f.findingId === change.linkedFindingId
      ? {...f, value:'100 banners requested (pending confirmation)'} : f);
    expect(replyOptions({...quantity.project, findings}, change)?.canUse).toBe(false);
  });

  it('avoids treating a receipt or store hours as scope changes', () => {
    const result = reviewReply('I will pay the invoice by Friday. Talk soon.');
    expect(result.replyChanges).toEqual([]);
    expect(result.checklist).toContain('Booking form');
  });

  it('retires answered gaps and restores missing details when replacing the only reply', () => {
    let state = reviewReply('Budget $500, deliver by 12 March.');
    for (const text of ['', 'Budget around $700, ideally by Friday.', 'Budget $600.', 'OK']) {
      if (text) {
        const current = appReducer(state, {type:'SET_REPLY_TEXT', text});
        const reply = {...current.project.reply!, sourceRevision:current.project.reply!.sourceRevision + 1,
          originalText:text};
        const diff = compareReply({currentProject:current.project, sentSnapshot:current.project.sentCopy, reply});
        state = {...state, ...appReducer(current, {type:'SUBMIT_REPLY', ...diff, newFindings:diff.findings})};
      }
      for (const field of ['budget','launchDate']) {
        const entries = state.project.findings.filter(f => f.field === field);
        expect(entries, text).toHaveLength(1);
        const missing = text === 'OK' || (text === 'Budget $600.' && field === 'launchDate');
        expect(entries[0]?.evidenceStatus, text).toBe(missing ? 'Missing' :
          text.includes('around') ? 'Unclear' : 'Confirmed');
        const questions = state.project.openDecisions.filter(d => d.field === field);
        expect(questions, text).toHaveLength(missing || text.includes('around') ? 1 : 0);
        expect(questions.some(d => d.hasConflict)).toBe(false);
        if (!missing) expect(state.replyChanges.find(c => c.field === field)?.linkedFindingId)
          .toBe(entries[0]?.findingId);
      }
      const data = serializePublicProject({...state.project, replyChanges:state.replyChanges});
      const restored = validateAndParseImport(data);
      expect(restored.ok, restored.error).toBe(true);
    }
  });

  it('catches mid-clause cancel, splits multi-instruction removals, and suppresses C1 reassurance on unmatched removal', () => {
    const mid = reviewReply('We want to cancel the booking form.');
    const booking = mid.project.findings.find(f => f.subject === 'Booking form' && f.kind === 'deliverable')!;
    expect(mid.replyChanges[0]).toMatchObject({kind:'conflict', linkedFindingId:booking.findingId});
    expect(mid.checklist).not.toContain('Booking form');

    const split = reviewReply('Drop the booking form and we need a contact form.');
    expect(split.replyChanges.some(c => c.kind === 'conflict' && /booking/i.test(c.subject))).toBe(true);
    expect(split.replyChanges.some(c => /contact/i.test(c.replyQuote ?? ''))).toBe(true);

    const partial = reviewReply('Drop the booking form and skip the gallery.');
    expect(partial.data?.unchanged).toEqual([]);
  });

  it('downgrades tampered imported deliverables whose value lacks quote support', () => {
    const base = reviewReply('OK').project;
    const booking = base.findings.find(f => f.subject === 'Booking form' && f.kind === 'deliverable')!;
    const tampered = {
      ...base,
      findings: base.findings.map(f =>
        f.findingId === booking.findingId
          ? { ...f, value: 'Booking form with Stripe checkout', evidenceStatus: 'Confirmed' as const }
          : f
      ),
      decisions: {
        ...base.decisions,
        [booking.findingId]: {
          ...base.decisions[booking.findingId]!,
          acceptState: 'Accepted' as const,
        },
      },
    };
    const loaded = appReducer(createInitialState(), { type: 'APPLY_VALIDATED_IMPORT', project: tampered });
    expect(loaded.project.findings.find(f => f.findingId === booking.findingId)?.evidenceStatus).toBe('Unclear');
    expect(loaded.project.decisions[booking.findingId]?.acceptState).toBe('Pending');
    expect(formatChecklist(loaded.project)).not.toContain('Booking form');
  });

  it('retains cancellation, addition, and confirmed budget update from one multi-change reply', () => {
    const res = reviewReply(
      'We no longer need a booking form. Please add a gallery page and budget is ₹45,000.',
      'Build a website with a booking form and contact form. Budget ₹30,000.',
    );
    expect(res.replyChanges.some(c => /booking form/i.test(c.subject) && c.kind === 'conflict')).toBe(true);
    expect(res.replyChanges.some(c => /gallery/i.test(c.subject) && c.kind === 'added')).toBe(true);
    expect(res.replyChanges.some(c => c.field === 'budget' && /45,000/.test(c.replyQuote ?? ''))).toBe(true);
    expect(res.replyChanges.find(c => c.field === 'budget')?.kind).toBe('conflict');
  });

  it('downgrades reply-backed imported deliverables when subject is tampered beyond the quote', () => {
    const base = reviewReply('Please add a gallery page.').project;
    const gallery = base.findings.find(f => /gallery/i.test(f.subject) && f.kind === 'deliverable')!;
    const tampered = {
      ...base,
      findings: base.findings.map(f =>
        f.findingId === gallery.findingId
          ? { ...f, subject: 'Gallery page with Stripe checkout', evidenceStatus: 'Confirmed' as const }
          : f
      ),
      decisions: {
        ...base.decisions,
        [gallery.findingId]: {
          ...base.decisions[gallery.findingId]!,
          acceptState: 'Accepted' as const,
          agreementState: 'Agreed' as const,
        },
      },
    };
    const loaded = appReducer(createInitialState(), { type: 'APPLY_VALIDATED_IMPORT', project: tampered });
    expect(loaded.project.findings.find(f => f.findingId === gallery.findingId)?.evidenceStatus).toBe('Unclear');
    expect(loaded.project.decisions[gallery.findingId]?.acceptState).toBe('Pending');
    expect(loaded.project.decisions[gallery.findingId]?.agreementState).toBe('Unverified');
    expect(formatChecklist(loaded.project)).not.toMatch(/Stripe/i);
  });

  it.each([
    'Make it 6 pages maybe.',
    'Change five pages to six, probably.',
    'Make it 6 pages for now, maybe 8 later.',
  ])('keeps ambiguous trailing page-count reply as conflict without confirming: %s', (reply) => {
    const res = reviewReply(reply, 'Build a 5-page website.');
    expect(res.replyChanges.some(c => c.field === 'launchScope' && c.kind === 'conflict')).toBe(true);
    expect(res.project.findings.some(f => f.field === 'launchScope' && f.evidenceStatus === 'Unclear' && f.evidence.some(e => e.quote.includes(reply)))).toBe(true);
    expect(res.project.findings.some(f => /6 pages requested/i.test(f.value))).toBe(false);
  });
});
