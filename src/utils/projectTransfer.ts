/** Shared by the export and import routes and the product list; no Node built-ins here. */
export const maxProjectArchiveBytes = 200 * 1024 * 1024;

export const projectTransferErrors = [
  'too-large', 'not-an-archive', 'unknown-format', 'newer-format', 'damaged', 'invalid', 'failed',
] as const;
export type ProjectTransferErrorCode = (typeof projectTransferErrors)[number];

export function readTransferError(value: unknown): ProjectTransferErrorCode {
  return projectTransferErrors.find((code) => code === value) ?? 'failed';
}

export type ProjectImportResult = { projectId: string; diagramId: string | null; name: string; missingFiles: string[] };

/** "Gateway" -> "Gateway (2)" when the user already has a product with that name. */
export function availableProjectName(name: string, taken: readonly string[]): string {
  const used = new Set(taken);
  let candidate = name;
  for (let n = 2; used.has(candidate); n++) candidate = `${name} (${n})`;
  return candidate;
}
