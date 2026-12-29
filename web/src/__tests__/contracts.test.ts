import { describe, expect, it } from 'vitest';
import {
  SAMPLE_CLAUSES,
  SAMPLE_REQUEST_TEXT,
  SAMPLE_SOURCE,
  UI1_SAMPLE_FINDINGS,
  isAcceptanceEligible,
} from '../contracts';

describe('UI1 public contracts and fixtures', () => {
  it('stores exact zero-based UTF-16 offsets for every sample clause', () => {
    for (const clause of SAMPLE_CLAUSES) {
      expect(clause.sourceId).toBe(SAMPLE_SOURCE.sourceId);
      expect(clause.sourceRevision).toBe(SAMPLE_SOURCE.sourceRevision);
      expect(SAMPLE_REQUEST_TEXT.slice(clause.start, clause.end)).toBe(
        clause.text
      );
    }
  });

  it('keeps the two R3 photo sentences as separate clauses per contract 02', () => {
    const r3Clauses = SAMPLE_CLAUSES.filter((c) => c.displayLabel === 'R3');
    expect(r3Clauses).toHaveLength(2);
    expect(r3Clauses[0]?.text).toBe('We have some photos.');
    expect(r3Clauses[1]?.text).toBe('Can you handle images?');
  });

  it('includes only F01, F03 and F04 in UI1 and reserves F05 for the reply', () => {
    const ids = UI1_SAMPLE_FINDINGS.map((f) => f.findingId);
    expect(ids).toEqual(['F01', 'F03', 'F04']);
    expect(ids).not.toContain('F05');
  });

  it('verifies evidence ranges match originalText and F04 has zero invented quotes', () => {
    for (const finding of UI1_SAMPLE_FINDINGS) {
      for (const ev of finding.evidence) {
        expect(ev.sourceId).toBe(SAMPLE_SOURCE.sourceId);
        expect(ev.sourceRevision).toBe(SAMPLE_SOURCE.sourceRevision);
        expect(SAMPLE_REQUEST_TEXT.slice(ev.start, ev.end)).toBe(ev.quote);
      }
    }

    const f01 = UI1_SAMPLE_FINDINGS.find((f) => f.findingId === 'F01')!;
    const f03 = UI1_SAMPLE_FINDINGS.find((f) => f.findingId === 'F03')!;
    const f04 = UI1_SAMPLE_FINDINGS.find((f) => f.findingId === 'F04')!;

    expect(isAcceptanceEligible(f01)).toBe(true);
    expect(isAcceptanceEligible(f03)).toBe(false);
    expect(f03.kind).toBe('exclusion');
    expect(isAcceptanceEligible(f04)).toBe(false);
    expect(f04.evidenceStatus).toBe('Missing');
    expect(f04.evidence).toHaveLength(0);
  });
});
