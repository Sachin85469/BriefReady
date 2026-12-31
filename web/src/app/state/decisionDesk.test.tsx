import { describe, expect, it, vi } from 'vitest';
import { fireEvent,render,screen } from '@testing-library/react';
import { DEFAULT_TEAM_ADAPTERS } from '../integration/liveAdapters';
import { examples,tourStates } from '../tour/scenarios';
import { DecisionDesk } from '../components/DecisionDesk';
import { LanguageProvider } from '../i18n';
import { appReducer, type AppState } from './reducer';
import { decisionView, linkedQuestions } from './decisionDesk';
import { reduceQuestionSelection } from '../../questions/questionSelection';
import { getReviewedSelection } from '../../questions/adapter';

const create = () => tourStates(examples.en[0],DEFAULT_TEAM_ADAPTERS.analysis);

describe('Decision tools',()=>{
  it('keeps accepted work separate from an exclusion, pending work and the client’s own tasks',()=>{
    const {accepted}=create();
    const {rows}=decisionView(accepted);
    expect(rows.filter(r=>r.group==='included').map(r=>r.item.subject)).toEqual(['Contact form']);
    expect(rows.find(row=>row.item.kind==='exclusion')?.group).toBe('excluded');
    expect(rows.some(r=>r.group==='hold')).toBe(true);
    expect(rows.some(r=>r.group==='context' && r.item.owner==='client')).toBe(true);
  });
  it('shows both original and reply quotes by identity, never a stale revision',()=>{
    const {compared}=create();
    const {conflicts}=decisionView(compared);
    expect(conflicts.some(c=>c.quotes.some(q=>/No login/.test(q.passage))&&
      c.quotes.some(q=>/Include member login/.test(q.passage)))).toBe(true);
    const bad={...compared,project:{...compared.project,reply:{...compared.project.reply!, sourceRevision:99}}};
    const result=decisionView(bad);
    expect(result.conflicts.flatMap(c=>c.quotes).every(q=>!q.reply)).toBe(true);
    expect(result.rows.some(r=>r.audit==='invalid')).toBe(true);
  });
  it('does not link a question to a different decision, a changed finding, or a stale draft',()=>{
    const {review}=create();
    const qs=linkedQuestions(review);
    const linked=qs.find(q=>q.members.length>0)!;
    expect(linked.valid).toBe(true);
    const project=review.project;
    const changed=linkedQuestions({...review,project:{...project,findings:project.findings.map(
      f=>f===linked.members[0]?{...f,findingRevision:f.findingRevision+1}:f)}});
    expect(changed.find(q=>q.option.questionId===linked.option.questionId)).toMatchObject({valid:false,members:[]});
    const wrong=linkedQuestions({...review,questionState:{...review.questionState!,
      rankedQuestions:review.questionState!.rankedQuestions.map(q=>({...q,subject:'Unrelated term'}))}});
    expect(wrong.every(q=>!q.valid)).toBe(true);
    expect(linkedQuestions({...review,project:{...project,draftRevision:999}})).toEqual([]);
  });
  it('reorders the actual export selection and refuses stale moves',()=>{
    const {review}=create();
    const s=review.questionState!;
    const event={type:'move',direction:1,questionId:s.selectedIds[0]!,draftRevision:s.draftRevision} as const;
    expect(reduceQuestionSelection(s,{...event,draftRevision:0})).toBe(s);
    const moved=reduceQuestionSelection(s,event);
    expect(getReviewedSelection(moved,s.draftRevision)?.[1]?.questionId).toBe(event.questionId);
    const removed=reduceQuestionSelection(moved,{...event,type:'remove'});
    expect(removed.selectedIds.includes(event.questionId)).toBe(false);
  });
  it('keeps answer drafts private, supports undo and requires a preview before staging a reply',()=>{
    const {review}=create();
    const onReply=vi.fn(), openReply=vi.fn();
    const renderDesk=(state:AppState)=><LanguageProvider><DecisionDesk state={state} demoView="coach"
      jump={vi.fn()} onQuestion={vi.fn()} onReply={onReply} openReply={openReply}/></LanguageProvider>;
    const {rerender}=render(renderDesk(review));
    const answer='Please include seven pages at launch.';
    const box=screen.getByRole('textbox');
    fireEvent.change(box,{target:{value:answer}});
    fireEvent.click(screen.getByText('Not sure'));
    fireEvent.click(screen.getByText('Delete this note'));
    expect(box).toHaveValue('');
    fireEvent.click(screen.getByText('Undo last change'));
    expect(box).toHaveValue(answer);
    expect(screen.queryByText('Add to Reply draft')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('Preview effects'));
    expect(onReply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Add to Reply draft'));
    expect(onReply).toHaveBeenCalledWith(answer);
    expect(openReply).toHaveBeenCalledOnce();
    expect(JSON.stringify(review.project)).not.toContain(answer);
    rerender(renderDesk(appReducer(review,{type:'SET_REPLY_TEXT',text:'Do not overwrite me'})));
    expect(screen.queryByText('Add to Reply draft')).not.toBeInTheDocument();
    rerender(renderDesk(create().review));
    expect(screen.getByRole('textbox')).toHaveValue('');
  });
});
