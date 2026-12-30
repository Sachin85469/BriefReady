import { afterEach, describe, expect, it, vi } from 'vitest';
import { createReviewApi, maskContact, safePreview } from './reviewApi';
import type { AiRequest } from '../../contracts';

describe('Gemini credentials stay out of passages', () => {
  const secret = 'AQ.' + 'x'.repeat(50);
  it('masks a bare auth key before preview, and blocks a pasted or disguised key', () => {
    expect(maskContact('Need images. ' + secret)).toBe('Need images. [redacted]');
    expect(safePreview('Need images. ' + secret)).toBe(false);
    expect(safePreview('Need images. ' + secret.replace('.', '.\u200b'))).toBe(false);
    expect(safePreview(maskContact('Need images. ' + secret))).toBe(true);
  });
  it('keeps ordinary punctuation intact', () => {
    const text = 'Add an FAQ. Include aftercare advice.';
    expect(maskContact(text)).toBe(text);
    expect(safePreview(text)).toBe(true);
  });
});

describe('failure handling for an approved masked review', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const request: AiRequest = {
    projectId: 'local-project', requestId: 'request-2', draftRevision: 3, maskRevision: 1,
    sourceRevisions: {src: 1}, targetFindingRevisions: {}, permittedClauseIds: ['first'],
    permissionState: 'granted',
  };
  it.each([
    [503, 'unavailable'], [429, 'rate_limited'], [504, 'timeout'], [502, 'error'], [422, 'refused'],
  ] as const)('handles HTTP %i with no extra browser submission', async (status, expected) => {
    const fetch = vi.fn().mockResolvedValue({ok:false, status});
    vi.stubGlobal('fetch', fetch);
    const client = createReviewApi('https://example.test');
    const result = await client.submitMaskedReview(request, 'Offer delivery if approved.');
    expect(result).toEqual({status:expected, suggestions:[]});
    expect(fetch).toHaveBeenCalledTimes(1);
    const revoked = await client.submitMaskedReview({...request, permissionState:'revoked'}, 'Offer delivery.');
    expect(revoked.status).toBe('error');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
