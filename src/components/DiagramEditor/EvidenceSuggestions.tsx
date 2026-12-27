'use client';

import { useState } from 'react';
import { suggestRequirementEvidence } from '@/actions/evidenceSuggestions';
import { AiModelInfo, useAiAvailability } from '@/components/AI/AiModelInfo';
import { useEvidenceSuggestionsT } from '@/i18n/evidenceSuggestions';
import { measureEvidenceDownloadHref } from '@/utils/measureEvidence';

type Target = Parameters<typeof suggestRequirementEvidence>[0];
type Preview = Extract<Awaited<ReturnType<typeof suggestRequirementEvidence>>, { status: 'ready' }>;
export type SuggestedEvidenceFile = Pick<Preview['suggestions'][number], 'id' | 'name' | 'diagramName'>;
type Feedback = Exclude<Awaited<ReturnType<typeof suggestRequirementEvidence>>, { status: 'ready' }>['status'];
const button = 'rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-[#f4f1ec] disabled:opacity-50';

export function EvidenceSuggestions({ target, linkedIds, onSelect }: {
  target: Target; linkedIds: readonly string[]; onSelect: (file: SuggestedEvidenceFile) => void;
}) {
  const { t, lang } = useEvidenceSuggestionsT();
  const config = useAiAvailability();
  const [preview, setPreview] = useState<Preview>();
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>();

  async function generate() {
    setPending(true);
    setFeedback(undefined);
    setPreview(undefined);
    try {
      const result = await suggestRequirementEvidence(target, lang);
      if (result.status === 'ready') setPreview(result);
      else setFeedback(result.status);
    } catch { setFeedback('failed'); }
    finally { setPending(false); }
  }

  return <section className="space-y-2 border-t border-[#e5e1d8] pt-2">
    <AiModelInfo config={config} context={t.context} light />
    {config && <p className="text-xs text-[#6b6460]">{t.limits}</p>}
    <button type="button" className={button} disabled={!config || pending || feedback === 'stale'} onClick={() => void generate()}>
      {pending ? t.generating : t.start}
    </button>
    {feedback && <p role={feedback === 'empty' ? 'status' : 'alert'} className="text-xs text-[#6b6460]">{t[feedback]}</p>}
    {preview && <div className="space-y-2">
      <p role="status" className="text-xs text-[#6b6460]">{t.compared(preview.compared, preview.total)}</p>
      {preview.suggestions.length ? <ul className="space-y-2">
        {preview.suggestions.map((file) => {
          const selected = linkedIds.includes(file.id);
          return <li key={file.id} className="space-y-1 break-words rounded-md border border-[#e5e1d8] bg-white p-2 text-sm">
            <a className="font-medium text-indigo-700 hover:underline" href={measureEvidenceDownloadHref(target.projectId, file.id)}>{file.name}</a>
            <p className="text-xs text-[#6b6460]">{file.diagramName}</p>
            <p className="whitespace-pre-wrap">{file.reason}</p>
            <button type="button" className={button} disabled={selected} aria-label={selected ? undefined : t.selectNamed(file.name)}
              onClick={() => onSelect(file)}>{selected ? t.selected : t.select}</button>
          </li>;
        })}
      </ul> : <p className="text-xs">{t.empty}</p>}
    </div>}
  </section>;
}
