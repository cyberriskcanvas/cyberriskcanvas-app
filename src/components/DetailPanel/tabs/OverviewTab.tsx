import { useModelCheckT } from '@/i18n/modelCheck';
import { useProtectionProfileT } from '@/i18n/protectionProfile';
import { useState } from 'react';
import Link from 'next/link';
import { useDiagramStore } from '@/store/diagramStore';
import { useProjectStore } from '@/store/projectStore';
import type { NodeData, HardwareComponentType, SoftwareComponentType, BoundaryType } from '@/types';
import { useT } from '@/hooks/useT';
import { useSbomArchitectureT } from '@/i18n/sbomArchitecture';
import { formatSbomDeploymentKey, sbomComponentKeys } from '@/utils/sbomArchitecture';
import { ComponentLifecycleEditor } from '../ComponentLifecycleEditor';
import { ComponentLibraryRequirements } from '../ComponentLibraryRequirements';
import { ComponentLibrarySbom } from '../ComponentLibrarySbom';
import { libraryUsage } from '@/utils/componentLibraryUpdates';
import type { ProductSecurityRequirement } from '@/utils/productSecurityRequirements';
import {
  ASSUMPTION_IDS,
  PROTECTION_PRESET_IDS,
  presetZoneOverride,
  profileLikelihood,
  sanitizeZoneOverride,
  type AssumptionId,
  type ProtectionPresetId,
} from '@/lib/protectionProfile';
import {
  BSI_ACCESS_OPTIONS,
  BSI_INTERFACE_OPTIONS,
  BSI_USER_OPTIONS,
  type BSIAccessRestriction,
  type BSIInterfaceRestriction,
  type BSIUserCapability,
} from '@/data/bsiEnvironment';

const SL_OPTIONS = ['SL-1', 'SL-2', 'SL-3', 'SL-4'] as const;
const PART_OPTIONS = ['4-2', '3-3'] as const;

const HW_TYPES: HardwareComponentType[] = ['ecu', 'sensor', 'actuator', 'gateway', 'hsm', 'obd', 'telematics', 'plc', 'hmi', 'historian', 'rtu', 'custom'];
const SW_TYPES: SoftwareComponentType[] = ['os', 'firmware', 'application', 'library', 'network_service', 'bootloader', 'custom'];
const B_TYPES: BoundaryType[] = ['trust-zone', 'network-segment', 'physical-zone', 'logical-zone', 'cloud-zone'];

const inputClass = 'w-full rounded-lg border border-[#e5e1d8] bg-white px-3 py-1.5 text-sm text-[#1a1917] placeholder-[#c8c0b0] focus:border-[#1e293b] focus:outline-none';
const selectClass = 'w-full rounded-lg border border-[#e5e1d8] bg-white px-3 py-1.5 text-sm text-[#1a1917] focus:border-[#1e293b] focus:outline-none';

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-[#6b6460] mb-1">{label}</label>
      {children}
    </div>
  );
}

interface Props {
  nodeId: string;
  data: NodeData;
  nodeType: string;
  editableVersionId: string | null;
  requirements: ProductSecurityRequirement[];
  onRequirementsChange: (requirements: ProductSecurityRequirement[]) => void;
}

