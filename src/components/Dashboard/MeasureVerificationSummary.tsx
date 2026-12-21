'use client';

import { ListChecks, Paperclip } from 'lucide-react';
import { useVerificationT } from '@/i18n/verification';
import type { MeasureEvidenceFile } from '@/utils/measureEvidence';
import type { MeasureWorkItem } from '@/utils/measurePlanning';

export function MeasureVerificationSummary({ item, onOpen }: {
  item: MeasureWorkItem & { evidenceFiles: MeasureEvidenceFile[] };
  onOpen: () => void;
}) {
  const t = useVerificationT();
  if (!item.verificationTests.length && !item.evidenceFiles.length) return t.statuses[item.verification];

  return (
    <button type="button" aria-label={t.details.open(item.title)} onClick={onOpen}
      className="flex flex-col gap-1 text-left font-medium text-indigo-700 hover:underline">
      <span className="flex items-start gap-1">
        <ListChecks size={14} className="shrink-0" />
        {t.statuses[item.verification]}
      </span>
      {item.evidenceFiles.length > 0 && <span className="flex items-center gap-1"><Paperclip size={13} /> {t.details.fileCount(item.evidenceFiles.length)}</span>}
    </button>
  );
}
