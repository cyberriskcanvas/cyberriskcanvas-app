'use client';

import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { formatVerificationTest, useVerificationT } from '@/i18n/verification';
import type { MeasureWorkItem } from '@/utils/measurePlanning';

export function MeasureVerificationDialog({ item, versionLabel, onClose }: {
  item: MeasureWorkItem;
  versionLabel: string;
  onClose: () => void;
}) {
  const t = useVerificationT();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  const waitingForImplementation = item.verification === 'pending' &&
    item.verificationTests.every((test) => test.status === 'passed');

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby={titleId}
      className="m-auto max-h-[85dvh] w-[min(94vw,42rem)] overflow-auto rounded-xl border border-[#e5e1d8] bg-white p-4 text-[#1a1917] shadow-xl backdrop:bg-black/40 sm:p-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold">{t.details.title}</h2>
          <p className="break-words text-sm font-medium">{item.title}</p>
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
        <dd>{t.statuses[item.verification]}</dd>
      </dl>
      {waitingForImplementation && <p className="mt-1 text-sm text-[#6b6460]">{t.details.implementationPending}</p>}
      <div className="mt-3 overflow-x-auto rounded-md border border-[#e5e1d8]">
        <table className="w-full text-left text-sm">
          <thead className="bg-[#f4f1ec] text-xs text-[#6b6460]"><tr>
            {[t.details.test, t.details.source, t.details.requirement, t.details.result]
              .map((label) => <th key={label} scope="col" className="px-2.5 py-2">{label}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-[#eeeae4]">
            {item.verificationTests.map((test) => {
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
    </dialog>
  );
}
