import { describe, expect, it } from 'vitest';
import { presetOperatingProfile } from '../protectionProfile';
import { captureReleaseCompliance, readReleaseCompliance } from '../releaseCompliance';

describe('release compliance snapshots', () => {
  it('captures effective decisions and the operating profile without sharing mutable settings', () => {
    const organisation = {
      'VH.5': { status: 'partial', note: 'Previous policy' },
      'VH.6': { status: 'compliant', note: 'Inherited reporting contact' },
      'ER.5': { status: 'compliant' },
    };
    const project = { 'VH.5': { status: 'compliant', note: 'Product policy' } };
    const profile = presetOperatingProfile('protected_ot', 'en');
    profile.customAssumptions = ['Physical access is supervised.'];

    const snapshot = captureReleaseCompliance(organisation, project, profile);
    organisation['VH.6'].note = 'New contact';
    project['VH.5'].status = 'non-compliant';
    profile.customAssumptions.push('New assumption');

    expect(readReleaseCompliance(JSON.parse(JSON.stringify(snapshot)))).toEqual({
      schemaVersion: 1,
      checklist: {
        'VH.5': { status: 'compliant', note: 'Product policy' },
        'VH.6': { status: 'compliant', note: 'Inherited reporting contact' },
      },
      operatingProfile: { ...profile, customAssumptions: ['Physical access is supervised.'] },
    });
  });

  it('distinguishes captured empty settings from a release without a snapshot', () => {
    expect(readReleaseCompliance(null)).toBeNull();
    expect(readReleaseCompliance({})).toBeNull();
    expect(readReleaseCompliance(captureReleaseCompliance(undefined, {}, {}))).toEqual({
      schemaVersion: 1, checklist: {}, operatingProfile: null,
    });
  });
});
