import type { Node, Edge, Viewport } from '@xyflow/react';
import type { SLLevel } from '@/data/iec62443';

// ─── Component Catalogue ─────────────────────────────────────────────────────

export type HardwareComponentType =
  | 'ecu' | 'sensor' | 'actuator' | 'gateway' | 'hsm' | 'obd' | 'telematics'
  | 'plc' | 'hmi' | 'historian' | 'rtu'
  | 'custom';

export type SoftwareComponentType =
  | 'os' | 'firmware' | 'application' | 'library' | 'network_service' | 'bootloader' | 'custom';

export type BoundaryType = 'trust-zone' | 'network-segment' | 'physical-zone' | 'logical-zone' | 'cloud-zone';

// ─── Assessment Data ──────────────────────────────────────────────────────────

export type AssetCategory = 'financial' | 'operational' | 'privacy' | 'safety' | 'other' | 'data' | 'functional' | 'security';

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory;
  description?: string;
  // BSI TR-03183-1 fields
  bsiCode?: string;
  confidentiality?: 1 | 2 | 3 | 4 | 5;
  integrity?: 1 | 2 | 3 | 4 | 5;
  availability?: 1 | 2 | 3 | 4 | 5;
  amplifier?: number;
  /** Drafted by the guided TARA and not yet confirmed by a person. */
  draft?: boolean;
}

export interface Threat {
  id: string;
  name: string;
  stride: 'S' | 'T' | 'R' | 'I' | 'D' | 'E';
  cweId?: string;
  description?: string;
  source?: 'manual' | 'sbom' | 'ai' | 'template' | 'rule';
  /** Proposed threat awaiting human confirmation. */
  draft?: boolean;
}

export interface ThreatSuggestionReview {
  threat: Threat;
  action: 'confirm' | 'reject' | 'restore' | 'assess';
  revision: number;
  reviewedBy: string;
  reviewedAt: string;
  rejection?: { reason: string; reviewedBy: string; reviewedAt: string };
  riskId?: string;
}

export type RiskLevel = 'critical' | 'high' | 'medium' | 'low' | 'negligible';

export interface BSIEnvironmentParameters {
  interface?: 'physical' | 'local' | 'dedicated_network' | 'known_network' | 'external_network';
  access?: 'restricted' | 'public_restricted' | 'movable' | 'non_restricted';
  userCapability?: 'skilled' | 'instructed' | 'layman' | 'non_user_related';
  calculatedLikelihood?: 1 | 2 | 3 | 4 | 5;
}

export interface Risk {
  id: string;
  threatId: string;
  likelihood: 1 | 2 | 3 | 4 | 5;
  impact: 1 | 2 | 3 | 4 | 5;
  level: RiskLevel;
  mitigation?: string;
  status: 'open' | 'in-progress' | 'mitigated';
  assessmentRevision?: number;
  statusRevision?: number;
  bsiEnvironment?: BSIEnvironmentParameters;
  targetRisk?: {
    likelihood: Risk['likelihood'];
    impact: Risk['impact'];
    rationale: string;
  };
  targetRiskRevision?: number;
  securityRequirementIds?: string[];
  requirementLinksRevision?: number;
  assetIds?: string[];
  assetLinksRevision?: number;
  ownerUserId?: string;
  owner?: string;
  acceptanceExpiresOn?: string;
  reviewDueOn?: string;
  planningRevision?: number;
  residualRisk?: {
    likelihood: Risk['likelihood'];
    impact: Risk['impact'];
    rationale: string;
    assessedBy: string;
    assessedByUserId?: string;
    assessedAt: string;
  };
  acceptanceReason?: string;
  acceptedBy?: string;
  acceptanceDate?: string;
  decisionEvidence?: { residual: string[]; acceptance: string[]; revision: number };
  /** True when acceptance was applied automatically by the product/zone protection profile. */
  acceptedByProfile?: boolean;
}

export interface IEC62443Mapping {
  requirementId: string;
  status: 'compliant' | 'partial' | 'non-compliant' | 'not-applicable';
  notes?: string;
}

