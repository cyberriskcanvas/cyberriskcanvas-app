import { describe, expect, it } from 'vitest';
import { formatMeasureCsv } from '../measureCsv';
import { measureExportFilename, type MeasureExportRow } from '../measureExport';

const labels = {
  product: 'Product', version: 'Version', diagram: 'Diagram', component: 'Component', measure: 'Measure',
  owner: 'Assignee', dueDate: 'Due date', status: 'Status', verification: 'Verification',
  statuses: { open: 'Open', 'in-progress': 'In progress', mitigated: 'Implemented', 'risk-accepted': 'Risk accepted' },
  verificationStatuses: {
    'not-applicable': 'Not applicable', unlinked: 'No tests linked', pending: 'Pending verification',
    verified: 'Verified', failed: 'Failed', missing: 'Test link missing', unknown: 'Unknown',
  },
};

const row: MeasureExportRow = {
  projectName: 'Gerät, II', versionNumber: 7, diagramName: 'Architecture',
  componentLabel: 'Zone "B"', title: 'Review; then verify', owner: 'Ada\nLovelace',
  dueDate: '2027-01-03', status: 'mitigated', verification: 'failed',
};

describe('measure CSV', () => {
  it('keeps the working version, ISO date, quoting and both statuses in each row', () => {
    const csv = formatMeasureCsv([row], labels, 'en');
    expect(csv).toBe(
      '\uFEFF"Product","Version","Diagram","Component","Measure","Assignee","Due date","Status","Verification"\r\n' +
      '"Gerät, II","7","Architecture","Zone ""B""","Review; then verify","Ada\nLovelace","2027-01-03","Implemented","Failed"\r\n',
    );
  });

  it('uses the German delimiter and protects formula-like values as text', () => {
    const csv = formatMeasureCsv([{ ...row, title: '  =Plan', owner: '＠Team', dueDate: null }], labels, 'de');
    expect(csv).toContain('"Product";"Version"');
    expect(csv).toContain(`;"Zone ""B""";"'  =Plan";"'＠Team";"";`);
  });

  it('builds a portable filename from the product and version or the personal list', () => {
    expect(measureExportFilename('de', '2027-01-03', { name: '../Gerät / Baugruppe ', versionNumber: 7 }))
      .toBe('Gerät-Baugruppe-massnahmen-v7-2027-01-03.csv');
    expect(measureExportFilename('en', '2027-01-03')).toBe('my-measures-2027-01-03.csv');
    expect(measureExportFilename('en', '2027-01-03', { name: 'Appliance', versionNumber: 7, frozen: true }))
      .toBe('Appliance-measures-release-v7-2027-01-03.csv');
    expect(measureExportFilename('de', '2027-01-03', { name: 'Gerät', versionNumber: 7, frozen: true }, 'pdf'))
      .toBe('Gerät-massnahmen-freigabe-v7-2027-01-03.pdf');
  });
});
