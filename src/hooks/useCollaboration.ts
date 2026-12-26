import { useEffect, useRef, useCallback } from 'react';
import { useSession } from 'next-auth/react';
import { useReactFlow } from '@xyflow/react';
import { connectSocket, getSocket } from '@/services/socket';
import { useDiagramStore } from '@/store/diagramStore';
import type { CollabUser, DiagramNode, DiagramEdge, IecConduitAssessment, Measure, NodeData, Risk, SecurityTest } from '@/types';
import type { MeasurePlanningState } from '@/utils/measurePlanning';
import type { ImportedRiskChange } from '@/utils/riskSpreadsheet';
import type { RiskPlanningUpdate } from '@/utils/bulkRiskPlanning';
import { preserveTraceabilityState } from '@/utils/measureVerification';
import { preserveRiskEdits } from '@/utils/riskAssessment';
import { preserveThreatReviews, type ThreatReviewChange } from '@/utils/threatSuggestionReview';
import { preserveIecConduits } from '@/utils/iecConduits';
import { preserveCanvasLibraryUpdates, preserveLibraryUpdates } from '@/utils/componentLibraryUpdates';

const CURSOR_THROTTLE_MS = 50;

export function useCollaboration(diagramId: string | null) {
  const { data: session } = useSession();
  const { addCollaborator, removeCollaborator, setCollaborators, updateCursor, setNodes, setEdges, replaceRisk, applyRiskPlans, applyRiskImport, applyThreatReview, setMeasureLinks, setMeasurePlan, updateNodeData, updateEdgeData } =
    useDiagramStore();
  const { screenToFlowPosition } = useReactFlow();
  const lastCursorEmit = useRef(0);

  useEffect(() => {
    if (!diagramId || !session?.user?.id) return;

    const socket = connectSocket();

    // userId / username / color are verified server-side from the session cookie;
    // the server ignores any identity values the client might send.
    socket.emit('join-diagram', { diagramId });

    socket.on('diagram-state', ({ collaborators }: { collaborators: CollabUser[] }) => {
      setCollaborators(collaborators);
    });

    socket.on('user-joined', (user: CollabUser) => {
      addCollaborator(user);
    });

    socket.on('user-left', ({ userId }: { userId: string }) => {
      removeCollaborator(userId);
    });

    socket.on('cursor-update', (data: { userId: string; username: string; color: string; x: number; y: number }) => {
      updateCursor(data);
    });

    socket.on('nodes-changed', ({ nodes }: { nodes: DiagramNode[] }) => {
      const current = useDiagramStore.getState();
      if (current.diagramId === diagramId) {
        const reviewed = preserveThreatReviews(preserveCanvasLibraryUpdates(nodes, current.nodes), current.nodes);
        setNodes(preserveTraceabilityState(preserveRiskEdits(reviewed, current.nodes), current.nodes));
      }
    });

    socket.on('component-library-updated', ({ componentId, additions }: { componentId: string; additions: Partial<NodeData> }) => {
      const current = useDiagramStore.getState();
      if (current.diagramId !== diagramId) return;
      const node = current.nodes.find(({ id }) => id === componentId);
      if (!node) return;
      const data = preserveLibraryUpdates(node.data, additions);
      if (data !== node.data) updateNodeData(componentId, data);
    });

    socket.on('edges-changed', ({ edges }: { edges: DiagramEdge[] }) => {
      const current = useDiagramStore.getState();
      if (current.diagramId === diagramId) setEdges(preserveIecConduits(edges, current.edges));
    });

    socket.on('iec-conduit-saved', ({ edgeId, assessment }: { edgeId: string; assessment: IecConduitAssessment }) => {
      const current = useDiagramStore.getState();
      if (current.diagramId !== diagramId) return;
      const edge = current.edges.find(({ id }) => id === edgeId);
      if (edge && (edge.data?.iecConduit?.revision ?? 0) < assessment.revision) updateEdgeData(edgeId, { iecConduit: assessment });
    });

    socket.on('risk-saved', ({ componentId, risk, measure }: { componentId: string; risk: Risk; measure?: Measure }) => {
      if (useDiagramStore.getState().diagramId === diagramId) replaceRisk(componentId, risk, measure);
    });

    socket.on('risk-plans-saved', ({ updates }: { updates: RiskPlanningUpdate[] }) => {
      if (useDiagramStore.getState().diagramId === diagramId) applyRiskPlans(updates);
    });

    socket.on('risks-imported', ({ changes }: { changes: ImportedRiskChange[] }) => {
      if (useDiagramStore.getState().diagramId === diagramId) applyRiskImport(changes);
    });

    socket.on('threat-reviewed', ({ componentId, change }: { componentId: string; change: ThreatReviewChange }) => {
      if (useDiagramStore.getState().diagramId === diagramId) applyThreatReview(componentId, change);
    });

    socket.on('measure-links-saved', ({ componentId, measureId, testIds, requirementIds }: {
      componentId: string; measureId: string; testIds: string[]; requirementIds: string[];
    }) => {
      if (useDiagramStore.getState().diagramId === diagramId) setMeasureLinks(componentId, measureId, testIds, requirementIds);
    });

    socket.on('security-tests-saved', ({ componentId, tests }: { componentId: string; tests: SecurityTest[] }) => {
      if (useDiagramStore.getState().diagramId === diagramId) updateNodeData(componentId, { securityTests: tests });
    });

    socket.on('sbom-links-saved', ({ componentId, keys }: { componentId: string; keys: string[] }) => {
      if (useDiagramStore.getState().diagramId === diagramId) updateNodeData(componentId, { sbomComponentKeys: keys });
    });

    socket.on('measure-plan-saved', ({ componentId, measureId, plan }: {
      componentId: string; measureId: string; plan: MeasurePlanningState;
    }) => {
      if (useDiagramStore.getState().diagramId === diagramId) setMeasurePlan(componentId, measureId, plan);
    });

    return () => {
      socket.emit('leave-diagram', { diagramId });
      socket.off('diagram-state');
      socket.off('user-joined');
      socket.off('user-left');
      socket.off('cursor-update');
      socket.off('nodes-changed');
      socket.off('component-library-updated');
      socket.off('edges-changed');
      socket.off('iec-conduit-saved');
      socket.off('risk-saved');
      socket.off('risk-plans-saved');
      socket.off('risks-imported');
      socket.off('threat-reviewed');
      socket.off('measure-links-saved');
      socket.off('security-tests-saved');
      socket.off('sbom-links-saved');
      socket.off('measure-plan-saved');
    };
  }, [diagramId, session?.user?.id, addCollaborator, removeCollaborator, setCollaborators, updateCursor,
    setNodes, setEdges, replaceRisk, applyRiskPlans, applyRiskImport, applyThreatReview, setMeasureLinks, setMeasurePlan, updateNodeData, updateEdgeData]);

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
