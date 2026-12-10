import { describe, expect, it } from 'vitest';
import {
  defaultPresetForSystemType,
  presetOperatingProfile,
  presetZoneOverride,
  profileLikelihood,
  renderOperatingProfileText,
  resolveZoneProfile,
  sanitizeOperatingProfile,
  shouldAutoAcceptRisk,
  suggestCraDecision,
} from '../protectionProfile';
import type { DiagramNode } from '@/types';

describe('protectionProfile', () => {
  it('computes expected BSI Annex D likelihoods for presets', () => {
    expect(profileLikelihood(presetOperatingProfile('protected_ot').bsiEnvironment)).toBe(1);
    expect(profileLikelihood(presetOperatingProfile('closed_corporate').bsiEnvironment)).toBe(2);
    expect(profileLikelihood(presetOperatingProfile('shared_network').bsiEnvironment)).toBe(4);
    expect(profileLikelihood(presetOperatingProfile('internet_exposed').bsiEnvironment)).toBe(5);
  });

  it('suggests sensible presets per system type', () => {
    expect(defaultPresetForSystemType('industrial')).toBe('protected_ot');
    expect(defaultPresetForSystemType('vehicle')).toBe('protected_ot');
    expect(defaultPresetForSystemType('iot')).toBe('shared_network');
    expect(defaultPresetForSystemType('web')).toBe('internet_exposed');
  });

  it('sanitizes persisted JSON safely and returns null for empty or unknown presets', () => {
    expect(sanitizeOperatingProfile({})).toBeNull();
    expect(sanitizeOperatingProfile(null)).toBeNull();
    expect(sanitizeOperatingProfile({ preset: 'bogus' })).toBeNull();

    const clean = sanitizeOperatingProfile({
      preset: 'protected_ot',
      bsiEnvironment: { interface: 'physical', access: 'restricted', userCapability: 'invalid' },
      assumptions: ['internal_unencrypted', 'internal_unencrypted', 'unknown_flag'],
      customAssumptions: ['  Door contact monitored  ', '', '   '],
      riskAcceptance: { enabled: true, maxScore: 15, rationale: '  Accepted in cabinet  ' },
    });

    expect(clean).not.toBeNull();
    expect(clean!.bsiEnvironment.interface).toBe('physical');
    // Invalid userCapability falls back to preset default
    expect(clean!.bsiEnvironment.userCapability).toBe('skilled');
    expect(clean!.assumptions).toEqual(['internal_unencrypted']);
    expect(clean!.customAssumptions).toEqual(['Door contact monitored']);
    // BSI §5.14.3 caps automatic acceptance score at 4
    expect(clean!.riskAcceptance.maxScore).toBe(4);
    expect(clean!.riskAcceptance.rationale).toBe('Accepted in cabinet');
  });

  it('resolves zone override over product profile and falls back to product profile otherwise', () => {
    const productProfile = presetOperatingProfile('internet_exposed', 'en');
    const boundaryWithOverride: DiagramNode = {
      id: 'z-cabinet',
      type: 'boundary',
      position: { x: 0, y: 0 },
      data: { label: 'Control Cabinet', boundaryType: 'physical-zone', zoneProfile: presetZoneOverride('protected_ot') },
    };
    const boundaryInherited: DiagramNode = {
      id: 'z-dmz',
      type: 'boundary',
      position: { x: 400, y: 0 },
      data: { label: 'DMZ', boundaryType: 'network-segment' },
    };

    const effCabinet = resolveZoneProfile(productProfile, [boundaryWithOverride, boundaryInherited], 'z-cabinet');
    expect(effCabinet?.source).toBe('zone');
    expect(effCabinet?.preset).toBe('protected_ot');
    expect(effCabinet?.likelihood).toBe(1);
    expect(effCabinet?.zoneLabel).toBe('Control Cabinet');

    const effDmz = resolveZoneProfile(productProfile, [boundaryWithOverride, boundaryInherited], 'z-dmz');
    expect(effDmz?.source).toBe('product');
    expect(effDmz?.preset).toBe('internet_exposed');
    expect(effDmz?.likelihood).toBe(5);
  });

  it('evaluates auto-acceptance strictly against enabled flag and maxScore', () => {
    const ot = presetOperatingProfile('protected_ot', 'de');
    expect(shouldAutoAcceptRisk(ot, 1, 4)).toBe(true);
    expect(shouldAutoAcceptRisk(ot, 2, 2)).toBe(true);
    expect(shouldAutoAcceptRisk(ot, 2, 3)).toBe(false);

    const web = presetOperatingProfile('internet_exposed', 'de');
    expect(shouldAutoAcceptRisk(web, 1, 1)).toBe(false);
  });

  it('provides CRA checklist suggestions and renders Annex II text in DE and EN', () => {
    const ot = presetOperatingProfile('protected_ot', 'de');
    expect(suggestCraDecision('ER.6', ot, 'de')?.status).toBe('partial');
    expect(suggestCraDecision('ER.5', ot, 'de')?.status).toBe('partial');
    expect(suggestCraDecision('ER.11', ot, 'de')?.status).toBe('compliant');
    expect(suggestCraDecision('ER.8', ot, 'de')).toBeNull();

    const withNoPii = { ...ot, assumptions: [...ot.assumptions, 'no_personal_data' as const] };
    expect(suggestCraDecision('ER.8', withNoPii, 'en')?.status).toBe('not-applicable');

    const deText = renderOperatingProfileText(ot, 'de');
    expect(deText).toContain('Vorgesehener Schutzbereich');
    expect(deText).toContain('BSI-Score ≤ 4');

    const enText = renderOperatingProfileText(ot, 'en');
    expect(enText).toContain('Intended protection zone');
    expect(enText).toContain('BSI score ≤ 4');
  });
});
