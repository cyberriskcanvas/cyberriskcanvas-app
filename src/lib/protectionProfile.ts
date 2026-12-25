// Operating environment / protection zone & security assumptions for a product and its canvas zones.
// Pure module: validated on input, inherited from product -> boundary zone -> component/edge,
// and reused across architecture checks, BSI likelihood defaults, risk acceptance and CRA Annex II / PDF.
import {
  BSI_ACCESS_OPTIONS,
  BSI_INTERFACE_OPTIONS,
  BSI_USER_OPTIONS,
  calculateBSILikelihood,
  type BSIAccessRestriction,
  type BSIInterfaceRestriction,
  type BSIUserCapability,
} from '@/data/bsiEnvironment';
import type { DiagramNode, NodeData } from '@/types';

export const PROTECTION_PRESET_IDS = [
  'protected_ot',
  'closed_corporate',
  'shared_network',
  'internet_exposed',
  'custom',
] as const;
export type ProtectionPresetId = (typeof PROTECTION_PRESET_IDS)[number];

export const ASSUMPTION_IDS = [
  'physical_access_restricted',
  'isolated_network',
  'internal_unencrypted',
  'operator_perimeter_firewall',
  'no_personal_data',
] as const;
export type AssumptionId = (typeof ASSUMPTION_IDS)[number];

export interface OperatingBsiEnvironment {
  interface: BSIInterfaceRestriction;
  access: BSIAccessRestriction;
  userCapability: BSIUserCapability;
}

export interface RiskAcceptancePolicy {
  enabled: boolean;
  /** Maximum risk score (likelihood * impact) eligible for protection-zone acceptance (BSI §5.14.3 caps at 4). */
  maxScore: number;
  rationale: string;
}

export interface OperatingProfile {
  preset: ProtectionPresetId;
  bsiEnvironment: OperatingBsiEnvironment;
  assumptions: AssumptionId[];
  customAssumptions: string[];
  riskAcceptance: RiskAcceptancePolicy;
}

/** Optional zone-level override stored on a BoundaryNode (NodeData.zoneProfile). */
export interface ZoneProtectionOverride {
  preset: ProtectionPresetId;
  bsiEnvironment: OperatingBsiEnvironment;
  assumptions: AssumptionId[];
}

export interface EffectiveProfile {
  preset: ProtectionPresetId;
  bsiEnvironment: OperatingBsiEnvironment;
  assumptions: AssumptionId[];
  customAssumptions: string[];
  riskAcceptance: RiskAcceptancePolicy;
  likelihood: 1 | 2 | 3 | 4 | 5;
  source: 'product' | 'zone';
  zoneLabel?: string;
}

const VALID_INTERFACES = new Set<string>(BSI_INTERFACE_OPTIONS.map((o) => o.value));
const VALID_ACCESS = new Set<string>(BSI_ACCESS_OPTIONS.map((o) => o.value));
const VALID_USERS = new Set<string>(BSI_USER_OPTIONS.map((o) => o.value));
const VALID_PRESETS = new Set<string>(PROTECTION_PRESET_IDS);
const VALID_ASSUMPTIONS = new Set<string>(ASSUMPTION_IDS);

const MAX_ACCEPTABLE_BSI_SCORE = 4;

interface PresetDef {
  bsiEnvironment: OperatingBsiEnvironment;
  assumptions: AssumptionId[];
  defaultRiskAcceptanceEnabled: boolean;
  defaultRationale: { de: string; en: string };
}

