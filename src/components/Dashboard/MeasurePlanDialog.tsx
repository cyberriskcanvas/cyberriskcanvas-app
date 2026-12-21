'use client';

import { useEffect, useId, useRef, type ComponentProps } from 'react';
import { useMeasurePlanningT } from '@/i18n/measurePlanning';
import type { MeasureWorkItem } from '@/utils/measurePlanning';
import { MeasurePlanForm } from './MeasurePlanForm';

export function MeasurePlanDialog({ item, assignees, saving, error, onSave, onClose }: {
  item: MeasureWorkItem;
  assignees: ComponentProps<typeof MeasurePlanForm>['assignees'];
  saving: boolean;
  error?: string;
  onSave: ComponentProps<typeof MeasurePlanForm>['onSave'];
  onClose: () => void;
}) {
  const { t } = useMeasurePlanningT();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  return (
    <dialog ref={dialog} onClose={onClose} onCancel={(event) => { if (saving) event.preventDefault(); }} aria-labelledby={titleId}
      className="m-auto max-h-[85dvh] w-[min(94vw,42rem)] overflow-auto rounded-xl border border-[#e5e1d8] bg-white text-[#1a1917] shadow-xl backdrop:bg-black/40">
      <div className="border-b border-[#e5e1d8] px-4 py-3">
        <h2 id={titleId} className="font-semibold">{t.edit}</h2>
        <p className="break-words text-sm">{item.title}</p>
        <p className="break-words text-xs text-[#6b6460]">{item.diagramName} · {item.componentLabel}</p>
      </div>
      {error && <p role="alert" className="px-4 pt-3 text-sm text-red-700">{error}</p>}
      <MeasurePlanForm plan={item.plan} assignees={assignees} onSave={onSave} onCancel={() => dialog.current?.close()} />
    </dialog>
  );
}
