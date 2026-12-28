import { create } from 'zustand';
import { applyNodeChanges, applyEdgeChanges, type NodeChange, type EdgeChange, type Viewport } from '@xyflow/react';
import type { DiagramNode, DiagramEdge, CollabUser, CollabCursor, NodeData, EdgeData, Risk, Measure } from '@/types';
import { readMeasurePlanning, type MeasurePlanningState } from '@/utils/measurePlanning';
import { applyRiskPlanningUpdates, type RiskPlanningUpdate } from '@/utils/bulkRiskPlanning';
import { applyImportedRisks, type ImportedRiskChange } from '@/utils/riskSpreadsheet';
import { preserveScopedRisk } from '@/utils/riskAssessment';
import { preserveLibraryUpdates } from '@/utils/componentLibraryUpdates';
import { applyThreatReview, type ThreatReviewChange } from '@/utils/threatSuggestionReview';

function mapNodeData(nodes: DiagramNode[], id: string, transform: (data: NodeData) => NodeData): DiagramNode[] {
  return nodes.map((node) => {
    if (node.id !== id) return node;
    const data = transform(node.data);
    return data === node.data ? node : { ...node, data };
  });
}

interface DiagramStore {
  diagramId: string | null;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  viewport: Viewport;
  collaborators: Map<string, CollabUser>;
  cursors: Map<string, CollabCursor>;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  isDetailPanelOpen: boolean;
  /** One-shot request for the detail panel to open a specific tab (set by the task view). */
  detailTab: string | null;
  focusedMeasureId: string | null;
  pendingMeasureEdit: symbol | null;

  setDiagramId: (id: string) => void;
  setNodes: (nodes: DiagramNode[]) => void;
  setEdges: (edges: DiagramEdge[]) => void;
  setViewport: (viewport: Viewport) => void;
  onNodesChange: (changes: NodeChange<DiagramNode>[]) => void;
  onEdgesChange: (changes: EdgeChange<DiagramEdge>[]) => void;
  addNode: (node: DiagramNode) => void;
  updateNodeData: (id: string, data: Partial<NodeData>, options?: { measureEdit?: boolean }) => void;
  applyLibraryUpdate: (componentId: string, additions: Partial<NodeData>) => void;
  replaceRisk: (componentId: string, risk: Risk, measure?: Measure) => void;
  applyRiskPlans: (updates: RiskPlanningUpdate[]) => void;
  applyRiskImport: (changes: ImportedRiskChange[]) => void;
  applyThreatReview: (componentId: string, change: ThreatReviewChange) => void;
  setMeasureLinks: (componentId: string, measureId: string, testIds: string[], requirementIds: string[]) => void;
  setMeasurePlan: (componentId: string, measureId: string, plan: MeasurePlanningState) => void;
  updateEdgeData: (id: string, patch: Partial<EdgeData> & { label?: string }) => void;
  duplicateNode: (id: string) => void;
  deleteNode: (id: string) => void;
  reparentNode: (id: string, parentId: string | null, position: { x: number; y: number }) => void;
  bringToFront: (id: string) => void;
  sendToBack: (id: string) => void;
  bringForward: (id: string) => void;
  sendBackward: (id: string) => void;

  addCollaborator: (user: CollabUser) => void;
  removeCollaborator: (userId: string) => void;
  setCollaborators: (users: CollabUser[]) => void;
  updateCursor: (cursor: CollabCursor) => void;

  selectNode: (id: string | null) => void;
  selectEdge: (id: string | null) => void;
  closeDetailPanel: () => void;
  openNodeTab: (id: string, tab: string, measureId?: string | null) => void;
  clearDetailTab: () => void;
}

