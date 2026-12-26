import { useEffect, useRef, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useReactFlow } from '@xyflow/react';
import { connectSocket, getSocket } from '@/services/socket';
import { useDiagramStore } from '@/store/diagramStore';
import type { CollabUser, DiagramNode, DiagramEdge, IecConduitAssessment, Measure, NodeData, Risk, SecurityTest } from '@/types';
import type { MeasurePlanningState } from '@/utils/measurePlanning';
import type { ImportedRiskChange } from '@/utils/riskSpreadsheet';
import type { RiskPlanningUpdate } from '@/utils/bulkRiskPlanning';
import { preserveDiagramNodeEdits } from '@/utils/diagramNodes';
import type { ThreatReviewChange } from '@/utils/threatSuggestionReview';
import { preserveIecConduits } from '@/utils/iecConduits';

const CURSOR_THROTTLE_MS = 50;

export function useCollaboration(diagramId: string | null) {
  const { data: session } = useSession();
  const { screenToFlowPosition } = useReactFlow();
  const lastCursorEmit = useRef(0);

  useEffect(() => {
    if (!diagramId || !session?.user?.id) return;

    const socket = connectSocket();
    const cleanups: Array<() => void> = [];
    const on = <T,>(event: string, listener: (payload: T) => void) => {
      socket.on(event, listener);
      cleanups.push(() => socket.off(event, listener));
    };
    const onDiagram = <T,>(event: string, listener: (payload: T, store: ReturnType<typeof useDiagramStore.getState>) => void) => {
      on<T>(event, (payload) => {
        const store = useDiagramStore.getState();
        if (store.diagramId === diagramId) listener(payload, store);
      });
    };

    // userId / username / color are verified server-side from the session cookie;
    // the server ignores any identity values the client might send.
    socket.emit('join-diagram', { diagramId });

    on<{ collaborators: CollabUser[] }>('diagram-state', ({ collaborators }) => useDiagramStore.getState().setCollaborators(collaborators));
    on<CollabUser>('user-joined', (user) => useDiagramStore.getState().addCollaborator(user));
    on<{ userId: string }>('user-left', ({ userId }) => useDiagramStore.getState().removeCollaborator(userId));
    on<{ userId: string; username: string; color: string; x: number; y: number }>('cursor-update', (data) => useDiagramStore.getState().updateCursor(data));

    onDiagram<{ nodes: DiagramNode[] }>('nodes-changed', ({ nodes }, store) => {
      store.setNodes(preserveDiagramNodeEdits(nodes, store.nodes));
    });
    onDiagram<{ componentId: string; additions: Partial<NodeData> }>('component-library-updated', ({ componentId, additions }, store) => {
      store.applyLibraryUpdate(componentId, additions);
    });
    onDiagram<{ edges: DiagramEdge[] }>('edges-changed', ({ edges }, store) => {
      store.setEdges(preserveIecConduits(edges, store.edges));
    });
    onDiagram<{ edgeId: string; assessment: IecConduitAssessment }>('iec-conduit-saved', ({ edgeId, assessment }, store) => {
      const edge = store.edges.find(({ id }) => id === edgeId);
      if (edge && (edge.data?.iecConduit?.revision ?? 0) < assessment.revision) store.updateEdgeData(edgeId, { iecConduit: assessment });
    });
    onDiagram<{ componentId: string; risk: Risk; measure?: Measure }>('risk-saved', ({ componentId, risk, measure }, store) => {
      store.replaceRisk(componentId, risk, measure);
    });
    onDiagram<{ updates: RiskPlanningUpdate[] }>('risk-plans-saved', ({ updates }, store) => {
      store.applyRiskPlans(updates);
    });
    onDiagram<{ changes: ImportedRiskChange[] }>('risks-imported', ({ changes }, store) => {
      store.applyRiskImport(changes);
    });
    onDiagram<{ componentId: string; change: ThreatReviewChange }>('threat-reviewed', ({ componentId, change }, store) => {
      store.applyThreatReview(componentId, change);
    });
    onDiagram<{ componentId: string; measureId: string; testIds: string[]; requirementIds: string[] }>('measure-links-saved',
      ({ componentId, measureId, testIds, requirementIds }, store) => store.setMeasureLinks(componentId, measureId, testIds, requirementIds));
    onDiagram<{ componentId: string; tests: SecurityTest[] }>('security-tests-saved', ({ componentId, tests }, store) => {
      store.updateNodeData(componentId, { securityTests: tests });
    });
    onDiagram<{ componentId: string; keys: string[] }>('sbom-links-saved', ({ componentId, keys }, store) => {
      store.updateNodeData(componentId, { sbomComponentKeys: keys });
    });
    onDiagram<{ componentId: string; measureId: string; plan: MeasurePlanningState }>('measure-plan-saved', ({ componentId, measureId, plan }, store) => {
      store.setMeasurePlan(componentId, measureId, plan);
    });

    return () => {
      socket.emit('leave-diagram', { diagramId });
      for (const cleanup of cleanups) cleanup();
    };
  }, [diagramId, session?.user?.id]);

  const emitCursor = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!diagramId) return;
      const now = Date.now();
      if (now - lastCursorEmit.current < CURSOR_THROTTLE_MS) return;
      lastCursorEmit.current = now;

      const rect = e.currentTarget.getBoundingClientRect();
      const flowPos = screenToFlowPosition({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
      getSocket().emit('cursor-move', { ...flowPos });
    },
    [diagramId, screenToFlowPosition],
  );

  const broadcastNodes = useCallback(
    (nodes: DiagramNode[]) => {
      if (!diagramId) return;
      getSocket().emit('nodes-changed', { nodes });
    },
    [diagramId],
  );

  const broadcastEdges = useCallback(
    (edges: DiagramEdge[]) => {
      if (!diagramId) return;
      getSocket().emit('edges-changed', { edges });
    },
    [diagramId],
  );

  return { emitCursor, broadcastNodes, broadcastEdges };
}