export const PRESET_DEFINITIONS: Record<ProtectionPresetId, PresetDef> = {
  protected_ot: {
    bsiEnvironment: { interface: 'physical', access: 'restricted', userCapability: 'skilled' },
    assumptions: ['physical_access_restricted', 'isolated_network', 'internal_unencrypted'],
    defaultRiskAcceptanceEnabled: true,
    defaultRationale: {
      de: 'Akzeptiert im Rahmen des definierten Schutzbereichs (geschützter Betriebsraum / isoliertes OT-Netz mit beschränktem Fachpersonal-Zugang, BSI TR-03183-1 §5.14.3).',
      en: 'Accepted within the defined protection zone (restricted facility / isolated OT network with skilled personnel access only, BSI TR-03183-1 §5.14.3).',
    },
  },
  closed_corporate: {
    bsiEnvironment: { interface: 'known_network', access: 'restricted', userCapability: 'instructed' },
    assumptions: ['physical_access_restricted', 'operator_perimeter_firewall'],
    defaultRiskAcceptanceEnabled: true,
    defaultRationale: {
      de: 'Akzeptiert im Rahmen des definierten Schutzbereichs (segmentiertes Unternehmensnetz mit Betreiber-Perimeter-Schutz, BSI TR-03183-1 §5.14.3).',
      en: 'Accepted within the defined protection zone (segmented corporate network with operator perimeter protection, BSI TR-03183-1 §5.14.3).',
    },
  },
  shared_network: {
    bsiEnvironment: { interface: 'known_network', access: 'non_restricted', userCapability: 'layman' },
    assumptions: [],
    defaultRiskAcceptanceEnabled: false,
    defaultRationale: {
      de: 'Geringes Restrisiko im Rahmen der vorgesehenen Betriebsumgebung akzeptiert (BSI TR-03183-1 §5.14.3).',
      en: 'Low residual risk accepted within the intended operating environment (BSI TR-03183-1 §5.14.3).',
    },
  },
  internet_exposed: {
    bsiEnvironment: { interface: 'external_network', access: 'non_restricted', userCapability: 'layman' },
    assumptions: [],
    defaultRiskAcceptanceEnabled: false,
    defaultRationale: {
      de: 'Geringes Restrisiko im Rahmen der vorgesehenen Betriebsumgebung akzeptiert (BSI TR-03183-1 §5.14.3).',
      en: 'Low residual risk accepted within the intended operating environment (BSI TR-03183-1 §5.14.3).',
    },
  },
  custom: {
    bsiEnvironment: { interface: 'known_network', access: 'restricted', userCapability: 'instructed' },
    assumptions: [],
    defaultRiskAcceptanceEnabled: false,
    defaultRationale: {
      de: 'Akzeptiert im Rahmen der definierten Betriebsumgebung und Sicherheitsannahmen (BSI TR-03183-1 §5.14.3).',
      en: 'Accepted within the defined operating environment and security assumptions (BSI TR-03183-1 §5.14.3).',
    },
  },
};

export function presetOperatingProfile(preset: ProtectionPresetId, lang: 'de' | 'en' = 'de'): OperatingProfile {
  const def = PRESET_DEFINITIONS[preset] ?? PRESET_DEFINITIONS.custom;
  return {
    preset,
    bsiEnvironment: { ...def.bsiEnvironment },
    assumptions: [...def.assumptions],
    customAssumptions: [],
    riskAcceptance: {
      enabled: def.defaultRiskAcceptanceEnabled,
      maxScore: MAX_ACCEPTABLE_BSI_SCORE,
      rationale: def.defaultRationale[lang],
    },
  };
}

export function presetZoneOverride(preset: ProtectionPresetId): ZoneProtectionOverride {
  const def = PRESET_DEFINITIONS[preset] ?? PRESET_DEFINITIONS.custom;
  return {
    preset,
    bsiEnvironment: { ...def.bsiEnvironment },
    assumptions: [...def.assumptions],
  };
}

/** Suggests the most fitting protection preset from the SetupWizard system type. */
export function defaultPresetForSystemType(systemType: 'iot' | 'vehicle' | 'industrial' | 'web'): ProtectionPresetId {
  switch (systemType) {
    case 'industrial': return 'protected_ot';
    case 'vehicle': return 'protected_ot';
    case 'iot': return 'shared_network';
    case 'web': return 'internet_exposed';
  }
}

export function profileLikelihood(env: OperatingBsiEnvironment): 1 | 2 | 3 | 4 | 5 {
  return calculateBSILikelihood(env.interface, env.access, env.userCapability);
}

