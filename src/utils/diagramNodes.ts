import type { DiagramNode } from '@/types';
import { preserveCanvasLibraryUpdates } from './componentLibraryUpdates';
import { preserveTraceabilityState } from './measureVerification';
import { preserveRiskEdits } from './riskAssessment';
import { preserveThreatReviews } from './threatSuggestionReview';

export function isComponentNode(node: Pick<DiagramNode, 'type'>): boolean {
  return node.type !== 'boundary' && node.type !== 'note';
}

export function iterDiagramComponents<T extends { nodes: unknown }>(diagrams: readonly T[]) {
  return diagrams.flatMap((diagram) => (
    Array.isArray(diagram.nodes)
      ? (diagram.nodes as DiagramNode[]).flatMap((node) => (
          isComponentNode(node)
            ? [{ diagram, node, label: String(node.data?.label || node.id) }]
            : []
        ))
      : []
  ));
}

/** Shared preservation chain for canvas autosaves and incoming collaboration node snapshots. */
export function preserveDiagramNodeEdits(incoming: DiagramNode[], saved: DiagramNode[]): DiagramNode[] {
  const reviewed = preserveThreatReviews(preserveCanvasLibraryUpdates(incoming, saved), saved);
  return preserveTraceabilityState(preserveRiskEdits(reviewed, saved), saved);
}
