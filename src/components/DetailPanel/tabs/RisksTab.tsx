'use client';

import { usePanelsT } from '@/i18n/panels';
import { useProtectionProfileT } from '@/i18n/protectionProfile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, Activity, Sparkles, Calculator, ShieldCheck, ChevronDown, ChevronUp, Shield } from 'lucide-react';
import { useSession } from 'next-auth/react';
import { useDiagramStore } from '@/store/diagramStore';
import { useProjectStore } from '@/store/projectStore';
import { zonesOf } from '@/utils/modelCheck';
import { resolveZoneProfile, shouldAutoAcceptRisk } from '@/lib/protectionProfile';
import type { NodeData, Risk, RiskLevel, Threat, Asset } from '@/types';
import {
  BSI_INTERFACE_OPTIONS,
  BSI_ACCESS_OPTIONS,
  BSI_USER_OPTIONS,
  type BSIInterfaceRestriction,
  type BSIAccessRestriction,
  type BSIUserCapability,
  calculateBSILikelihood,
} from '@/data/bsiEnvironment';
import { useT } from '@/hooks/useT';
import { useRiskAssessmentT } from '@/i18n/riskAssessment';
import { cn } from '@/utils/cn';
import { calcRiskLevel } from '@/utils/riskAssessment';
import { clearRiskAcceptance, riskAcceptanceState } from '@/utils/riskPlanning';

type ExampleEntry = { threat: Omit<Threat, 'id'>; risk: Omit<Risk, 'id' | 'threatId' | 'level'> };

const EXAMPLE_ENTRIES: ExampleEntry[] = [
  {
    threat: { name: 'Unauthorized Firmware Update', stride: 'T', cweId: 'CWE-494' },
    risk: { likelihood: 4, impact: 5, status: 'open', mitigation: 'Enforce secure boot with hardware-rooted signature verification' },
  },
  {
    threat: { name: 'ECU Identity Spoofing', stride: 'S', cweId: 'CWE-290' },
    risk: { likelihood: 3, impact: 4, status: 'open', mitigation: 'Implement message authentication (MAC) on CAN bus frames' },
  },
  {
    threat: { name: 'Diagnostic Data Exfiltration', stride: 'I', cweId: 'CWE-200' },
    risk: { likelihood: 3, impact: 3, status: 'in-progress', mitigation: 'Restrict OBD-II access; require authenticated sessions' },
  },
];

export const LEVEL_COLORS: Record<RiskLevel, string> = {
  critical: 'bg-red-100 text-red-800 border-red-300',
  high: 'bg-orange-100 text-orange-800 border-orange-300',
  medium: 'bg-yellow-100 text-yellow-800 border-yellow-300',
  low: 'bg-green-100 text-green-800 border-green-300',
  negligible: 'bg-[#f4f1ec] text-[#6b6460] border-[#e5e1d8]',
};

const STATUS_COLORS = {
  open: 'bg-red-100 text-red-700',
  'in-progress': 'bg-yellow-100 text-yellow-700',
  mitigated: 'bg-green-100 text-green-700',
};

const inputClass =
  'w-full rounded border border-[#e5e1d8] bg-white px-2 py-1.5 text-sm text-[#1a1917] placeholder-[#c8c0b0] focus:border-[#1e293b] focus:outline-none';
const inactiveBtn = 'bg-[#f4f1ec] text-[#6b6460] hover:bg-[#e5e1d8]';

