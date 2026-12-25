'use client';

import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Shield } from 'lucide-react';
import {
  ASSUMPTION_IDS,
  PROTECTION_PRESET_IDS,
  presetOperatingProfile,
  profileLikelihood,
  type AssumptionId,
  type OperatingProfile,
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
import { useProtectionProfileT } from '@/i18n/protectionProfile';
import { cn } from '@/utils/cn';

interface Props {
  value: OperatingProfile | null;
  onChange: (next: OperatingProfile | null) => void;
  /** Compact layout used inside the SetupWizard (starts with details collapsed). */
  compact?: boolean;
  /** Allow clearing back to null (used in ProductInfoPanel). */
  allowClear?: boolean;
}

const selectCls = 'w-full rounded-lg border border-[#d4cfc8] bg-[#faf9f7] px-2.5 py-1.5 text-xs text-[#1a1714] focus:border-[#4f46e5] focus:outline-none';

export function ProtectionProfileEditor({ value, onChange, compact = false, allowClear = false }: Props) {
  const { t, lang } = useProtectionProfileT();
  const [showAdvanced, setShowAdvanced] = useState(!compact);
  const [rationaleDraft, setRationaleDraft] = useState(value?.riskAcceptance.rationale ?? '');
  const externalRationale = value?.riskAcceptance.rationale ?? '';
  const externalCustom = value?.customAssumptions.join('\n') ?? '';
  const [customDraft, setCustomDraft] = useState(externalCustom);

  useEffect(() => {
    setRationaleDraft(externalRationale);
  }, [externalRationale]);

  useEffect(() => {
    setCustomDraft(externalCustom);
  }, [externalCustom]);

  if (!value) {
    return (
      <div className="rounded-lg border border-dashed border-[#d4cfc8] bg-[#faf9f7] p-3 text-xs text-[#6b6460]">
        <div className="flex items-center justify-between gap-3">
          <span>{t.unset}</span>
          <button
            type="button"
            onClick={() => onChange(presetOperatingProfile('protected_ot', lang))}
            className="shrink-0 rounded-lg bg-[#1e293b] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#374151]"
          >
            {t.configure}
          </button>
        </div>
      </div>
    );
  }

  const likelihood = profileLikelihood(value.bsiEnvironment);

  const selectPreset = (preset: ProtectionPresetId) => {
    const fresh = presetOperatingProfile(preset, lang);
    onChange({
      ...fresh,
      customAssumptions: value.customAssumptions,
    });
  };

  const toggleAssumption = (id: AssumptionId) => {
    const has = value.assumptions.includes(id);
    const assumptions = has ? value.assumptions.filter((x) => x !== id) : [...value.assumptions, id];
    onChange({ ...value, assumptions });
  };

  const updateEnv = (patch: Partial<OperatingProfile['bsiEnvironment']>) => {
    onChange({ ...value, preset: 'custom', bsiEnvironment: { ...value.bsiEnvironment, ...patch } });
  };

  const updateAcceptance = (patch: Partial<OperatingProfile['riskAcceptance']>) => {
    onChange({ ...value, riskAcceptance: { ...value.riskAcceptance, ...patch } });
  };

  const updateCustomAssumptions = (text: string) => {
    const customAssumptions = text.split('\n').map((s) => s.trim().slice(0, 300)).filter(Boolean).slice(0, 10);
    onChange({ ...value, customAssumptions });
  };

  return (
    <div className="space-y-3">
      {/* Preset selector */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-[#6b6460]">{t.presetLabel}</span>
          <span className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
            likelihood <= 2 ? 'bg-green-100 text-green-800' : likelihood === 3 ? 'bg-amber-100 text-amber-800' : 'bg-red-100 text-red-800',
          )}>
            <Shield size={11} />
            {t.likelihoodBadge(likelihood)}
          </span>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {PROTECTION_PRESET_IDS.filter((p) => p !== 'custom').map((preset) => {
            const active = value.preset === preset;
            const l = profileLikelihood(presetOperatingProfile(preset, lang).bsiEnvironment);
            return (
              <button
                key={preset}
                type="button"
                onClick={() => selectPreset(preset)}
                className={cn(
                  'rounded-xl border p-3 text-left transition-all',
                  active
                    ? 'border-[#1e293b] bg-[#1e293b] text-white'
                    : 'border-[#e5e1d8] bg-white text-[#1a1917] hover:border-[#1e293b] hover:bg-[#f4f1ec]',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{t.presets[preset].title}</span>
                  <span className={cn(
                    'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold',
                    active ? 'bg-white/20 text-white' : 'bg-[#f4f1ec] text-[#6b6460]',
                  )}>
                    L={l}
                  </span>
                </div>
                <p className={cn('mt-1 text-[11px] leading-snug', active ? 'text-white/75' : 'text-[#6b6460]')}>
                  {t.presets[preset].desc}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Assumptions & Risk acceptance (collapsible in compact mode) */}
      {compact && (
        <button
          type="button"
          onClick={() => setShowAdvanced((v) => !v)}
          className="flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"
        >
          {showAdvanced ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {t.assumptionsTitle} &amp; {t.acceptanceTitle}
        </button>
      )}

      {showAdvanced && (
        <div className="space-y-3 rounded-xl border border-[#e5e1d8] bg-[#faf9f7] p-3">
          {/* Operating assumptions */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#1a1714]">{t.assumptionsTitle}</p>
            <p className="text-[11px] text-[#6b6460]">{t.assumptionsHint}</p>
            <div className="space-y-1.5 pt-1">
              {ASSUMPTION_IDS.map((id) => {
                const checked = value.assumptions.includes(id);
                return (
                  <label key={id} className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#e5e1d8] bg-white px-2.5 py-2 text-xs hover:border-[#c8c0b0]">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAssumption(id)}
                      className="mt-0.5 shrink-0"
                    />
                    <span>
                      <span className="font-medium text-[#1a1714]">{t.assumptions[id].title}</span>
                      <span className="block text-[11px] text-[#6b6460]">{t.assumptions[id].desc}</span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Risk acceptance rule */}
          <div className="space-y-2 border-t border-[#e5e1d8] pt-3">
            <label className="flex cursor-pointer items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={value.riskAcceptance.enabled}
                onChange={(e) => updateAcceptance({ enabled: e.target.checked })}
                className="mt-0.5 shrink-0"
              />
              <span>
                <span className="font-semibold text-[#1a1714]">{t.acceptanceEnable}</span>
                <span className="block text-[11px] text-[#6b6460]">{t.acceptanceHint}</span>
              </span>
            </label>

            {value.riskAcceptance.enabled && (
              <div className="grid gap-2 pl-5 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] text-[#6b6460]">{t.acceptanceMaxScore}</label>
                  <select
                    value={value.riskAcceptance.maxScore}
                    onChange={(e) => updateAcceptance({ maxScore: Number(e.target.value) })}
                    className={selectCls}
                  >
                    {[1, 2, 3, 4].map((s) => (
                      <option key={s} value={s}>Score ≤ {s}</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-[11px] text-[#6b6460]">{t.acceptanceRationale}</label>
                  <input
                    type="text"
                    value={rationaleDraft}
                    onChange={(e) => setRationaleDraft(e.target.value)}
                    onBlur={() => {
                      const trimmed = rationaleDraft.trim();
                      if (trimmed && trimmed !== value.riskAcceptance.rationale) {
                        updateAcceptance({ rationale: trimmed });
                      }
                    }}
                    maxLength={1000}
                    className={selectCls}
                  />
                </div>
              </div>
            )}
          </div>

          {/* BSI Annex D fine-tuning */}
          {!compact && (
            <div className="space-y-2 border-t border-[#e5e1d8] pt-3">
              <p className="text-xs font-semibold text-[#1a1714]">{t.bsiParamsTitle}</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] text-[#6b6460]">{t.bsiInterface}</label>
                  <select
                    value={value.bsiEnvironment.interface}
                    onChange={(e) => updateEnv({ interface: e.target.value as BSIInterfaceRestriction })}
                    className={selectCls}
                  >
                    {BSI_INTERFACE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#6b6460]">{t.bsiAccess}</label>
                  <select
                    value={value.bsiEnvironment.access}
                    onChange={(e) => updateEnv({ access: e.target.value as BSIAccessRestriction })}
                    className={selectCls}
                  >
                    {BSI_ACCESS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#6b6460]">{t.bsiUser}</label>
                  <select
                    value={value.bsiEnvironment.userCapability}
                    onChange={(e) => updateEnv({ userCapability: e.target.value as BSIUserCapability })}
                    className={selectCls}
                  >
                    {BSI_USER_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#6b6460]">{t.customAssumptionsLabel}</label>
                <textarea
                  value={customDraft}
                  onChange={(e) => setCustomDraft(e.target.value)}
                  onBlur={() => {
                    if (customDraft !== externalCustom) updateCustomAssumptions(customDraft);
                  }}
                  rows={2}
                  placeholder={t.customAssumptionsPlaceholder}
                  className={cn(selectCls, 'resize-none')}
                />
              </div>
            </div>
          )}

          {allowClear && (
            <div className="flex justify-end border-t border-[#e5e1d8] pt-2">
              <button
                type="button"
                onClick={() => onChange(null)}
                className="text-[11px] text-[#9b9590] underline hover:text-[#1a1714]"
              >
                {t.clear}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
