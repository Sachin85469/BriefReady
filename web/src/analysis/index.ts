/**
 * Public barrel export for Sachin's browser-side analysis module
 * (`web/src/analysis/`).
 */

export {
  ALLOWED_AI_FIELDS,
  ALLOWED_CHECKS,
  canonicalizeFieldName,
  isAllowedAiField,
  isQuestionField,
} from './types';
export type {
  AllowedAiField,
  AllowedCheckName,
  BaselineKind,
  EvidenceVerificationResult,
  MaskMap,
  MaskSegment,
  MaterialEditInput,
  MaterialEditResult,
  NormalizedTextMap,
  ReplyComparisonResult,
  RequestAnalysisResult,
  SimulatedHandoffPack,
  SourceIndex,
  SourceRecheckResult,
  SuggestionValidationReason,
  SuggestionValidationResult,
  TextOccurrence,
} from './types';

export {
  countOverlappingOccurrences,
  createEvidenceFromRange,
  findAllOccurrences,
  findOccurrenceInClause,
  indexSource,
  normalizeWithOffsetMap,
  recheckEvidenceAfterSourceEdit,
  verifyEvidenceOnSource,
} from './sourceIndex';

export {
  QUANTITY_TOKEN_PATTERN_STR,
  extractQuantityTokens,
  hasQuantityDifference,
  parseQuantityNumber,
} from './quantity';
export type { QuantityToken } from './quantity';

export {
  analyzeRequest,
  canonicalizeAccessTerm,
  parseQuantity,
} from './extractors';

export {
  checkConditionalGuard,
  evaluateMaterialEdit,
  extractNumericQuantity,
  hasQuantityChange,
  isMaterialFindingChange,
  mapFindingFieldToQuestionField,
  recheckFindingsAfterSourceEdit,
  validateEvidenceIntegrity,
} from './scopeAndConflicts';
export type {
  ConditionalGuardResult,
  EvidenceIntegrityResult,
  FindingSourceRecheck,
  FindingsSourceRecheckResult,
  MaterialFindingPatch,
} from './scopeAndConflicts';

export {
  compareReply,
  isBareAcknowledgement,
} from './replyCompare';

export {
  MASK_PLACEHOLDER_PATTERN,
  MAX_SUGGESTION_QUOTE_LENGTH,
  validateSuggestion,
  validateSuggestionDetailed,
} from './suggestionValidator';
export type { ValidateSuggestionParams } from './suggestionValidator';

export {
  analysisAdapter,
  createAnalysisAdapter,
} from './adapter';

export {
  HANDOFF_ALLOWED_CHECKS,
  HANDOFF_B1_REV2_SCENARIO,
  HANDOFF_DEV02_SOURCE,
  HANDOFF_KALPAK_DECISIONS,
  HANDOFF_KHUSHI_RECORDS,
} from './handoffFixtures';
export type {
  HandoffB1Rev2Scenario,
  HandoffFailureVariant,
} from './handoffFixtures';
