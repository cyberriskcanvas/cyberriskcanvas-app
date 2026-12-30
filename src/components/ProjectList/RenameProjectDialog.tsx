'use client';

import { useState } from 'react';
import { updateProject } from '@/actions/projects';
import { ModalDialog } from '@/components/ui/ModalDialog';
import { usePortfolioT } from '@/i18n/portfolio';

export function RenameProjectDialog({ project, onRenamed, onClose }: {
  project: { id: string; name: string };
  onRenamed: (id: string, name: string) => void;
  onClose: () => void;
}) {
  const { t } = usePortfolioT();
  const [name, setName] = useState(project.name);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const newName = name.trim();

  async function save() {
    if (!newName || saving) return;
    if (newName === project.name) { onClose(); return; }
    setSaving(true);
    setFailed(false);
    try {
      await updateProject(project.id, newName);
      onRenamed(project.id, newName);
    } catch {
      setFailed(true);
      setSaving(false);
    }
  }

  return (
    <ModalDialog title={t.rename.title} closeLabel={t.rename.cancel} onClose={onClose} busy={saving} widthClass="max-w-md">
      <form className="space-y-4 p-5" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label className="block text-sm font-medium">{t.rename.name}
          <input
            autoFocus
            required
            value={name}
            disabled={saving}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 w-full rounded-md border border-[#ded9cf] bg-white px-2.5 py-1.5 text-sm font-normal disabled:opacity-60"
          />
        </label>
        {failed && <p role="alert" className="text-sm text-red-700">{t.rename.failed}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={onClose} className="rounded-md border border-[#ded9cf] px-3 py-1.5 text-sm hover:bg-[#f4f1ec] disabled:opacity-50">
            {t.rename.cancel}
          </button>
          <button type="submit" disabled={saving || !newName} className="rounded-md bg-[#1e293b] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#374151] disabled:opacity-50">
            {saving ? t.rename.saving : t.rename.save}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
