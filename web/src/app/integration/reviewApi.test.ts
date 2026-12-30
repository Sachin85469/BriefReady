import { describe, expect, it } from 'vitest';
import { maskContact, safePreview } from './reviewApi';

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