export const useDiagramStore = create<DiagramStore>((set) => ({
  diagramId: null,
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  collaborators: new Map(),
  cursors: new Map(),
  selectedNodeId: null,
  detailTab: null,
  focusedMeasureId: null,
  pendingMeasureEdit: null,
  selectedEdgeId: null,
  isDetailPanelOpen: false,

  setDiagramId: (id) => set((state) => state.diagramId === id ? state : {
    diagramId: id, focusedMeasureId: null, pendingMeasureEdit: null,
  }),
  setNodes: (nodes) => set({ nodes }),
  setEdges: (edges) => set({ edges }),
  setViewport: (viewport) => set({ viewport }),

  onNodesChange: (changes) =>
    set((state) => ({
      nodes: applyNodeChanges(changes, state.nodes) as DiagramNode[],
    })),

  onEdgesChange: (changes) =>
    set((state) => ({
      edges: applyEdgeChanges(changes, state.edges) as DiagramEdge[],
    })),

  addNode: (node) => set((state) => ({ nodes: [...state.nodes, node] })),

  updateNodeData: (id, data, { measureEdit = false } = {}) =>
    set((state) => ({
      nodes: mapNodeData(state.nodes, id, (current) => ({ ...current, ...data })),
      pendingMeasureEdit: measureEdit ? Symbol() : state.pendingMeasureEdit,
    })),

  applyLibraryUpdate: (componentId, additions) =>
    set((state) => ({
      nodes: mapNodeData(state.nodes, componentId, (current) => preserveLibraryUpdates(current, additions)),
    })),

  replaceRisk: (componentId, risk, measure) =>
    set((state) => ({
      nodes: mapNodeData(state.nodes, componentId, (data) => {
        const risks = data.risks?.map((entry) => entry.id === risk.id ? preserveScopedRisk(risk, entry) : entry);
        const measures = data.measures ?? [];
        return {
          ...data, risks,
          ...(measure && !measures.some(({ id }) => id === measure.id) && {
            measures: [...measures, measure],
            riskMeasureRevision: Math.max(data.riskMeasureRevision ?? 0, measure.riskCreationRevision ?? 0),
          }),
        };
      }),
    })),

  applyRiskPlans: (updates) => set((state) => ({ nodes: applyRiskPlanningUpdates(state.nodes, updates) })),

  applyRiskImport: (changes) => set((state) => ({ nodes: applyImportedRisks(state.nodes, changes) })),

  applyThreatReview: (componentId, change) =>
    set((state) => ({
      nodes: mapNodeData(state.nodes, componentId, (data) => applyThreatReview(data, change)),
    })),

  setMeasureLinks: (componentId, measureId, testIds, requirementIds) =>
    set((state) => ({
      nodes: mapNodeData(state.nodes, componentId, (data) => {
        if (!data.measures?.some((measure) => measure.id === measureId)) return data;
        const measures = data.measures.map((measure) =>
          measure.id === measureId ? { ...measure, securityTestIds: testIds, securityRequirementIds: requirementIds } : measure,
        );
        return { ...data, measures };
      }),
    })),

  setMeasurePlan: (componentId, measureId, plan) =>
    set((state) => ({
      nodes: mapNodeData(state.nodes, componentId, (data) => {
        if (!data.measures?.some((measure) => measure.id === measureId && (measure.planningRevision ?? 0) <= plan.revision)) return data;
        const measures = data.measures.map((measure) => measure.id === measureId && (measure.planningRevision ?? 0) <= plan.revision ? {
          ...measure, owner: plan.owner || undefined, ownerUserId: plan.ownerUserId ?? undefined,
          deputy: plan.deputy ?? undefined,
          dueDate: plan.dueDate ?? undefined, planningRevision: plan.revision,
          status: readMeasurePlanning(measure).riskAccepted === plan.riskAccepted ? plan.status : measure.status,
        } : measure);
        return { ...data, measures };
      }),
    })),

  updateEdgeData: (id, patch) =>
    set((state) => ({
      edges: state.edges.map((e) => {
        if (e.id !== id) return e;
        const { label, ...dataPatch } = patch;
        return {
          ...e,
          ...(label !== undefined ? { label } : {}),
          data: { ...e.data, ...dataPatch },
        };
      }),
    })),

  duplicateNode: (id) =>
    set((state) => {
      const src = state.nodes.find((n) => n.id === id);
      if (!src) return {};
      const copy: DiagramNode = {
        ...src,
        id: crypto.randomUUID(),
        position: { x: src.position.x + 32, y: src.position.y + 32 },
        selected: false,
      };
      return { nodes: [...state.nodes, copy] };
    }),

  deleteNode: (id) =>
    set((state) => {
      const nodeToDelete = state.nodes.find((n) => n.id === id);
      return {
        nodes: state.nodes
          .map((n) => {
            if (n.parentId !== id) return n;
            // detach children: convert relative position to absolute
            return {
              ...n,
              parentId: undefined,
              position: {
                x: n.position.x + (nodeToDelete?.position.x ?? 0),
                y: n.position.y + (nodeToDelete?.position.y ?? 0),
              },
            };
          })
          .filter((n) => n.id !== id),
        edges: state.edges.filter((e) => e.source !== id && e.target !== id),
        selectedNodeId: state.selectedNodeId === id ? null : state.selectedNodeId,
        selectedEdgeId: null,
        isDetailPanelOpen: state.selectedNodeId === id ? false : state.isDetailPanelOpen,
      };
    }),

  reparentNode: (id, parentId, position) =>
    set((state) => ({
      nodes: state.nodes.map((n) =>
        n.id === id ? { ...n, parentId: parentId ?? undefined, position } : n,
      ),
    })),

  bringToFront: (id) =>
    set((state) => {
      const maxZ = Math.max(0, ...state.nodes.map((n) => (n.zIndex ?? 0)));
      return {
        nodes: state.nodes.map((n) => n.id === id ? { ...n, zIndex: maxZ + 1 } : n),
      };
    }),

  sendToBack: (id) =>
    set((state) => {
      const minZ = Math.min(0, ...state.nodes.map((n) => (n.zIndex ?? 0)));
      return {
        nodes: state.nodes.map((n) => n.id === id ? { ...n, zIndex: minZ - 1 } : n),
      };
    }),

  bringForward: (id) =>
    set((state) => ({
      nodes: state.nodes.map((n) => n.id === id ? { ...n, zIndex: (n.zIndex ?? 0) + 1 } : n),
    })),

  sendBackward: (id) =>
    set((state) => ({
      nodes: state.nodes.map((n) => n.id === id ? { ...n, zIndex: (n.zIndex ?? 0) - 1 } : n),
    })),

  addCollaborator: (user) =>
    set((state) => {
      const next = new Map(state.collaborators);
      next.set(user.userId, user);
      return { collaborators: next };
    }),

  removeCollaborator: (userId) =>
    set((state) => {
      const collaborators = new Map(state.collaborators);
      const cursors = new Map(state.cursors);
      collaborators.delete(userId);
      cursors.delete(userId);
      return { collaborators, cursors };
    }),

  setCollaborators: (users) =>
    set({ collaborators: new Map(users.map((u) => [u.userId, u])) }),

  updateCursor: (cursor) =>
    set((state) => {
      const next = new Map(state.cursors);
      next.set(cursor.userId, cursor);
      return { cursors: next };
    }),

  selectNode: (id) => set({ selectedNodeId: id, selectedEdgeId: null, isDetailPanelOpen: id !== null, focusedMeasureId: null }),
  selectEdge: (id) => set({ selectedEdgeId: id, selectedNodeId: null, isDetailPanelOpen: id !== null, focusedMeasureId: null }),
  openNodeTab: (id, tab, measureId = null) => set({
    selectedNodeId: id, selectedEdgeId: null, isDetailPanelOpen: true, detailTab: tab, focusedMeasureId: measureId,
  }),
  clearDetailTab: () => set({ detailTab: null }),
  closeDetailPanel: () => set({ isDetailPanelOpen: false, selectedNodeId: null, selectedEdgeId: null, focusedMeasureId: null }),
}));