function RiskMatrix({ level }: { level: RiskLevel }) {
  const t = useT();
  const cells = Array.from({ length: 25 }, (_, i) => {
    const row = Math.floor(i / 5);
    const col = i % 5;
    const l = col + 1;
    const imp = 5 - row;
    const lv = calcRiskLevel(l, imp);
    return { l, imp, lv };
  });

  return (
    <div>
      <p className="mb-1 text-[10px] text-[#6b6460] text-center">{t.risks.riskMatrix}</p>
      <div className="grid grid-cols-5 gap-px w-fit mx-auto">
        {cells.map((c, i) => (
          <div
            key={i}
            title={`L=${c.l} I=${c.imp} → ${c.lv}`}
            className={cn(
              'h-5 w-5 rounded-xs opacity-60',
              c.lv === 'critical' && 'bg-red-500',
              c.lv === 'high' && 'bg-orange-500',
              c.lv === 'medium' && 'bg-yellow-400',
              c.lv === 'low' && 'bg-green-500',
              c.lv === 'negligible' && 'bg-[#c8c0b0]',
              level === c.lv && 'opacity-100 ring-1 ring-[#1e293b] scale-110',
            )}
          />
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[9px] text-[#c8c0b0]">
        <span>L=1</span>
        <span>Likelihood →</span>
        <span>L=5</span>
      </div>
    </div>
  );
}

interface Props {
  nodeId: string;
  data: NodeData;
  /** Scoped to one threat (risk-flow card): its rating only, no threat picker, no examples. */
  threatId?: string;
  /** Prefilled likelihood and impact of a scoped rating. */
  defaults?: { likelihood: Risk['likelihood']; impact: Risk['impact'] };
}

export function RisksTab({ nodeId, data, threatId: scopedThreatId, defaults }: Props) {
  const scoped = scopedThreatId !== undefined;
  const { t: pt } = usePanelsT();
  const { t: prt } = useProtectionProfileT();
  const { data: session } = useSession();
  const { nodes, updateNodeData } = useDiagramStore();
  const operatingProfile = useProjectStore((s) => s.operatingProfile);
  const allRisks = (data.risks ?? []) as Risk[];
  const risks = scoped ? allRisks.filter((r) => r.threatId === scopedThreatId) : allRisks;
  const threats = (data.threats ?? []) as Threat[];
  const assets = (data.assets ?? []) as Asset[];
  const t = useT();
  const assessmentT = useRiskAssessmentT();

  const effectiveProfile = useMemo(() => {
    const zoneId = zonesOf(nodes).get(nodeId) ?? null;
    return resolveZoneProfile(operatingProfile, nodes, zoneId);
  }, [operatingProfile, nodes, nodeId]);

  const [pickedThreatId, setThreatId] = useState('');
  const threatId = scoped ? scopedThreatId : pickedThreatId;
  const [likelihood, setLikelihood] = useState<Risk['likelihood']>(effectiveProfile?.likelihood ?? defaults?.likelihood ?? 3);
  const [impact, setImpact] = useState<Risk['impact']>(defaults?.impact ?? 3);
  const [mitigation, setMitigation] = useState('');
  const [acceptanceReason, setAcceptanceReason] = useState('');

  // BSI Environment Calculator State (pre-filled from product/zone protection profile when available)
  const [showBsiCalc, setShowBsiCalc] = useState(false);
  const [iface, setIface] = useState<BSIInterfaceRestriction>(effectiveProfile?.bsiEnvironment.interface ?? 'external_network');
  const [access, setAccess] = useState<BSIAccessRestriction>(effectiveProfile?.bsiEnvironment.access ?? 'non_restricted');
  const [userCap, setUserCap] = useState<BSIUserCapability>(effectiveProfile?.bsiEnvironment.userCapability ?? 'layman');
  const userEditedEnv = useRef(false);

  // Keep defaults in sync if the user moves the node into another zone or updates the profile before editing
  const profileKey = effectiveProfile
    ? `${effectiveProfile.preset}:${effectiveProfile.bsiEnvironment.interface}:${effectiveProfile.bsiEnvironment.access}:${effectiveProfile.bsiEnvironment.userCapability}`
    : '';
  useEffect(() => {
    if (!effectiveProfile || userEditedEnv.current) return;
    setIface(effectiveProfile.bsiEnvironment.interface);
    setAccess(effectiveProfile.bsiEnvironment.access);
    setUserCap(effectiveProfile.bsiEnvironment.userCapability);
    setLikelihood(effectiveProfile.likelihood);
  }, [profileKey]);

  // Compute highest impact from assets if available
  const maxAssetImpact = assets.reduce((max, a) => {
    const c = a.confidentiality ?? 1;
    const i = a.integrity ?? 1;
    const av = a.availability ?? 1;
    const amp = a.amplifier ?? 1;
    const effective = Math.min(5, Math.max(1, Math.round(Math.max(c, i, av) * amp)));
    return Math.max(max, effective);
  }, 1);

  const preview = calcRiskLevel(likelihood, impact);

  // a scoped tab only sees its own risks: write them back next to the others
  const save = (updated: Risk[]) => updateNodeData(nodeId, { risks: scoped ? [...allRisks.filter((r) => r.threatId !== scopedThreatId), ...updated] : updated });

  const loadExamples = () => {
    const newThreats: Threat[] = EXAMPLE_ENTRIES.map((e) => ({ ...e.threat, id: crypto.randomUUID() }));
    const newRisks: Risk[] = EXAMPLE_ENTRIES.map((e, i) => ({
      ...e.risk,
      id: crypto.randomUUID(),
      threatId: newThreats[i].id,
      level: calcRiskLevel(e.risk.likelihood, e.risk.impact),
    }));
    updateNodeData(nodeId, {
      threats: [...threats, ...newThreats],
      risks: [...risks, ...newRisks],
    });
  };

  const applyBsiCalculator = () => {
    const calculatedL = calculateBSILikelihood(iface, access, userCap);
    setLikelihood(calculatedL);
    if (assets.length > 0) {
      setImpact((Math.min(5, Math.max(1, maxAssetImpact))) as Risk['impact']);
    }
  };

  const willAutoAccept = shouldAutoAcceptRisk(effectiveProfile, likelihood, impact);
  const showManualAcceptance = preview !== 'low' && preview !== 'negligible';

  const addRisk = () => {
    const manualAcceptance = showManualAcceptance ? acceptanceReason.trim() : '';
    const autoAccept = willAutoAccept && !mitigation.trim();
    const actor = session?.user?.name || 'Protection zone';
    const bsiCalculated = calculateBSILikelihood(iface, access, userCap);
    save([
      ...risks,
      {
        id: crypto.randomUUID(),
        threatId,
        likelihood,
        impact,
        level: calcRiskLevel(likelihood, impact),
        mitigation: mitigation.trim() || undefined,
        status: 'open',
        bsiEnvironment: showBsiCalc || (effectiveProfile && likelihood === bsiCalculated)
          ? {
              interface: iface,
              access,
              userCapability: userCap,
              calculatedLikelihood: bsiCalculated,
            }
          : undefined,
        acceptanceReason: autoAccept
          ? (manualAcceptance || effectiveProfile?.riskAcceptance.rationale)
          : (manualAcceptance || undefined),
        ...(autoAccept || manualAcceptance
          ? { acceptedBy: actor, acceptanceDate: new Date().toISOString() }
          : {}),
        ...(autoAccept ? { acceptedByProfile: true } : {}),
      },
    ]);
    setMitigation('');
    setThreatId('');
    setAcceptanceReason('');
  };

  const revokeProfileAcceptance = (id: string) =>
    save(
      risks.map((r) => r.id === id ? clearRiskAcceptance(r) : r),
    );

  const updateStatus = (id: string, status: Risk['status']) =>
    save(risks.map((r) => (r.id === id && r.status !== status ? { ...r, status, statusRevision: (r.statusRevision ?? 0) + 1 } : r)));

  const remove = (id: string) => save(risks.filter((r) => r.id !== id));

  return (
    <div className="flex flex-col gap-4 p-4">
      {risks.length === 0 ? (scoped ? null : (
        <div className="flex flex-col items-center gap-3 py-6 text-center text-[#c8c0b0]">
          <Activity size={28} />
          <p className="text-sm">{t.risks.noRisks}</p>
          <button
            onClick={loadExamples}
            className="flex items-center gap-1.5 rounded border border-[#e5e1d8] px-3 py-1.5 text-xs font-medium text-[#6b6460] hover:border-[#1e293b] hover:text-[#1e293b] transition-colors"
          >
            <Sparkles size={12} />
            {t.risks.loadExamples}
          </button>
        </div>
      )) : (
        <div className="space-y-2">
          {risks.map((r) => {
            const threat = threats.find((th) => th.id === r.threatId);
            const score = r.likelihood * r.impact;
            const requiresTreatment = score >= 6;
            const acceptance = riskAcceptanceState(r);

            return (
              <div key={r.id} className={cn('rounded-lg border p-3 shadow-xs', LEVEL_COLORS[r.level])}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={cn('rounded px-1.5 py-0.5 text-[10px] font-bold border', LEVEL_COLORS[r.level])}>
                        {r.level.toUpperCase()}
                      </span>
                      {threat && <span className="text-xs font-semibold text-[#1a1917]">{threat.name}</span>}
                    </div>

                    <div className="mt-1 flex items-center gap-2 text-[11px] text-[#6b6460]">
                      <span>
                        L={r.likelihood} × I={r.impact} = <strong>{score}</strong>
                      </span>
                      {requiresTreatment ? (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800">
                          BSI: Behandlungspflichtig
                        </span>
                      ) : (
                        <span className="rounded bg-green-100 px-1.5 py-0.5 text-[9px] font-bold text-green-800">
                          BSI: Akzeptabel
                        </span>
                      )}
                    </div>

                    {r.bsiEnvironment && (
                      <p className="mt-1 text-[10px] text-[#6b6460] font-mono bg-white/60 rounded px-1.5 py-0.5 inline-block">
                        {pt.bsi.env} {r.bsiEnvironment.interface} / {r.bsiEnvironment.access} / {r.bsiEnvironment.userCapability}
                      </p>
                    )}

                    {r.mitigation && <p className="mt-1 text-xs text-[#6b6460] line-clamp-2">{r.mitigation}</p>}
                    {([[assessmentT.targetRisk, r.targetRisk], [assessmentT.residual, r.residualRisk]] as const).map(([label, risk]) => risk && (
                      <div key={label} className="mt-1 rounded bg-white/70 p-1.5 text-xs text-[#3d3a36]">
                        <p className="font-semibold">
                          {label} · {assessmentT.levels[calcRiskLevel(risk.likelihood, risk.impact)]}
                          {' '}({risk.likelihood} × {risk.impact})
                        </p>
                        {risk.rationale && <p className="mt-0.5 whitespace-pre-wrap break-words">{risk.rationale}</p>}
                      </div>
                    ))}
                    {(r.acceptedByProfile || acceptance === 'expired') && (
                      <div className="mt-1.5 flex flex-wrap items-center gap-2">
                        <span className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold',
                          acceptance === 'accepted' && shouldAutoAcceptRisk(effectiveProfile, r.likelihood, r.impact)
                            ? 'bg-green-100 text-green-800'
                            : 'bg-amber-100 text-amber-800',
                        )}>
                          <Shield size={10} />
                          {acceptance === 'expired'
                            ? assessmentT.status['acceptance-expired']
                            : shouldAutoAcceptRisk(effectiveProfile, r.likelihood, r.impact)
                              ? prt.riskHint.autoAcceptedBadge
                              : prt.riskHint.staleAutoAcceptBadge}
                        </span>
                        {r.acceptedByProfile && <button
                          type="button"
                          onClick={() => revokeProfileAcceptance(r.id)}
                          className="text-[10px] text-indigo-700 underline hover:text-indigo-900"
                        >
                          {prt.riskHint.revokeAcceptance}
                        </button>}
                      </div>
                    )}
                    {r.acceptanceReason && (
                      <p className="mt-1 text-xs text-amber-800 italic bg-amber-50 rounded p-1.5 border border-amber-200">
                        {pt.bsi.acceptReason} {r.acceptanceReason}
                      </p>
                    )}

                    <div className="mt-2 flex gap-1">
                      {(['open', 'in-progress', 'mitigated'] as Risk['status'][]).map((s) => (
                        <button
                          key={s}
                          onClick={() => updateStatus(r.id, s)}
                          className={cn(
                            'rounded px-2 py-0.5 text-[10px] font-medium transition-all',
                            r.status === s
                              ? (s === 'open' && acceptance === 'accepted' ? 'bg-green-100 text-green-800' : STATUS_COLORS[s])
                              : inactiveBtn,
                          )}
                        >
                          {s === 'open' && acceptance === 'accepted' ? prt.riskHint.acceptedStatus : s}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={() => remove(r.id)}
                    className="text-[#6b6460] hover:text-red-600 shrink-0 p-1"
                    title={pt.bsi.del}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add form (a scoped threat has one rating) */}
      {!(scoped && risks.length > 0) && <div className="rounded-lg border border-[#e5e1d8] bg-[#faf9f7] p-3 space-y-3">
        {effectiveProfile && (
          <div className="flex items-center gap-1.5 rounded-md border border-indigo-200 bg-indigo-50/70 px-2.5 py-1.5 text-[11px] text-indigo-900">
            <Shield size={12} className="shrink-0 text-indigo-600" />
            <span>
              {effectiveProfile.source === 'zone' && effectiveProfile.zoneLabel
                ? prt.riskHint.inheritedZone(effectiveProfile.zoneLabel, prt.presets[effectiveProfile.preset].title, effectiveProfile.likelihood)
                : prt.riskHint.inheritedProduct(prt.presets[effectiveProfile.preset].title, effectiveProfile.likelihood)}
            </span>
          </div>
        )}
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-[#1a1917] uppercase tracking-wide">{t.risks.addRiskEntry}</p>
          <button
            type="button"
            onClick={() => setShowBsiCalc(!showBsiCalc)}
            className="flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 bg-indigo-50 px-2 py-1 rounded border border-indigo-200"
          >
            <Calculator size={12} />
            BSI Umgebungs-Rechner
            {showBsiCalc ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>

        {/* BSI Environment Calculator Panel (TR-03183-1 Annex D) */}
        {showBsiCalc && (
          <div className="rounded-lg border border-indigo-200 bg-white p-3 space-y-2.5 shadow-xs">
            <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
              <ShieldCheck size={14} className="text-indigo-600" />
              <span>{pt.bsi.calcTitle}</span>
            </div>
            <p className="text-[10px] text-[#6b6460]">
              {pt.bsi.calcIntro}
            </p>

            <div>
              <label className="block text-[10px] font-bold text-[#6b6460] uppercase mb-0.5">{pt.bsi.iface}</label>
              <select
                value={iface}
                onChange={(e) => { userEditedEnv.current = true; setIface(e.target.value as BSIInterfaceRestriction); }}
                className="w-full rounded border border-[#e5e1d8] bg-white px-2 py-1 text-xs text-[#1a1917]"
              >
                {BSI_INTERFACE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({pt.bsi.factor} {opt.factor})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#6b6460] uppercase mb-0.5">{pt.bsi.access}</label>
              <select
                value={access}
                onChange={(e) => { userEditedEnv.current = true; setAccess(e.target.value as BSIAccessRestriction); }}
                className="w-full rounded border border-[#e5e1d8] bg-white px-2 py-1 text-xs text-[#1a1917]"
              >
                {BSI_ACCESS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({pt.bsi.factor} {opt.factor})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-[#6b6460] uppercase mb-0.5">{pt.bsi.user}</label>
              <select
                value={userCap}
                onChange={(e) => { userEditedEnv.current = true; setUserCap(e.target.value as BSIUserCapability); }}
                className="w-full rounded border border-[#e5e1d8] bg-white px-2 py-1 text-xs text-[#1a1917]"
              >
                {BSI_USER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({pt.bsi.factor} {opt.factor})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={applyBsiCalculator}
              className="w-full rounded bg-indigo-600 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
            >
              {pt.bsi.apply} (L={calculateBSILikelihood(iface, access, userCap)}
              {assets.length > 0 ? `, I=${maxAssetImpact}` : ''})
            </button>
          </div>
        )}

        {!scoped && threats.length > 0 && (
          <div>
            <label className="block text-[10px] font-bold text-[#6b6460] uppercase mb-1">{t.risks.linkToThreat}:</label>
            <select value={threatId} onChange={(e) => setThreatId(e.target.value)} className={inputClass}>
              <option value="">{t.risks.linkToThreat}</option>
              {threats.map((th) => (
                <option key={th.id} value={th.id}>
                  [{th.stride}] {th.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-bold text-[#6b6460] uppercase">{t.risks.likelihood}:</label>
              <span className="text-xs font-bold text-[#1a1917]">{likelihood} / 5</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={likelihood}
              onChange={(e) => { userEditedEnv.current = true; setLikelihood(Number(e.target.value) as Risk['likelihood']); }}
              className="w-full accent-[#1e293b]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-bold text-[#6b6460] uppercase">{t.risks.impact}:</label>
              <span className="text-xs font-bold text-[#1a1917]">{impact} / 5</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              value={impact}
              onChange={(e) => setImpact(Number(e.target.value) as Risk['impact'])}
              className="w-full accent-[#1e293b]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 bg-white p-2.5 rounded-lg border border-[#e5e1d8]">
          <div className="flex flex-col">
            <span className="text-[10px] text-[#6b6460] uppercase font-bold">{pt.bsi.rating}</span>
            <span className={cn('rounded px-2 py-0.5 text-xs font-bold border mt-1 w-fit', LEVEL_COLORS[preview])}>
              {preview.toUpperCase()} ({pt.bsi.score}: {likelihood * impact})
            </span>
          </div>
          {!scoped && <RiskMatrix level={preview} />}
        </div>

        {willAutoAccept && effectiveProfile && !mitigation.trim() && (
          <div className="flex items-center gap-1.5 rounded-md border border-green-200 bg-green-50 px-2.5 py-1.5 text-[11px] text-green-800">
            <ShieldCheck size={12} className="shrink-0 text-green-600" />
            <span>{prt.riskHint.autoAcceptedNotice(likelihood * impact, effectiveProfile.riskAcceptance.maxScore)}</span>
          </div>
        )}

        <div>
          <label className="block text-[10px] font-bold text-[#6b6460] uppercase mb-1">{pt.bsi.mitigation}</label>
          <input
            value={mitigation}
            onChange={(e) => setMitigation(e.target.value)}
            placeholder={t.risks.mitigationPlaceholder}
            className={inputClass}
          />
        </div>

        {showManualAcceptance && (
          <div>
            <label className="block text-[10px] font-bold text-amber-800 uppercase mb-1">
              {pt.bsi.acceptIf}
            </label>
            <input
              value={acceptanceReason}
              onChange={(e) => setAcceptanceReason(e.target.value)}
              placeholder={pt.bsi.acceptPh}
              className={inputClass}
            />
          </div>
        )}

        <button
          onClick={addRisk}
          className="flex items-center gap-1.5 rounded bg-[#1e293b] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#374151] transition-colors"
        >
          <Plus size={12} /> {t.risks.addRisk}
        </button>
      </div>}
    </div>
  );
}
