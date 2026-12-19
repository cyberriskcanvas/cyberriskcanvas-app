import type { Lang } from '@/store/languageStore';
import type { MeasureWorkItem, PersonalMeasure } from './measurePlanning';

export type MeasureExportRow = Pick<PersonalMeasure, 'projectName' | 'versionNumber' | 'diagramName' | 'componentLabel' |
  'title' | 'owner' | 'dueDate' | 'status' | 'verification'>;

export function measureExportRow(item: MeasureWorkItem, projectName: string, versionNumber: number): MeasureExportRow {
  const { diagramName, componentLabel, title, plan, verification } = item;
  return {
    projectName, versionNumber, diagramName, componentLabel, title, verification,
    owner: plan.owner, dueDate: plan.dueDate, status: plan.riskAccepted ? 'risk-accepted' : plan.status,
  };
}

export function measureExportFilename(
  language: Lang,
  day: string,
  product?: { name: string; versionNumber: number; frozen?: boolean },
  format: 'csv' | 'pdf' | 'zip' = 'csv',
) {
  if (!product) return `${language === 'de' ? 'meine-massnahmen' : 'my-measures'}-${day}.${format}`;
  const slug = product.name.normalize('NFC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 72);
  const label = language === 'de' ? 'massnahmen' : 'measures';
  const release = product.frozen ? (language === 'de' ? '-freigabe' : '-release') : '';
  return `${slug || 'product'}-${label}${release}-v${product.versionNumber}-${day}.${format}`;
}