/** Strict whitelist sanitizer for persisted Project.operatingProfile JSON. Empty objects return null. */
export function sanitizeOperatingProfile(raw: unknown, fallbackLang: 'de' | 'en' = 'en'): OperatingProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.preset !== 'string' || !VALID_PRESETS.has(r.preset)) return null;
  const preset = r.preset as ProtectionPresetId;
  const def = PRESET_DEFINITIONS[preset];

  const envRaw = (r.bsiEnvironment && typeof r.bsiEnvironment === 'object' && !Array.isArray(r.bsiEnvironment))
    ? (r.bsiEnvironment as Record<string, unknown>)
    : {};

  const bsiEnvironment: OperatingBsiEnvironment = {
    interface: (typeof envRaw.interface === 'string' && VALID_INTERFACES.has(envRaw.interface)
      ? envRaw.interface
      : def.bsiEnvironment.interface) as BSIInterfaceRestriction,
    access: (typeof envRaw.access === 'string' && VALID_ACCESS.has(envRaw.access)
      ? envRaw.access
      : def.bsiEnvironment.access) as BSIAccessRestriction,
    userCapability: (typeof envRaw.userCapability === 'string' && VALID_USERS.has(envRaw.userCapability)
      ? envRaw.userCapability
      : def.bsiEnvironment.userCapability) as BSIUserCapability,
  };

  const assumptions: AssumptionId[] = Array.isArray(r.assumptions)
    ? Array.from(new Set(r.assumptions.filter((a): a is AssumptionId => typeof a === 'string' && VALID_ASSUMPTIONS.has(a))))
    : [...def.assumptions];

  const customAssumptions: string[] = Array.isArray(r.customAssumptions)
    ? r.customAssumptions
        .filter((s): s is string => typeof s === 'string')
        .map((s) => s.trim().slice(0, 300))
        .filter(Boolean)
        .slice(0, 10)
    : [];

  const raRaw = (r.riskAcceptance && typeof r.riskAcceptance === 'object' && !Array.isArray(r.riskAcceptance))
    ? (r.riskAcceptance as Record<string, unknown>)
    : {};

  const rawMax = typeof raRaw.maxScore === 'number' && Number.isFinite(raRaw.maxScore)
    ? Math.round(raRaw.maxScore)
    : MAX_ACCEPTABLE_BSI_SCORE;

  const riskAcceptance: RiskAcceptancePolicy = {
    enabled: typeof raRaw.enabled === 'boolean' ? raRaw.enabled : def.defaultRiskAcceptanceEnabled,
    maxScore: Math.min(MAX_ACCEPTABLE_BSI_SCORE, Math.max(1, rawMax)),
    rationale: typeof raRaw.rationale === 'string' && raRaw.rationale.trim()
      ? raRaw.rationale.trim().slice(0, 1000)
      : def.defaultRationale[fallbackLang],
  };

  return { preset, bsiEnvironment, assumptions, customAssumptions, riskAcceptance };
}

export function sanitizeZoneOverride(raw: unknown): ZoneProtectionOverride | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.preset !== 'string' || !VALID_PRESETS.has(r.preset)) return null;
  const preset = r.preset as ProtectionPresetId;
  const def = PRESET_DEFINITIONS[preset];
  const envRaw = (r.bsiEnvironment && typeof r.bsiEnvironment === 'object' && !Array.isArray(r.bsiEnvironment))
    ? (r.bsiEnvironment as Record<string, unknown>)
    : {};

  const bsiEnvironment: OperatingBsiEnvironment = {
    interface: (typeof envRaw.interface === 'string' && VALID_INTERFACES.has(envRaw.interface)
      ? envRaw.interface
      : def.bsiEnvironment.interface) as BSIInterfaceRestriction,
    access: (typeof envRaw.access === 'string' && VALID_ACCESS.has(envRaw.access)
      ? envRaw.access
      : def.bsiEnvironment.access) as BSIAccessRestriction,
    userCapability: (typeof envRaw.userCapability === 'string' && VALID_USERS.has(envRaw.userCapability)
      ? envRaw.userCapability
      : def.bsiEnvironment.userCapability) as BSIUserCapability,
  };

  const assumptions: AssumptionId[] = Array.isArray(r.assumptions)
    ? Array.from(new Set(r.assumptions.filter((a): a is AssumptionId => typeof a === 'string' && VALID_ASSUMPTIONS.has(a))))
    : [...def.assumptions];

  return { preset, bsiEnvironment, assumptions };
}

// ── Inheritance: Product -> Boundary Zone -> Node ────────────────────────────

function findZoneNode(nodes: DiagramNode[], zoneId: string | null | undefined): DiagramNode | null {
  if (!zoneId) return null;
  const n = nodes.find((x) => x.id === zoneId && x.type === 'boundary');
  return n ?? null;
}

