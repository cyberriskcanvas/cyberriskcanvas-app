'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { ModalDialog } from '@/components/ui/ModalDialog';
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
  const [facts, setFacts] = useState<MeasureReviewState['facts'] | null>(null);

  const current = facts ?? item;
  const waitingForImplementation = current.verification === 'pending' &&
    current.verificationTests.every((test) => test.status === 'passed');
  const showReview = item.plan.status === 'mitigated' && !item.plan.riskAccepted ||
    (item.reviewStatus && item.reviewStatus !== 'none');

  return (
    <ModalDialog
      title={t.details.heading}
      subtitle={<><span className="block break-words text-sm font-medium text-[#1a1917]">{current.title}</span><span className="block break-words">{item.diagramName} · {item.componentLabel}</span><span className="block break-words">{versionLabel}</span></>}
      closeLabel={t.details.close}
      onClose={onClose}
      widthClass="max-h-[85dvh] max-w-2xl overflow-auto"
    >
      <div className="p-4 sm:p-5">
        <dl className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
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
      </div>
    </ModalDialog>
  );
}
