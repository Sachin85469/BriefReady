/**
 * Public recovery envelope schema constants and types for BriefReady.
 * Owned by Mansi Sharad Bhise (web/src/recovery/).
 *
 * Saved project files are strictly allowlisted public state only:
 * private notes, ranking explanations, mask maps, secrets, consent flags,
 * and pending AI requests must never be serialized or accepted on import.
 */
import type { Project } from '../contracts';

export const RECOVERY_SCHEMA_VERSION = 'briefready.project.v1' as const;

/** Exact byte cap matching PrivacyPanel.tsx (1 MB). */
export const MAX_RECOVERY_FILE_BYTES = 1_000_000;

export const MAX_RECOVERY_ID_LENGTH = 200;

export const MAX_RECOVERY_QUESTION_ID_LENGTH = 1024;

export const MAX_SNAPSHOT_TEXT_LENGTH = 200_000;

export const PROTOTYPE_POLLUTION_KEYS = [
  '__proto__',
  'constructor',
  'prototype',
] as const;

export const FORBIDDEN_RECOVERY_KEYS = [
  'privateNotes',
  'privateNote',
  'rankingReason',
  'rankingReasons',
  'rankingExplanation',
  'internalNotes',
  'internalNote',
  'maskMap',
  'maskedPreviewText',
  'apiConsentGranted',
  'consent',
  'consentGranted',
  'userConsent',
  'permissionState',
  'activeAiRequest',
  'pendingRequests',
  'pendingRequest',
  'pendingSuggestions',
  'dismissedSuggestionIds',
  'apiKey',
  'secret',
  'secrets',
  'token',
  'accessToken',
  'password',
  'credentials',
  'authorization',
  'clientSecret',
  'refreshToken',
  'idToken',
  'bearerToken',
  'sessionToken',
  'cookie',
  'cookies',
  'privateKey',
  'secretKey',
  'encryptionKey',
  'authHeader',
  'csrfToken',
  'webhookSecret',
  'openaiApiKey',
  'geminiApiKey',
  'maskRevision',
  'apiStatus',
  'lastCopyToken',
] as const;

export interface RecoveryCallCounts {
  readonly localReviews: number;
  readonly aiAttempts: number;
  /** Always false on save and reopen — local files never grant server budget trust. */
  readonly trustedForCostLimit: false;
}

export interface RecoveryHistoryEntry {
  readonly findingId: string;
  readonly findingRevision: number;
  readonly priorSupportedValue: string;
  readonly currentValue: string;
}

export interface RecoveryMetadata {
  readonly formatVersion: typeof RECOVERY_SCHEMA_VERSION;
  readonly exportedAtIso: string;
  readonly requiresFreshReview: true;
  readonly requiresFreshPermission: true;
  readonly callCounts: RecoveryCallCounts;
  readonly history: readonly RecoveryHistoryEntry[];
}

export interface SavedProjectEnvelope {
  readonly formatVersion: typeof RECOVERY_SCHEMA_VERSION;
  readonly exportedAtIso: string;
  readonly requiresFreshReview: true;
  readonly requiresFreshPermission: true;
  readonly project: Project;
  readonly history: readonly RecoveryHistoryEntry[];
  readonly callCounts: RecoveryCallCounts;
}

export interface RecoveryValidationIssue {
  readonly path: string;
  readonly code: string;
  readonly message: string;
}

export type RecoveryImportDetailedResult =
  | {
      readonly ok: true;
      readonly project: Project;
      readonly metadata: RecoveryMetadata;
      readonly issues: readonly [];
    }
  | {
      readonly ok: false;
      readonly error: string;
      readonly issues: readonly RecoveryValidationIssue[];
    };

export interface SerializeRecoveryOptions {
  readonly exportedAtIso?: string;
  readonly callCounts?: Readonly<{
    localReviews: number;
    aiAttempts: number;
  }>;
}