/** Resolves the effective protection profile for a specific zone (boundary override wins over product profile). */
export function resolveZoneProfile(
  projectProfile: OperatingProfile | null | undefined,
  nodes: DiagramNode[],
  zoneId: string | null | undefined,
): EffectiveProfile | null {
  const zoneNode = findZoneNode(nodes, zoneId);
  const zoneOverride = zoneNode ? sanitizeZoneOverride((zoneNode.data as NodeData | undefined)?.zoneProfile) : null;
  const fallbackAcceptance: RiskAcceptancePolicy = projectProfile?.riskAcceptance ?? {
    enabled: false,
    maxScore: MAX_ACCEPTABLE_BSI_SCORE,
    rationale: PRESET_DEFINITIONS.custom.defaultRationale.en,
  };

  if (zoneOverride) {
    return {
      preset: zoneOverride.preset,
      bsiEnvironment: zoneOverride.bsiEnvironment,
      assumptions: zoneOverride.assumptions,
      customAssumptions: projectProfile?.customAssumptions ?? [],
      riskAcceptance: fallbackAcceptance,
      likelihood: profileLikelihood(zoneOverride.bsiEnvironment),
      source: 'zone',
      zoneLabel: String((zoneNode?.data as NodeData | undefined)?.label ?? zoneNode?.id ?? ''),
    };
  }

  if (!projectProfile) return null;
  return {
    ...projectProfile,
    likelihood: profileLikelihood(projectProfile.bsiEnvironment),
    source: 'product',
    ...(zoneNode ? { zoneLabel: String((zoneNode.data as NodeData | undefined)?.label ?? zoneNode.id) } : {}),
  };
}

/** Checks whether a risk score qualifies for automatic protection-profile acceptance. */
export function shouldAutoAcceptRisk(
  profile: EffectiveProfile | OperatingProfile | null | undefined,
  likelihood: number,
  impact: number,
): boolean {
  if (!profile?.riskAcceptance.enabled) return false;
  const score = likelihood * impact;
  return score <= Math.min(MAX_ACCEPTABLE_BSI_SCORE, profile.riskAcceptance.maxScore);
}

// ── CRA Checklist Suggestions derived from OperatingProfile ──────────────────

export interface CraSuggestion {
  status: 'compliant' | 'partial' | 'not-applicable';
  note: string;
}

/** Suggests a CRA checklist entry for requirements strongly affected by the operating environment. */
export function suggestCraDecision(
  requirementId: string,
  profile: OperatingProfile | null | undefined,
  lang: 'de' | 'en',
): CraSuggestion | null {
  if (!profile) return null;
  const has = (a: AssumptionId) => profile.assumptions.includes(a);

  if (requirementId === 'ER.6' && has('internal_unencrypted') && (has('physical_access_restricted') || has('isolated_network'))) {
    return {
      status: 'partial',
      note: lang === 'de'
        ? 'Interne Kommunikation innerhalb der geschützten Zone (z. B. Feldbus/Schaltschrank) erfolgt gemäß Betriebsannahme unverschlüsselt; Vertraulichkeit und Verschlüsselung greifen an Zonengrenzen sowie bei externer Kommunikation.'
        : 'Internal communication inside the protected zone (e.g. fieldbus/control cabinet) is unencrypted per operating assumption; confidentiality and encryption apply at zone boundaries and external interfaces.',
    };
  }
  if (requirementId === 'ER.5' && has('physical_access_restricted') && has('isolated_network')) {
    return {
      status: 'partial',
      note: lang === 'de'
        ? 'Physischer und lokaler Zugriff ist über den geschützten Betriebsraum (Zutrittskontrolle / Fachpersonal) und das isolierte Netz begrenzt; logische Zugriffskontrolle erfolgt an administrativen und externen Schnittstellen.'
        : 'Physical and local access is restricted by the protected facility (access control / skilled personnel) and isolated network; logical access control applies at administrative and external interfaces.',
    };
  }
  if (requirementId === 'ER.11' && has('isolated_network')) {
    return {
      status: 'compliant',
      note: lang === 'de'
        ? 'Angriffsfläche wird durch den Betrieb im dedizierten, isolierten Netz ohne direkten Internetzugang sowie Deaktivierung nicht benötigter Schnittstellen minimiert.'
        : 'Attack surface is minimized by operating in a dedicated, isolated network without direct internet exposure and disabling unused interfaces.',
    };
  }
  if (requirementId === 'ER.8' && has('no_personal_data')) {
    return {
      status: 'not-applicable',
      note: lang === 'de'
        ? 'Gemäß Schutzbereichs-Annahme verarbeitet das Produkt keine personenbezogenen Daten.'
        : 'Per operating environment assumption, the product does not process personal data.',
    };
  }
  return null;
}