export interface CRAMapping {
  requirementId: string;
  status: 'compliant' | 'partial' | 'non-compliant' | 'not-applicable';
  notes?: string;
}

export type MeasureDeputy = { userId: string; name: string; startsOn: string; endsOn: string };

export interface Measure {
  id: string;
  title: string;
  description?: string;
  status: 'open' | 'in-progress' | 'mitigated' | 'risk-accepted';
  riskId?: string;
  /** Component revision at the time the assessment table added the measure. */
  riskCreationRevision?: number;
  cweId?: string;
  owner?: string;
  ownerUserId?: string;
  deputy?: MeasureDeputy;
  /** Protects planning updates from canvas autosaves based on an older copy. */
  planningRevision?: number;
  dueDate?: string;
  evidenceLink?: string;
  evidenceFiles?: { id: string; name: string }[];
  /** Explicit links to security tests on the same component. */
  securityTestIds?: string[];
  securityRequirementIds?: string[];
  riskAccepted?: boolean;
  acceptanceReason?: string;
  acceptedBy?: string;
}

// ─── Security Tests ───────────────────────────────────────────────────────────

export type SecurityTestStatus = 'untested' | 'passed' | 'failed';

export interface SecurityTest {
  id: string;
  title: string;
  targetComponent: string;
  precondition: string;
  testSteps: string[];
  expectedResult: string;
  status: SecurityTestStatus;
  threatId?: string;
  requirementId?: string;
  source: 'auto' | 'manual';
  /** Original product requirement behind a reviewed manual test draft. */
  requirementOrigin?: {
    id: string;
    number: number;
    revision: number;
    reviewedBy: string;
    reviewedAt: string;
  };
  /** When set, the status comes from the newest CI runs of this source instead of manual buttons. */
  ciSource?: 'sbom' | 'sast' | 'secrets' | 'vulnscan' | 'dast' | 'tls' | 'ports';
}

export type LibraryCollection = 'assets' | 'threats' | 'measures' | 'securityTests';
type LibraryDefinitionUpdate = {
  version: number;
  sourceId: string;
  fields: Record<string, number>;
};
export type LibraryReviewNotice = { kind: 'risk' | 'measure' | 'test'; id: string; version: number; revision: number;
  previousStatus?: SecurityTestStatus; reviewedAt?: string; reviewedBy?: string };

// ─── Single flexible node data type ──────────────────────────────────────────
// Using a single interface avoids discriminated-union issues with React Flow's
// applyNodeChanges() which re-creates node objects generically.

export type ComponentScope = 'placed_component' | 'rdps_backend' | 'external_3rd_party';
export type ComponentLifecycle = {
  manufacturer?: string;
  supportEnd?: string;
  endOfLife?: string;
  lifecycleSource?: string;
};