export function OverviewTab({ nodeId, data, nodeType, editableVersionId, requirements, onRequirementsChange }: Props) {
  const { updateNodeData } = useDiagramStore();
  const diagramId = useDiagramStore((state) => state.diagramId);
  const iec62443 = useProjectStore((s) => s.iec62443);
  const operatingProfile = useProjectStore((s) => s.operatingProfile);
  const [label, setLabel] = useState(String(data.label ?? ''));
  const [desc, setDesc] = useState(String(data.description ?? ''));
  const [version, setVersion] = useState(String(data.version ?? ''));
  const tr = useT();
  const ov = tr.overview;
  const mc = useModelCheckT();
  const sbomT = useSbomArchitectureT();
  const { t: pt } = useProtectionProfileT();

  const save = (partial: Partial<NodeData>) => updateNodeData(nodeId, partial);
  const zoneProfile = sanitizeZoneOverride(data.zoneProfile);
  const linkedPackages = sbomComponentKeys(data.sbomComponentKeys);
  const pin = libraryUsage(data);

  return (
    <div className="space-y-4 p-4">
      {data.importOrphan && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <span>{ov.importOrphan}</span>
          <button type="button" onClick={() => save({ importOrphan: undefined })} className="shrink-0 font-semibold underline">
            {ov.clearOrphan}
          </button>
        </div>
      )}
      <Field label={ov.name}>
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          onBlur={() => save({ label })}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save({ label }); } }}
          placeholder={ov.namePlaceholder}
          className={inputClass}
        />
      </Field>

      {linkedPackages.length > 0 && (
        <section className="space-y-2 rounded-lg border border-[#e5e1d8] bg-[#faf9f7] p-3">
          <h3 className="text-xs font-semibold">{sbomT.linkedPackages}</h3>
          <ul className="space-y-1 break-all font-mono text-xs text-[#6b6460]">
            {linkedPackages.map((key) => <li key={key}>{formatSbomDeploymentKey(key)}</li>)}
          </ul>
          {diagramId && <Link href={`/diagram/${encodeURIComponent(diagramId)}?tab=operations`}
            className="text-xs font-medium text-indigo-700 hover:underline">{sbomT.edit}</Link>}
        </section>
      )}
      {editableVersionId && pin && (nodeType === 'hardware' || nodeType === 'software') &&
        <ComponentLibrarySbom key={`${pin.entryId}:${pin.version}:${editableVersionId}`} entryId={pin.entryId}
          original={pin.version} versionId={editableVersionId} nodeId={nodeId} linkedKeys={linkedPackages} />}

      {nodeType !== 'boundary' && (
        <Field label={ov.componentType}>
          <select
            value={String(data.componentType ?? 'custom')}
            onChange={(v) => save({ componentType: v.target.value as HardwareComponentType | SoftwareComponentType })}
            className={selectClass}
          >
            {(nodeType === 'hardware' ? HW_TYPES : SW_TYPES).map((t) => (
              <option key={t} value={t}>{t.replace('_', ' ')}</option>
            ))}
          </select>
        </Field>
      )}

      {nodeType === 'boundary' && (
        <>
          <Field label={ov.boundaryType}>
            <select
              value={String(data.boundaryType ?? 'logical-zone')}
              onChange={(v) => save({ boundaryType: v.target.value as BoundaryType })}
              className={selectClass}
            >
              {B_TYPES.map((t) => (
                <option key={t} value={t}>{t.replace('-', ' ')}</option>
              ))}
            </select>
          </Field>

          <div className="space-y-2.5 rounded-lg border border-[#e5e1d8] bg-[#faf9f7] p-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#6b6460]">{pt.zoneSection.title}</p>
            <div className="flex flex-col gap-1.5 text-xs">
              <label className="flex cursor-pointer items-center gap-2 text-[#1a1714]">
                <input
                  type="radio"
                  name={`zone-mode-${nodeId}`}
                  checked={!zoneProfile}
                  onChange={() => save({ zoneProfile: undefined })}
                />
                <span>{pt.zoneSection.inherit}</span>
              </label>
              {!zoneProfile && (
                <p className="pl-5 text-[11px] text-[#6b6460]">
                  {operatingProfile
                    ? pt.zoneSection.inheritedFrom(pt.presets[operatingProfile.preset].title, profileLikelihood(operatingProfile.bsiEnvironment))
                    : pt.zoneSection.noneOnProduct}
                </p>
              )}
              <label className="flex cursor-pointer items-center gap-2 text-[#1a1714]">
                <input
                  type="radio"
                  name={`zone-mode-${nodeId}`}
                  checked={!!zoneProfile}
                  onChange={() => save({ zoneProfile: presetZoneOverride(operatingProfile?.preset ?? 'protected_ot') })}
                />
                <span>{pt.zoneSection.override}</span>
              </label>
            </div>

            {zoneProfile && (
              <div className="space-y-2 border-t border-[#e5e1d8] pt-2">
                <Field label={pt.presetLabel}>
                  <select
                    value={zoneProfile.preset}
                    onChange={(e) => save({ zoneProfile: presetZoneOverride(e.target.value as ProtectionPresetId) })}
                    className={selectClass}
                  >
                    {PROTECTION_PRESET_IDS.map((p) => (
                      <option key={p} value={p}>{pt.presets[p].title}</option>
                    ))}
                  </select>
                </Field>
                <div className="grid gap-2">
                  <Field label={pt.bsiInterface}>
                    <select
                      value={zoneProfile.bsiEnvironment.interface}
                      onChange={(e) => save({ zoneProfile: { ...zoneProfile, preset: 'custom', bsiEnvironment: { ...zoneProfile.bsiEnvironment, interface: e.target.value as BSIInterfaceRestriction } } })}
                      className={selectClass}
                    >
                      {BSI_INTERFACE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </Field>
                  <Field label={pt.bsiAccess}>
                    <select
                      value={zoneProfile.bsiEnvironment.access}
                      onChange={(e) => save({ zoneProfile: { ...zoneProfile, preset: 'custom', bsiEnvironment: { ...zoneProfile.bsiEnvironment, access: e.target.value as BSIAccessRestriction } } })}
                      className={selectClass}
                    >
                      {BSI_ACCESS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </Field>
                  <Field label={pt.bsiUser}>
                    <select
                      value={zoneProfile.bsiEnvironment.userCapability}
                      onChange={(e) => save({ zoneProfile: { ...zoneProfile, preset: 'custom', bsiEnvironment: { ...zoneProfile.bsiEnvironment, userCapability: e.target.value as BSIUserCapability } } })}
                      className={selectClass}
                    >
                      {BSI_USER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="space-y-1 pt-1">
                  <p className="text-[11px] font-medium text-[#6b6460]">{pt.assumptionsTitle}</p>
                  {ASSUMPTION_IDS.map((aid: AssumptionId) => {
                    const checked = zoneProfile.assumptions.includes(aid);
                    return (
                      <label key={aid} className="flex cursor-pointer items-start gap-2 text-[11px] text-[#3d3a36]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked
                              ? zoneProfile.assumptions.filter((x) => x !== aid)
                              : [...zoneProfile.assumptions, aid];
                            save({ zoneProfile: { ...zoneProfile, assumptions: next } });
                          }}
                          className="mt-0.5 shrink-0"
                        />
                        <span>{pt.assumptions[aid].title}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {nodeType === 'software' && (
        <Field label={ov.version}>
          <input
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            onBlur={() => save({ version })}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save({ version }); } }}
            placeholder={ov.versionPlaceholder}
            className={inputClass}
          />
        </Field>
      )}

      <Field label={ov.description}>
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          onBlur={() => save({ description: desc })}
          placeholder={ov.descPlaceholder}
          rows={3}
          className="w-full rounded-lg border border-[#e5e1d8] bg-white px-3 py-1.5 text-sm text-[#1a1917] placeholder-[#c8c0b0] focus:border-[#1e293b] focus:outline-none resize-none"
        />
      </Field>

      {nodeType !== 'boundary' && (
        <>
          {(nodeType === 'hardware' || nodeType === 'software') &&
            <ComponentLifecycleEditor data={data} nodeId={nodeId} versionId={editableVersionId} />}
          {editableVersionId && data.componentLibrary?.requirementTests && (
            <ComponentLibraryRequirements pin={data.componentLibrary} nodeId={nodeId} versionId={editableVersionId}
              requirements={requirements} onChange={onRequirementsChange} />
          )}
          {iec62443 && <Field label={ov.securityLevel}>
            <select
              value={String(data.securityLevel ?? '')}
              onChange={(v) => save({ securityLevel: v.target.value as NodeData['securityLevel'] })}
              className={selectClass}
            >
              <option value="">{ov.notSet}</option>
              {SL_OPTIONS.map((sl) => (
                <option key={sl} value={sl}>{sl}</option>
              ))}
            </select>
          </Field>}

          <div className="space-y-3 rounded-lg border border-[#e5e1d8] bg-[#faf9f7] p-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-[#6b6460]">{mc.facts.title}</p>
            <Field label={mc.facts.exposure}>
              <select value={String(data.exposure ?? '')} onChange={(v) => save({ exposure: (v.target.value || undefined) as NodeData['exposure'] })} className={selectClass}>
                <option value="">{mc.facts.notSet}</option>
                {(Object.keys(mc.facts.exposureOptions) as Array<keyof typeof mc.facts.exposureOptions>).map((k) => <option key={k} value={k}>{mc.facts.exposureOptions[k]}</option>)}
              </select>
            </Field>
            <Field label={mc.facts.authentication}>
              <select value={String(data.authentication ?? '')} onChange={(v) => save({ authentication: (v.target.value || undefined) as NodeData['authentication'] })} className={selectClass}>
                <option value="">{mc.facts.notSet}</option>
                {(Object.keys(mc.facts.authenticationOptions) as Array<keyof typeof mc.facts.authenticationOptions>).map((k) => <option key={k} value={k}>{mc.facts.authenticationOptions[k]}</option>)}
              </select>
            </Field>
            <label className="flex items-center gap-2 text-xs text-[#3d3a36]">
              <input type="checkbox" checked={!!data.personalData} onChange={(e) => save({ personalData: e.target.checked || undefined })} />
              {mc.facts.personalData}
            </label>
          </div>

          {iec62443 && <Field label={ov.iecPart}>
            <select
              value={String(data.iecPart ?? '4-2')}
              onChange={(v) => save({ iecPart: v.target.value as '4-2' | '3-3' })}
              className={selectClass}
            >
              {PART_OPTIONS.map((p) => (
                <option key={p} value={p}>IEC 62443-{p}</option>
              ))}
            </select>
          </Field>}
        </>
      )}
    </div>
  );
}