// ── Human-readable text for Annex II & PDF ───────────────────────────────────

const PRESET_TEXT: Record<'de' | 'en', Record<ProtectionPresetId, string>> = {
  de: {
    protected_ot: 'Geschützter Bereich / Schaltschrank (OT / Embedded-Steuerung)',
    closed_corporate: 'Geschlossenes Firmen- oder Werksnetz (On-Premises)',
    shared_network: 'Geteiltes Kunden- oder Heimnetz (Consumer IoT)',
    internet_exposed: 'Internet-exponierte Umgebung / Cloud / Mobil',
    custom: 'Benutzerdefinierte Betriebsumgebung',
  },
  en: {
    protected_ot: 'Protected facility / control cabinet (OT / embedded controller)',
    closed_corporate: 'Closed corporate or plant network (on-premises)',
    shared_network: 'Shared customer or home network (consumer IoT)',
    internet_exposed: 'Internet-exposed environment / cloud / mobile',
    custom: 'Custom operating environment',
  },
};

const ASSUMPTION_TEXT: Record<'de' | 'en', Record<AssumptionId, string>> = {
  de: {
    physical_access_restricted: 'Physischer Zugang ist auf autorisiertes Fachpersonal beschränkt (z. B. verschlossener Schaltschrank oder zugangsgeschützter Betriebsraum).',
    isolated_network: 'Das Produkt wird in einem dedizierten, segmentierten Netzwerk ohne direkten Internetzugang betrieben.',
    internal_unencrypted: 'Innerhalb der geschützten Zone darf interne Kommunikation (z. B. Feldbus, PROFINET, Modbus, CAN) unverschlüsselt erfolgen; Übergänge nach außen müssen abgesichert werden.',
    operator_perimeter_firewall: 'Netzwerkübergänge außerhalb des Schutzbereichs werden betreiberseitig durch Firewall / DMZ abgesichert.',
    no_personal_data: 'Das Produkt verarbeitet und speichert bestimmungsgemäß keine personenbezogenen Daten.',
  },
  en: {
    physical_access_restricted: 'Physical access is restricted to authorized, skilled personnel (e.g. locked control cabinet or access-controlled facility).',
    isolated_network: 'The product is operated in a dedicated, segmented network without direct internet access.',
    internal_unencrypted: 'Internal communication inside the protected zone (e.g. fieldbus, PROFINET, Modbus, CAN) may run unencrypted; crossings to external zones must be secured.',
    operator_perimeter_firewall: 'Network transitions leaving the protection zone are secured by an operator-managed firewall / DMZ.',
    no_personal_data: 'By design, the product does not process or store personal data.',
  },
};

/** Renders a concise Annex II / PDF summary of the product's intended operating environment and assumptions. */
export function renderOperatingProfileText(profile: OperatingProfile, lang: 'de' | 'en'): string {
  const lines: string[] = [];
  const heading = lang === 'de'
    ? `Vorgesehener Schutzbereich: ${PRESET_TEXT.de[profile.preset]} (BSI TR-03183-1 Basis-Wahrscheinlichkeit: ${profileLikelihood(profile.bsiEnvironment)}/5).`
    : `Intended protection zone: ${PRESET_TEXT.en[profile.preset]} (BSI TR-03183-1 baseline likelihood: ${profileLikelihood(profile.bsiEnvironment)}/5).`;
  lines.push(heading);

  const allAssumptions = [
    ...profile.assumptions.map((id) => ASSUMPTION_TEXT[lang][id]),
    ...profile.customAssumptions,
  ];
  if (allAssumptions.length > 0) {
    lines.push('');
    lines.push(lang === 'de' ? 'Vorausgesetzte Betriebsannahmen (Betreiberpflichten):' : 'Required operating assumptions (operator obligations):');
    for (const a of allAssumptions) lines.push(`- ${a}`);
  }

  if (profile.riskAcceptance.enabled) {
    lines.push('');
    lines.push(
      lang === 'de'
        ? `Risikoakzeptanz im Schutzbereich: Geringe Risiken bis BSI-Score ≤ ${profile.riskAcceptance.maxScore} werden unter Einhaltung der oben genannten Betriebsannahmen akzeptiert.`
        : `Risk acceptance in protection zone: Low risks up to BSI score ≤ ${profile.riskAcceptance.maxScore} are accepted provided the operating assumptions above are maintained.`,
    );
  }

  return lines.join('\n');
}