export interface NodeData extends Record<string, unknown> {
  label: string;
  // Hardware/Software component type
  componentType?: HardwareComponentType | SoftwareComponentType;
  // Boundary type
  boundaryType?: BoundaryType;
  /** Optional zone-specific protection override (src/lib/protectionProfile.ts); boundary nodes only. */
  zoneProfile?: {
    preset: 'protected_ot' | 'closed_corporate' | 'shared_network' | 'internet_exposed' | 'custom';
    bsiEnvironment: {
      interface: 'physical' | 'local' | 'dedicated_network' | 'known_network' | 'external_network';
      access: 'restricted' | 'public_restricted' | 'movable' | 'non_restricted';
      userCapability: 'skilled' | 'instructed' | 'layman' | 'non_user_related';
    };
    assumptions: Array<'physical_access_restricted' | 'isolated_network' | 'internal_unencrypted' | 'operator_perimeter_firewall' | 'no_personal_data'>;
  };
  // CRA / TR-03183 Scope: Placed Component vs RDPS Backend vs External 3rd Party
  scope?: ComponentScope;
  // Optional metadata
  version?: string;
  description?: string;
  // BSI TR-03183-2 SBOM fields
  actualFilename?: string;
  isExecutable?: boolean;
  isArchive?: boolean;
  isStructured?: boolean;
  deployableHashSha512?: string;
  concludedLicense?: string;
  securityTxtUrl?: string;
  // Assessment fields
  assets?: Asset[];
  threats?: Threat[];
  threatSuggestionReviews?: ThreatSuggestionReview[];
  risks?: Risk[];
  securityLevel?: 'SL-1' | 'SL-2' | 'SL-3' | 'SL-4';
  iec62443?: IEC62443Mapping[];
  cra?: CRAMapping[];
  measures?: Measure[];
  riskMeasureRevision?: number;
  iecPart?: '4-2' | '3-3';
  securityTests?: SecurityTest[];
  /** Exact package identities from the SBOM inventory, including version. */
  sbomComponentKeys?: string[];
  componentLifecycle?: ComponentLifecycle;
  componentLifecycleRevision?: number;
  componentLibrary?: {
    entryId: string;
    version: number;
    name: string;
    additionsThrough?: number;
    addedIn?: Partial<Record<LibraryCollection, Record<string, number>>>;
    updateRevision?: number;
    updated?: Partial<Record<LibraryCollection, Record<string, LibraryDefinitionUpdate>>>;
    lifecycleVersions?: Partial<Record<keyof ComponentLifecycle, number>>;
    requirementTests?: Record<string, string>;
    reviewNotices?: LibraryReviewNotice[];
  };
  // Security facts for the architecture check (src/utils/modelCheck.ts); unset = not stated yet
  exposure?: 'internet' | 'local-network' | 'physical' | 'none';
  authentication?: 'none' | 'password' | 'mfa' | 'certificate';
  personalData?: boolean;
  // Imported earlier (e.g. from Digital Fabric) and missing in the latest import (src/utils/mergeImportedDiagram.ts)
  importOrphan?: boolean;
}

// Narrowed views used in node components for convenience
export interface HardwareNodeData extends NodeData {
  componentType: HardwareComponentType;
}
export interface SoftwareNodeData extends NodeData {
  componentType: SoftwareComponentType;
}
export interface BoundaryNodeData extends NodeData {
  boundaryType: BoundaryType;
}

// ─── React Flow types ─────────────────────────────────────────────────────────

// label holds the note text content
export type NoteNodeData = NodeData;

export type DiagramNode = Node<NodeData>;
export type HardwareNode = Node<HardwareNodeData, 'hardware'>;
export type SoftwareNode = Node<SoftwareNodeData, 'software'>;
export type BoundaryNode = Node<BoundaryNodeData, 'boundary'>;
export type NoteNode = Node<NoteNodeData, 'note'>;

export type IecConduitControl = { requirementId: string } & (
  { kind: 'test'; componentId: string; testId: string } |
  { kind: 'excluded'; reason: string }
);
export type IecConduitDraft = { target: SLLevel | null; controls: IecConduitControl[] };
export type IecConduitAssessment = IecConduitDraft & { basis: string; revision: number };

export interface EdgeData {
  protocol?: string;
  port?: number;
  encrypted?: boolean;
  description?: string;
  iecConduit?: IecConduitAssessment;
  [key: string]: unknown;
}

export type DiagramEdge = Edge<EdgeData>;

// ─── Project & Diagram ────────────────────────────────────────────────────────

export interface ProjectVersion {
  id: string;
  number: number;
  label: string;
  status: 'active' | 'frozen';
  frozenAt?: string | null;
  frozenByName?: string | null;
}

export interface Project {
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  diagrams?: Diagram[];
  _count?: { diagrams: number };
  versions?: ProjectVersion[];
}

export interface Diagram {
  id: string;
  projectId: string;
  name: string;
  nodes: DiagramNode[];
  edges: DiagramEdge[];
  viewport: Viewport;
  createdAt: string;
  updatedAt: string;
}

// ─── Collaboration ────────────────────────────────────────────────────────────

export interface CollabUser {
  userId: string;
  username: string;
  color: string;
}

export interface CollabCursor extends CollabUser {
  x: number;
  y: number;
}

// ─── Sidebar drag data ────────────────────────────────────────────────────────

export interface DragData {
  nodeType: 'hardware' | 'software' | 'boundary' | 'note';
  componentType: HardwareComponentType | SoftwareComponentType | BoundaryType | 'note';
  label: string;
}

