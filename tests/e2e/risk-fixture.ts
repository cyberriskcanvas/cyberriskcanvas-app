import type { DiagramNode } from '@/types';

export const gatewayNode: DiagramNode = {
  id: 'gateway',
  type: 'software',
  position: { x: 100, y: 120 },
  data: { label: 'Customer Gateway', componentType: 'application' },
};

export const gatewayRiskNodes: DiagramNode[] = [{
  ...gatewayNode,
  data: {
    ...gatewayNode.data,
    threats: [{ id: 'threat', name: 'Incorrect access decision', stride: 'S' }],
    risks: [{ id: 'risk', threatId: 'threat', likelihood: 4, impact: 4, level: 'high', status: 'open' }],
  },
}];
