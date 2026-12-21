'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { formatVerificationTest, useVerificationT } from '@/i18n/verification';
import type { MeasureWorkItem } from '@/utils/measurePlanning';
import { measureEvidenceDownloadHref, type MeasureEvidenceFile } from '@/utils/measureEvidence';
import type { MeasureReviewState, MeasureReviewStatus, MeasureReviewTarget } from '@/utils/measureReview';
import { MeasureReviewPanel } from './MeasureReviewPanel';

export function MeasureVerificationDialog({ item, projectId, versionId, versionLabel, frozen, onReviewStatus, onClose }: {
  item: MeasureWorkItem & { evidenceFiles: MeasureEvidenceFile[] };
  projectId: string;
  versionId: string;
  versionLabel: string;
  frozen: boolean;
  onReviewStatus: (target: MeasureReviewTarget, status: MeasureReviewStatus) => void;
  onClose: () => void;
}) {
  const t = useVerificationT();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [facts, setFacts] = useState<MeasureReviewState['facts'] | null>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  const current = facts ?? item;
  const waitingForImplementation = current.verification === 'pending' &&
    current.verificationTests.every((test) => test.status === 'passed');
  const showReview = item.plan.status === 'mitigated' && !item.plan.riskAccepted ||
    (item.reviewStatus && item.reviewStatus !== 'none');

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby={titleId}
      className="m-auto max-h-[85dvh] w-[min(94vw,42rem)] overflow-auto rounded-xl border border-[#e5e1d8] bg-white p-4 text-[#1a1917] shadow-xl backdrop:bg-black/40 sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold">{t.details.heading}</h2>
          <p className="break-words text-sm font-medium">{current.title}</p>
          <p className="break-words text-xs text-[#6b6460]">{item.diagramName} · {item.componentLabel}</p>
          <p className="break-words text-xs text-[#6b6460]">{versionLabel}</p>
        </div>
        <button type="button" aria-label={t.details.close} onClick={() => dialog.current?.close()}
          className="rounded p-1 hover:bg-[#f4f1ec]">
          <X size={18} />
        </button>
      </header>
      <dl className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
        <dt className="font-medium">{t.title}</dt>
        <dd>{t.statuses[current.verification]}</dd>
      </dl>
      {waitingForImplementation && <p className="mt-1 text-sm text-[#6b6460]">{t.details.implementationPending}</p>}
      {current.verificationTests.length > 0 && <section className="mt-4">
        <h3 className="mb-1.5 text-sm font-medium">{t.details.title}</h3>
        <div className="overflow-x-auto rounded-md border border-[#e5e1d8]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#f4f1ec] text-xs text-[#6b6460]"><tr>
              {[t.details.test, t.details.source, t.details.requirement, t.details.result]
                .map((label) => <th key={label} scope="col" className="px-2.5 py-2">{label}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-[#eeeae4]">
              {current.verificationTests.map((test) => {
                const { title, source, requirement, result } = formatVerificationTest(test, t);
                return (
                  <tr key={test.id}>
                    <th scope="row" className="break-words px-2.5 py-2 font-medium">{title}</th>
                    <td className="px-2.5 py-2">{source}</td>
                    <td className="break-words px-2.5 py-2">{requirement}</td>
                    <td className="px-2.5 py-2">{result}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>}
      {current.evidenceFiles.length > 0 && (
        <section className="mt-4">
          <h3 className="mb-1.5 text-sm font-medium">{t.details.evidenceFiles}</h3>
          <ul className="divide-y divide-[#eeeae4] rounded-md border border-[#e5e1d8]">
            {current.evidenceFiles.map((file) => (
              <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 text-sm">
                <span className="min-w-0 break-words">{file.name}</span>
                {file.available ? (
                  <a href={measureEvidenceDownloadHref(projectId, file.id, frozen ? versionId : undefined)} download
                    aria-label={t.details.downloadFile(file.name)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline">
                    <Download size={14} /> {t.details.download}
                  </a>
                ) : <span className="text-xs text-[#6b6460]">{t.details.fileUnavailable}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {showReview && <MeasureReviewPanel target={{ projectId, versionId, diagramId: item.diagramId, componentId: item.componentId, measureId: item.measureId }}
        frozen={frozen} onFacts={setFacts} onStatus={onReviewStatus} />}
    </dialog>
  );
}
