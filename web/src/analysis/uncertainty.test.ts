import { describe, expect, it } from 'vitest';
import type { Project, Source } from '../contracts';
import { analyzeRequest } from './extractors';
import { compareReply } from './replyCompare';
import { createInitialState } from '../app/state/reducer';
import { readBriefRows } from '../app/integration/briefAnalysis';
import { replyOptions } from '../app/state/replyResolution';
import { canAcceptDeliverableInUi } from '../app/state/selectors';
import { changeMessage, scopeChange } from '../outputs/scopeChange';
import { formatBrief } from '../outputs/briefFormatter';
import { estimates } from './uncertainty';

function request(originalText: string): Project {
  const activeRequest: Source = {kind:'request', sourceId:'req', sourceRevision:1, originalText};
  return {...createInitialState().project, draftRevision:1, activeRequest, ...analyzeRequest(activeRequest)};
}

function comparison(text: string, answer: string) {
  const initial = request(text);
  const sentCopy = {projectId:initial.projectId, draftRevision:1, snapshotId:'sent',
    exactClientText:formatBrief(initial), sourceRevisions:{req:1},
    reviewedFieldValues:Object.fromEntries(initial.findings.map(f=>[f.findingId,f.value])),
    decisions:[], createdAtIso:new Date().toISOString(), copyMethod:'clipboard' as const};
  const reply: Source = {kind:'reply', sourceRevision:1, sourceId:'reply', originalText:answer};
  const a = compareReply({currentProject:initial, sentSnapshot:sentCopy, reply});
  const project: Project = {...initial, draftRevision:2, sentCopy, reply,
    openDecisions:a.openDecisions, clauses:[...initial.clauses, ...a.clauses],
    findings:[...initial.findings.map(f => a.updatedFindings.find(g=>g.findingId===f.findingId) ?? f), ...a.findings]};
  return {project, changes:a.changes};
}

describe('estimate evidence', () => {
  it.each([
    ['Build around 5 pages for our website.', 'around 5 pages', 'quantity'],
    ['Budget about 2k.', 'about 2k', 'amount'],
    ['The budget is ~₹20,000.', '~₹20,000', 'amount'],
    ['Need about ten menu designs.', 'about ten menu designs', 'quantity'],
    ['Finish in about two weeks.', 'about two weeks', 'timing'],
    ['Deliver roughly 4 banners and 2 illustrations.', 'roughly 4 banners', 'quantity'],
    ['Build around 10-15 pages.', 'around 10-15 pages', 'quantity'],
    ['Deliver preferably by Friday.', 'preferably by Friday', 'timing'],
    ['Finish preferably by May 10.', 'preferably by May 10', 'timing'],
    ['Spend about 2.5 lakhs on production.', 'about 2.5 lakhs', 'amount'],
    ['Send proofs ASAP.', 'ASAP', 'timing'],
  ])('keeps the exact trigger open in %s', (text, quote, type) => {
    const p = request(text);
    const f = p.findings.find(f=>f.evidence.some(e=>e.quote===quote));
    expect(f?.evidenceStatus).toBe('Unclear');
    expect(f?.kind).not.toBe('deliverable');
    expect(estimates(text)[0]?.type).toBe(type);
    expect(p.openDecisions.some(d=>d.affectedFindingIds.includes(f!.findingId))).toBe(true);
  });

  it('keeps neighbouring fixed quantities and the exact deadline separate', () => {
    const p = request('Deliver around 50 prints and 4 posters. Deliver by 7 March.');
    const firm = p.findings.filter(f=>f.evidenceStatus==='Confirmed').map(f=>f.value);
    expect(firm).toEqual(expect.arrayContaining(['4 posters','by 7 March']));
    expect(firm.join(' ')).not.toContain('50');
  });

  it('leaves topics, modal may, hard limits and negative instructions alone', () => {
    expect(estimates('Write a report about 5 companies. No more than 7 pages.')).toEqual([]);
    expect(estimates('This approach ideally may help our team. Focus around safety.')).toEqual([]);
    expect(request('Do not include around 5 photos.').findings[0]?.kind).toBe('exclusion');
  });

  it('rechecks a provider’s shortened exact quote including UTF-16 offsets', () => {
    const p = request('🎵 Tune roughly 12 violins and 3 guitars.');
    const text = p.clauses[0]!.text;
    const rows = ['12 violins','3 guitars'].map(quote=>({quote, start:text.indexOf(quote),
      end:text.indexOf(quote)+quote.length, tool_name:'check_scope', clause_id:'c1',
      field:'featureScope', status:'explicit', owner:'freelancer', release:'unknown', kind:'deliverable',
      note:'Instrument tuning', question:'', requires_human_review:true}));
    const [soft, fixed] = readBriefRows(rows,p.clauses,[text],p);
    expect(soft?.anchor.quote).toBe('roughly 12 violins');
    expect(soft?.finding.kind).toBe('constraint');
    expect(soft?.decision?.suggestedQuestion).toMatch(/quantity/);
    expect(fixed?.finding.evidenceStatus).toBe('Confirmed');
    expect(readBriefRows(rows.slice(0,1),p.clauses,[text.replace('roughly','#######')],p)).toEqual([]);
  });
});

