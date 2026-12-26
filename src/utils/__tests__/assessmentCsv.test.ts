import { describe, expect, it } from 'vitest';
import { assessmentCsvFilename, formatAssessmentCsv } from '../assessmentCsv';

const context = { productName: 'Gateway', diagramName: 'Control / Märkte', versionNumber: 4 };
const labels = { product: 'Product', diagram: 'Diagram', version: 'Version', component: 'Component', columns: ['Measure', 'Owner'] };
const rows = [
  { id: 'm2', componentId: 'frontend', componentLabel: 'Web, EU', cells: ['Review "mode"', '+49 123'] },
  { id: 'm1', componentId: 'backend', componentLabel: 'Service', cells: ['Log access', 'Nina'] },
];

describe('assessment CSV', () => {
  it('exports the supplied rows in their order with product, diagram and version context', () => {
    expect(formatAssessmentCsv(rows, context, labels, 'en')).toBe(
      '\uFEFF"Product","Diagram","Version","Component","Measure","Owner"\r\n' +
      '"Gateway","Control / Märkte","4","Web, EU","Review ""mode""","\'+49 123"\r\n' +
      '"Gateway","Control / Märkte","4","Service","Log access","Nina"\r\n',
    );
    expect(formatAssessmentCsv(rows.slice(1), context, labels, 'de')).toBe(
      '\uFEFF"Product";"Diagram";"Version";"Component";"Measure";"Owner"\r\n' +
      '"Gateway";"Control / Märkte";"4";"Service";"Log access";"Nina"\r\n',
    );
  });

  it('names the exported diagram, table and version', () => {
    expect(assessmentCsvFilename(context, 'Maßnahmen', '2027-01-15')).toBe('Control-Märkte-Maßnahmen-v4-2027-01-15.csv');
    expect(assessmentCsvFilename({ ...context, versionNumber: null }, 'Risks', '2027-01-15'))
      .toBe('Control-Märkte-Risks-2027-01-15.csv');
  });
});
