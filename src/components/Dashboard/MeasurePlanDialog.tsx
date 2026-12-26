'use client';

import type { ComponentProps } from 'react';
import { ModalDialog } from '@/components/ui/ModalDialog';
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

  return (
    <ModalDialog
      title={t.edit}
      subtitle={<><span className="block break-words text-sm text-[#1a1917]">{item.title}</span><span className="block break-words">{item.diagramName} · {item.componentLabel}</span></>}
      closeLabel={t.cancel}
      onClose={onClose}
      busy={saving}
      widthClass="max-h-[85dvh] max-w-2xl overflow-auto"
    >
      {error && <p role="alert" className="px-4 pt-3 text-sm text-red-700">{error}</p>}
      <MeasurePlanForm plan={item.plan} assignees={assignees} onSave={onSave} onCancel={onClose} />
    </ModalDialog>
  );
}
