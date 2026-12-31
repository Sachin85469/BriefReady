import { expect, it } from 'vitest';
import { DEFAULT_TEAM_ADAPTERS } from '../integration/liveAdapters';
import { getAcceptedDeliverables } from '../state/selectors';
import { scopeChange } from '../../outputs/scopeChange';
import { examples, tourStates } from './scenarios';

for (const list of Object.values(examples)) {
  for (const sample of list) {
    it('runs the fictional tour locally for '+sample.name, () => {
      const stages = tourStates(sample,DEFAULT_TEAM_ADAPTERS.analysis);
      const {request, selected, accepted, compared} = stages;
      expect(request.project.activeRequest).toBeNull();
      const task=getAcceptedDeliverables(accepted);
      expect(task.map(f=>f.subject)).toHaveLength(1);
      expect(selected.selectedFindingId).toBe(task[0]!.findingId);
      expect(getAcceptedDeliverables(selected)).toHaveLength(0);
      const evidence=task[0]!.evidence[0]!;
      expect(sample.request.slice(evidence.start,evidence.end)).toEqual(evidence.quote);
      expect(accepted.project.questions.length).toBeGreaterThan(0);
      expect(compared.project.reply?.originalText).toBe(sample.reply);
      expect(compared.replyChanges.map(c=>c.field)).toEqual(expect.arrayContaining(['accessTiming','launchScope']));
      expect(scopeChange(compared.project,compared.replyChanges)).toBeTruthy();
      for(const s of Object.values(stages)) {
        expect(s.project.sentCopy).toBeNull();
        expect(s.project.lastCopy).toBeNull();
        expect(s.apiConsentGranted).toBe(false);
      }
    });
  }
}
