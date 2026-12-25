import { describe, expect, it } from 'vitest';
import { verificationEnglish } from '@/i18n/verification';
import { versionComparisonEnglish } from '@/i18n/versionComparison';
import { formatVersionComparisonCsv, versionComparisonFilename, type ComparisonReport } from '../versionComparisonExport';

const report: ComparisonReport = {
  projectName: 'Gateway / EU',
  base: { number: 2, label: 'Previous', status: 'frozen' },
  target: { number: 3, label: '', status: 'active' },
  comparedAt: new Date('2027-01-15T13:30:00Z'),
  filters: { category: '', kind: 'modified', query: 'gateway' },
  comparison: {
    missingArchitecture: false, missingCi: { base: false, target: false }, review: [],
    sbomBaseOnly: [], sbomTargetOnly: [], sbomCompared: false,
    changes: [{
      id: 'm', category: 'measures', kind: 'modified', label: 'Gateway review', location: 'West plant',
      fields: [
        { name: 'owner', before: '', after: 'Nina "Ops", West' },
        { name: 'description', before: 'Old value', after: 'New value…', truncated: true },
      ],
    }, {
      id: 't', category: 'tests', kind: 'modified', label: 'Other test',
      fields: [{ name: 'status', before: 'untested', after: 'passed' }],
    }, {
      id: 'n', category: 'measures', kind: 'added', label: 'New gateway checklist', fields: [],
    }],
  },
};

function csv(input: ComparisonReport = report) {
  return formatVersionComparisonCsv(input, 'en', versionComparisonEnglish, verificationEnglish);
}

describe('version comparison CSV', () => {
  it('exports one row per matching field with both versions and marks previews', () => {
    const [header, owner, description, end] = csv().split('\r\n');
    expect(header).toBe('\uFEFF"Product","Base version","Target version","Compared at (UTC)","Category","Change","Name","Location","Field","Before","After","Value shortened"');
    const common = '"Gateway / EU","v2 · Previous · Frozen","v3 · Working version","2027-01-15T13:30:00.000Z","Measures","Changed","Gateway review","West plant",';
    expect(owner).toBe(common + '"Owner","","Nina ""Ops"", West","No"');
    expect(description).toBe(common + '"Description","Old value","New value…","Yes"');
    expect(end).toBe('');
  });

  it('keeps additions visible even when their comparison has no fields', () => {
    const contents = csv({ ...report, filters: { category: 'measures', kind: 'added', query: '' } });
    expect(contents).toContain('"Measures","Added","New gateway checklist","","","","","No"\r\n');
    expect(contents).not.toContain('Gateway review');
  });

  it('uses the comparison date and keeps existing PDF filenames', () => {
    expect(versionComparisonFilename(report, 'de', 'csv')).toBe('Gateway-EU-versionsvergleich-v2-v3-2027-01-15.csv');
    expect(versionComparisonFilename(report, 'en', 'pdf')).toBe('Gateway-EU-version-comparison-v2-v3-2027-01-15.pdf');
  });
});
