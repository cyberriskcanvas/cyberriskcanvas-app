import { useLanguageStore } from '@/store/languageStore';

const en = {
  title: 'Review residual risk', report: 'Residual-risk reviews', loading: 'Loading review…', reload: 'Refresh review',
  request: 'Request review', approve: 'Approve', return: 'Request changes', note: 'Review comment',
  requestedBy: 'Requested by', reviewedBy: 'Reviewed by',
  noAssessor: 'Record a residual assessment with a rationale before requesting review.',
  missingEvidence: 'A linked evidence file is unavailable. Check the evidence before requesting review.',
  needsReviewer: 'A different product team lead must be available to review this assessment.',
  revise: 'Update the residual assessment or its evidence before requesting another review.',
  statuses: { none: 'No review requested', pending: 'Awaiting review', stale: 'Review outdated', approved: 'Approved', 'changes-requested': 'Changes requested' },
  errors: {
    stale: 'The assessment or review changed. Refresh and check it before continuing.',
    'not-ready': 'Check the residual assessment and evidence before continuing.',
    'no-reviewer': 'A different product team lead must be available to review this assessment.',
    forbidden: 'Only an independent product team lead can decide on this request.',
    invalid: 'Check the review details and comment.',
    missing: 'The risk is unavailable.', 'version-changed': 'The working version changed. Reload the page.',
    failed: 'The review could not be loaded or saved.',
  },
};

const de: typeof en = {
  title: 'Restrisiko prüfen', report: 'Freigaben zum Restrisiko', loading: 'Prüfung wird geladen …', reload: 'Prüfung aktualisieren',
  request: 'Prüfung anfragen', approve: 'Freigeben', return: 'Änderungen anfordern', note: 'Prüfkommentar',
  requestedBy: 'Angefragt von', reviewedBy: 'Geprüft von',
  noAssessor: 'Erfassen Sie eine begründete Restrisikobewertung, bevor Sie die Prüfung anfragen.',
  missingEvidence: 'Eine verknüpfte Nachweisdatei ist nicht verfügbar. Prüfen Sie die Nachweise vor der Anfrage.',
  needsReviewer: 'Für die Prüfung muss eine unabhängige Leitung des Produktteams verfügbar sein.',
  revise: 'Überarbeiten Sie die Restrisikobewertung oder ihre Nachweise vor einer erneuten Anfrage.',
  statuses: { none: 'Keine Prüfung angefragt', pending: 'Prüfung offen', stale: 'Prüfung veraltet', approved: 'Freigegeben', 'changes-requested': 'Änderungen angefordert' },
  errors: {
    stale: 'Bewertung oder Prüfung wurde geändert. Aktualisieren und prüfen Sie die Angaben vor dem Fortfahren.',
    'not-ready': 'Prüfen Sie die Restrisikobewertung und ihre Nachweise.',
    'no-reviewer': 'Für die Prüfung muss eine unabhängige Leitung des Produktteams verfügbar sein.',
    forbidden: 'Über diese Anfrage darf nur eine unabhängige Leitung des Produktteams entscheiden.',
    invalid: 'Prüfen Sie die Angaben und den Prüfkommentar.',
    missing: 'Das Risiko ist nicht verfügbar.', 'version-changed': 'Die Arbeitsversion wurde geändert. Laden Sie die Seite neu.',
    failed: 'Die Prüfung konnte nicht geladen oder gespeichert werden.',
  },
};

export function useResidualReviewT() {
  return useLanguageStore((state) => state.lang) === 'de' ? de : en;
}
