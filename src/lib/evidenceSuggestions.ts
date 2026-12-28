import { asRecord, promptText } from './aiSuggestions';

export const evidenceCandidateLimit = 30;

function words(text: string) {
  return new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
}

export function evidenceCandidates<T extends { id: string; name: string }>(
  files: T[], linked: ReadonlySet<string>, requirementText: string,
) {
  const criteria = words(requirementText);
  const available = files.filter(({ id }) => !linked.has(id));
  const candidates = available.map((file) => ({
    file, matches: [...words(file.name)].filter((word) => criteria.has(word)).length,
  })).sort((a, b) => b.matches - a.matches || a.file.name.localeCompare(b.file.name) || a.file.id.localeCompare(b.file.id))
    .slice(0, evidenceCandidateLimit)
    .map(({ file }, i) => ({ file, ref: `E${i + 1}` }));
  return { candidates, total: available.length };
}

export function readEvidenceSuggestion(raw: unknown, allowedRefs: ReadonlySet<string>) {
  const item = asRecord(raw);
  if (!item || typeof item.ref !== 'string' || !allowedRefs.has(item.ref)) return null;
  const reason = promptText(item.reason, 700);
  return reason ? { ref: item.ref, reason } : null;
}
