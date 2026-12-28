import { saveDiagram } from '@/actions/diagrams';
import { useDiagramStore } from '@/store/diagramStore';

export async function saveCanvasDiagram(diagramId: string) {
  const { diagramId: openDiagram, nodes, edges, viewport, pendingMeasureEdit } = useDiagramStore.getState();
  if (openDiagram !== diagramId) return;

  await saveDiagram(diagramId, { nodes, edges, viewport }, { canvasAutosave: true });

  if (pendingMeasureEdit) {
    // Saving an earlier snapshot must leave any later edit pending.
    useDiagramStore.setState((current) =>
      current.diagramId === diagramId && current.pendingMeasureEdit === pendingMeasureEdit
        ? { pendingMeasureEdit: null } : current);
  }
}
