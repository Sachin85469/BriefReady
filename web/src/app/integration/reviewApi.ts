import { hasUnmaskedSensitiveData } from '../../analysis/suggestionValidator';
import type { SuggestedFinding } from '../../contracts';
import type { ReviewApiAdapter } from './adapters';

const contact = /(?:https?:\/\/|www\.)[^\s<>]+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\+?\d(?:[\s().-]*\d){8,14}\b|(?:@[\w.]{2,})|(?:\b(?:api[_ -]?key|password|token|secret|authorization)\s*[:=]\s*[^\s,;]+)|\b(?:AIza[\w-]{28,}|sk-[\w-]{16,})/gi;
export function maskContact(text: string) {
  return text.replace(/AQ\.[\w-]{16,}/g, '[redacted]').replace(contact, '[redacted]');
}

export function safePreview(text: string) {
  return text.length <= 2000 && text === maskContact(text) &&
    !hasUnmaskedSensitiveData(text.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')) &&
    !/[\u202a-\u202e\u2066-\u2069]/.test(text) &&
    /\p{L}/u.test(text.replaceAll('[redacted]', ''));
}

// The only public setting is the origin. Never place credentials in Vite variables.
export function createReviewApi(origin: string): ReviewApiAdapter {
  let url = '';
  let sessionId: string | undefined;
  try {
    const parsed = new URL(origin);
    if (parsed.origin === origin.replace(/\/$/, '') &&
        (parsed.protocol === 'https:' || (parsed.protocol === 'http:' &&
          ['localhost', '127.0.0.1'].includes(parsed.hostname)))) url = parsed.origin;
  } catch { /* unconfigured sites are fully local */ }

  const options: RequestInit = {credentials:'omit', cache:'no-store', redirect:'error', referrerPolicy:'no-referrer'};
  return {
    available: Boolean(url),
    async checkReadiness() {
      if (!url) return false;
      try {
        const response = await fetch(url + '/healthz', {...options, signal: AbortSignal.timeout(6000)});
        const data = await response.json();
        return response.ok && data.status === 'ok' && data.ai_enabled === true && data.store === false;
      } catch { return false; }
    },
    async submitMaskedReview(request, maskedText, signal) {
      const failed = {status: 'error', suggestions: []} as const;
      const sources = Object.entries(request.sourceRevisions);
      if (!url || request.permissionState !== 'granted' || sources.length !== 1 ||
          request.permittedClauseIds.length !== 1 || !safePreview(maskedText)) return failed;
      const [sourceId, sourceRevision] = sources[0]!;
      const clauseId = request.permittedClauseIds[0]!;
      // Send opaque wire identifiers only. No saved-project names, freeform notes or original IDs.
      const wire = {
        request_id: request.requestId, project_id: sessionId ??= crypto.randomUUID(),
        draft_revision: request.draftRevision, mask_revision: request.maskRevision,
        source_revision: sourceRevision, clauses: [{clause_id:'c1', text:maskedText}],
        declarations:{consent_granted:true, age_eligible:true, professional_use:true,
          region_supported:true, funding_approved:true},
      };
      try {
        const timeout = AbortSignal.timeout(20000);
        const response = await fetch(url + '/review', {...options, method:'POST',
          headers:{'Content-Type':'application/json'}, body: JSON.stringify(wire),
          signal: signal ? AbortSignal.any([timeout,signal]) : timeout});
        if (!response.ok) return { status: response.status === 429 ? 'rate_limited' :
          response.status === 503 ? 'unavailable' :
          response.status === 504 ? 'timeout' : response.status === 422 ? 'refused' : 'error', suggestions: []};
        const data = await response.json();
        if (data.status !== 'ok' || data.simulated !== false || data.store !== false ||
            data.requires_human_review !== true || data.request_id !== request.requestId ||
            data.draft_revision !== request.draftRevision || data.mask_revision !== request.maskRevision ||
            data.source_revision !== sourceRevision || !Array.isArray(data.suggestions) ||
            data.suggestions.length > 5 || !Number.isSafeInteger(data.rejected_count) || data.rejected_count < 0) return failed;
        const suggestions: SuggestedFinding[] = [];
        for (const row of data.suggestions) {
          if (!row || row.clause_id !== 'c1' || row.requires_human_review !== true ||
              !Number.isInteger(row.start) || !Number.isInteger(row.end) || row.start < 0 ||
              row.end > maskedText.length || row.start >= row.end ||
              maskedText.slice(row.start,row.end) !== row.quote) continue;
          suggestions.push({suggestionId: 'suggestion-' + suggestions.length,
            requestId: request.requestId, projectId:request.projectId, draftRevision:request.draftRevision,
            maskRevision: request.maskRevision, sourceId, sourceRevision, clauseId,
            toolName:row.tool_name, field:row.field, quote:row.quote, start:row.start, end:row.end, note:row.note});
        }
        return {status:'ok', suggestions, rejected:data.rejected_count + data.suggestions.length - suggestions.length};
      } catch (error) {
        return error instanceof DOMException && error.name === 'TimeoutError'
          ? {status:'timeout', suggestions:[]} : failed;
      }
    },
  };
}

const env = (import.meta as ImportMeta & {env: Record<string, string | boolean>}).env;
export const browserReview = createReviewApi(
  typeof env.VITE_REVIEW_API_URL === 'string' ? env.VITE_REVIEW_API_URL :
    env.DEV && env.MODE !== 'test' ? 'http://127.0.0.1:8000' : ''
);
