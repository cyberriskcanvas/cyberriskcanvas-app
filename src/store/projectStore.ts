import { create } from 'zustand';
import type { OperatingProfile } from '@/lib/protectionProfile';

interface VersionState {
  id: string;
  number: number;
  status: 'active' | 'frozen';
  label: string;
  frozenAt: string | null;
  frozenByName: string | null;
}

interface ProjectStore {
  projectId: string | null;
  activeVersion: VersionState | null;
  /** Also assess against IEC 62443 (Security Level, IEC part, IEC tab, IEC page in the PDF). */
  iec62443: boolean;
  /** Product-level operating environment / protection zone & assumptions. */
  operatingProfile: OperatingProfile | null;

  setProject: (state: {
    projectId: string;
    activeVersion: VersionState | null;
    iec62443?: boolean;
    operatingProfile?: OperatingProfile | null;
  }) => void;
  setIec62443: (enabled: boolean) => void;
  setOperatingProfile: (profile: OperatingProfile | null) => void;

  setVersionFrozen: (frozenVersion: VersionState, newActiveVersion: VersionState) => void;
}

export const useProjectStore = create<ProjectStore>((set) => ({
  projectId: null,
  activeVersion: null,
  iec62443: false,
  operatingProfile: null,

  setProject: (state) => set(state),
  setIec62443: (iec62443) => set({ iec62443 }),
  setOperatingProfile: (operatingProfile) => set({ operatingProfile }),

  setVersionFrozen: (_frozenVersion, newActiveVersion) =>
    set({ activeVersion: newActiveVersion }),
}));

// ─── Convenience selectors ────────────────────────────────────────────────────

export function selectIsLocked(store: ProjectStore) {
  return store.activeVersion?.status === 'frozen';
}
