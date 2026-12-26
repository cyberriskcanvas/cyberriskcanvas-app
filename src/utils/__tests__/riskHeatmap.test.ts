import { expect, it } from 'vitest';
import type { Risk } from '@/types';
import { riskHeatmapCell, riskHeatmapGroups } from '../riskHeatmap';

const initial = { id: 'one', likelihood: 5, impact: 4 } as const;
const planned = { id: 'two', likelihood: 2, impact: 3, targetRisk: { likelihood: 2, impact: 2, rationale: '' } } as const;
const evaluated = { id: 'three', likelihood: 2, impact: 3,
  targetRisk: { likelihood: 2, impact: 2, rationale: '' },
  residualRisk: { likelihood: 1, impact: 4, rationale: 'Check passed', assessedBy: 'Sam', assessedAt: '2027-01-01' },
} as const;

it('uses each stage rating and leaves absent or invalid ratings out of its cells', () => {
  const unknown = { id: 'legacy', likelihood: 0 as Risk['likelihood'], impact: 2 as const };
  const rows = [initial, planned, evaluated, unknown];
  const original = riskHeatmapGroups(rows, 'original');
  const target = riskHeatmapGroups(rows, 'target');
  const residual = riskHeatmapGroups(rows, 'residual');
  expect(original).toMatchObject({ rated: 3, missing: 1 });
  expect(original.cells.get(riskHeatmapCell(2, 3))).toEqual([planned, evaluated]);
  expect(target).toMatchObject({ rated: 2, missing: 2 });
  expect(target.cells.get(riskHeatmapCell(2, 2))).toEqual([planned, evaluated]);
  expect(residual).toMatchObject({ rated: 1, missing: 3 });
  expect(residual.cells.get(riskHeatmapCell(1, 4))).toEqual([evaluated]);
  expect(residual.cells.has(riskHeatmapCell(2, 2))).toBe(false);
});
