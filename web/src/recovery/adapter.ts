/**
 * Team integration adapter for Mansi's validated project recovery module.
 */
import type { Project } from '../contracts';
import type {
  RecoveryAdapter,
  RecoveryImportResult,
} from '../app/integration/adapters';
import {
  serializePublicProject,
  validateAndParseImport,
  validateAndParseImportDetailed,
} from './validator';
import type {
  RecoveryImportDetailedResult,
  SerializeRecoveryOptions,
} from './schema';

export interface ExtendedRecoveryAdapter extends RecoveryAdapter {
  serializePublicProject(
    project: Project,
    options?: SerializeRecoveryOptions
  ): string;
  serializePublicProjectWithOptions(
    project: Project,
    options?: SerializeRecoveryOptions
  ): string;
  validateAndParseImportDetailed(rawJson: string): RecoveryImportDetailedResult;
}

export function createRecoveryAdapter(): ExtendedRecoveryAdapter {
  return {
    available: true,
    serializePublicProject: (
      project: Project,
      options?: SerializeRecoveryOptions
    ): string => serializePublicProject(project, options),
    serializePublicProjectWithOptions: (
      project: Project,
      options?: SerializeRecoveryOptions
    ): string => serializePublicProject(project, options),
    validateAndParseImport: (rawJson: string): RecoveryImportResult =>
      validateAndParseImport(rawJson),
    validateAndParseImportDetailed: (
      rawJson: string
    ): RecoveryImportDetailedResult => validateAndParseImportDetailed(rawJson),
  };
}

export const recoveryAdapter: ExtendedRecoveryAdapter = createRecoveryAdapter();
