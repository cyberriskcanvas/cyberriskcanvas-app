import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Measure approval',
  statuses: { none: 'Not submitted', pending: 'Awaiting approval', approved: 'Approved', 'changes-requested': 'Changes requested', stale: 'Review outdated' },
  request: 'Request approval', approve: 'Approve measure', return: 'Request changes',
  note: 'Decision note', returnHint: 'Add a reason to request changes.',
  manualProof: 'Evidence link',
  readyRule: 'Mark the measure as implemented and pass all linked tests. If there are no linked tests, attach or link evidence.',
  reviewerRule: 'An independent lead from the product team is needed to decide.',
  stale: 'The current measure or its evidence differs from the submitted version.',
  revised: 'To request approval again, update the measure or its evidence first.',
  requestedBy: (name: string) => `Requested by ${name}`,
  decidedBy: (name: string) => `Decided by ${name}`,
  earlier: 'Previous requests', more: 'Load older requests',
  loading: 'Loading approval…', saving: 'Saving approval…', saved: 'Approval updated.',
  retry: 'Try again', failed: 'The approval could not be loaded or saved.',
  invalid: 'Check the decision and the note.', unavailable: 'Approval is unavailable for this version or measure.',
  forbidden: 'Your current role or assignment does not allow this decision.',
  changed: 'The measure, evidence or request changed. Review the current details before continuing.',
  'not-ready': 'This measure is not ready for approval.',
  'no-reviewer': 'No independent product team lead is available for this request.',
};

const de: typeof en = {
  title: 'Fachliche Freigabe',
  statuses: { none: 'Nicht eingereicht', pending: 'Zur Freigabe', approved: 'Freigegeben', 'changes-requested': 'Überarbeitung nötig', stale: 'Prüfstand geändert' },
  request: 'Freigabe anfragen', approve: 'Maßnahme freigeben', return: 'Überarbeitung anfordern',
  note: 'Entscheidungsnotiz', returnHint: 'Gib eine Begründung für die Überarbeitung ein.',
  manualProof: 'Nachweislink',
  readyRule: 'Markiere die Maßnahme als umgesetzt und verifiziere alle verknüpften Tests. Sind keine Tests verknüpft, hinterlege eine Datei oder einen Nachweislink.',
  reviewerRule: 'Für die Entscheidung ist eine unabhängige Leitung des Produktteams erforderlich.',
  stale: 'Die aktuelle Maßnahme oder ihr Nachweis weicht vom eingereichten Stand ab.',
  revised: 'Aktualisiere die Maßnahme oder ihren Nachweis, um sie erneut einzureichen.',
  requestedBy: (name) => `Eingereicht von ${name}`,
  decidedBy: (name) => `Entschieden von ${name}`,
  earlier: 'Frühere Anfragen', more: 'Ältere Anfragen laden',
  loading: 'Freigabe wird geladen …', saving: 'Freigabe wird gespeichert …', saved: 'Freigabe aktualisiert.',
  retry: 'Erneut versuchen', failed: 'Die Freigabe konnte nicht geladen oder gespeichert werden.',
  invalid: 'Überprüfe die Entscheidung und die Notiz.', unavailable: 'Die Freigabe ist für diese Version oder Maßnahme nicht verfügbar.',
  forbidden: 'Deine aktuelle Rolle oder Zuweisung erlaubt diese Entscheidung nicht.',
  changed: 'Die Maßnahme, ihr Nachweis oder die Anfrage hat sich geändert. Prüfe den aktuellen Stand.',
  'not-ready': 'Die Maßnahme ist noch nicht bereit für die Freigabe.',
  'no-reviewer': 'Für diese Anfrage ist keine unabhängige Produktteam-Leitung verfügbar.',
};

export function useMeasureReviewT() {
  const language = useLanguageStore((state) => state.lang);
  return { language, t: language === 'de' ? de : en };
}