describe('scope change assistant', () => {
  const original = 'We need a website without login functionality.';
  const reply = 'Actually, please add Google login and user profiles.';
  it('uses exact original and latest quotes, without duplicating nested changes or mutating history', () => {
    const {project,changes} = comparison(original,reply);
    const before = JSON.stringify(project);
    const data = scopeChange(project,changes)!;
    expect(data.quotes).toEqual([reply]);
    const message = changeMessage(data,'separate');
    expect(message).toContain(original);
    expect(message).toContain('Excluded from launch');
    expect(message).toContain('Client agreement: Unverified');
    expect(message).not.toMatch(/[$₹]|approved|agreed/i);
    expect(JSON.stringify(project)).toBe(before);
  });

  it('never substitutes a last copy, post-reply snapshot or hidden value for sent wording', () => {
    const {project,changes} = comparison(original,reply);
    const sent = project.sentCopy!;
    for (const sentCopy of [null, {...sent,projectId:'another'}, {...sent, sourceRevisions:{req:1, reply:1}},
      {...sent,exactClientText:'private working data'}]) {
      const data = scopeChange({...project, lastCopy:sent, sentCopy},changes)!;
      expect(data.earlier).toEqual([]);
      expect(changeMessage(data,'ask')).not.toMatch(/brief I sent|private working|Excluded/);
    }
  });

  it.each(['Please add 2 posters by 10 March.', 'Budget around $800.'])(
    'retains a short unmatched request for review: %s', answer => {
      const {project,changes} = comparison('Design 3 banners.',answer);
      expect(scopeChange(project,changes)?.quotes).toEqual([answer]);
      expect(project.findings.some(f=>f.evidenceStatus==='Unclear' && f.value===answer)).toBe(true);
    });

  it('rejects stale, manual, resolved and sensitive changes', () => {
    const {project,changes} = comparison(original,reply);
    const row = changes[0]!;
    expect(scopeChange(project,[{...row,evidence:null}])).toBeNull();
    expect(scopeChange(project,[{...row,evidence:{...row.evidence!,sourceRevision:9}}])).toBeNull();
    expect(scopeChange(project,[{...row,resolution:'resolved'}])).toBeNull();
    const sensitive = comparison(original,'Please add login for alex@example.org.');
    expect(scopeChange(sensitive.project,sensitive.changes)).toBeNull();
  });

  it.each([['Design 3 banners.', 'Make that roughly 8 banners.'],
    ['Design 3 banners.', 'Make that roughly eight banners.'],
    ['Build a website with 5 pages.', 'Make it around 8 pages instead.']])(
    'cannot turn a tentative reply into a firm change for %s', (text, answer) => {
      const {project,changes} = comparison(text,answer);
      expect(changes.length).toBeGreaterThan(0);
      const originalDeliverable = project.findings.find(f => f.kind === 'deliverable' && f.evidence.some(e => e.sourceId === 'req'));
      expect(['changed', 'conflict']).toContain(changes[0]?.kind);
      expect(changes[0]?.linkedFindingId).toBe(originalDeliverable?.findingId);
      expect(replyOptions(project,changes[0]!)?.canUse).toBe(false);
      const estimate = project.findings.find(f=>f.evidence.some(e=>e.sourceId==='reply'))!;
      expect(canAcceptDeliverableInUi(estimate,undefined)).toBe(false);
      expect(changeMessage(scopeChange(project,changes)!,'later')).toContain(answer);
    });

  it('keeps multi-estimate replies and prefers concrete estimates over bare urgency in questions', () => {
    const multi = comparison('Design 3 banners.', 'Around 5 pages and budget around $800.');
    expect(multi.changes.length).toBeGreaterThan(0);
    expect(multi.project.openDecisions.some(d => d.possibleFeeChange)).toBe(true);
    const mixed = comparison('Design 3 banners.', 'Send ASAP, budget around $800.');
    expect(mixed.project.openDecisions.some(d => /firm limit or an estimate/i.test(d.suggestedQuestion ?? ''))).toBe(true);
  });
});
