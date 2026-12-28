'use client';

import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { useRiskAssessmentT } from '@/i18n/riskAssessment';
import {
  assessmentViewStorageKey, maxAssessmentViewNameLength, readAssessmentSavedView, type AssessmentSavedView,
} from '@/utils/assessmentSavedViews';

function loadViews(storage: Storage, prefix: string) {
  const views: AssessmentSavedView[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key?.startsWith(prefix)) continue;
    const view = readAssessmentSavedView(storage.getItem(key));
    if (view && assessmentViewStorageKey(prefix, view.name) === key) views.push(view);
  }
  return views.sort((a, b) => a.name.localeCompare(b.name));
}

export function AssessmentSavedViews({ prefix, labels, selection, onApply }: {
  prefix: string;
  labels: ReturnType<typeof useRiskAssessmentT>['savedViews'];
  selection: Omit<AssessmentSavedView, 'name'>;
  onApply: (view: AssessmentSavedView) => void;
}) {
  const [views, setViews] = useState<AssessmentSavedView[]>([]);
  const [name, setName] = useState('');
  const [feedback, setFeedback] = useState<'saved' | 'removed' | 'duplicate' | 'storageError' | null>(null);
  const [storageAvailable, setStorageAvailable] = useState(true);

  useEffect(() => {
    function refresh() {
      try {
        setViews(loadViews(window.localStorage, prefix));
        setStorageAvailable(true);
      } catch {
        setViews([]);
        setStorageAvailable(false);
      }
    }
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key.startsWith(prefix)) refresh();
    }
    refresh();
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [prefix]);

  function save() {
    const title = name.trim();
    if (!title) return;
    try {
      const storage = window.localStorage;
      const key = assessmentViewStorageKey(prefix, title);
      if (readAssessmentSavedView(storage.getItem(key))) {
        setFeedback('duplicate');
        return;
      }
      storage.setItem(key, JSON.stringify({ ...selection, name: title }));
      setViews(loadViews(storage, prefix));
      setName('');
      setFeedback('saved');
    } catch {
      setFeedback('storageError');
    }
  }

  function remove(view: AssessmentSavedView) {
    try {
      const storage = window.localStorage;
      storage.removeItem(assessmentViewStorageKey(prefix, view.name));
      setViews(loadViews(storage, prefix));
      setFeedback('removed');
    } catch {
      setFeedback('storageError');
    }
  }

  return (
    <details className="min-w-0 rounded-md border border-[#ded9cf] bg-white text-sm open:basis-full">
      <summary className="cursor-pointer rounded-md px-2.5 py-1.5 font-medium hover:bg-[#eeeae4]">
        {views.length > 0 ? labels.count(views.length) : labels.title}
      </summary>
      <div className="border-t border-[#ded9cf] p-3">
        <p className="text-xs text-[#6b6460]">{storageAvailable ? labels.scope : labels.unavailable}</p>
        {views.length > 0 && (
          <ul className="mt-2 space-y-1">
            {views.map((view) => (
              <li key={view.name} className="flex items-center justify-between gap-2">
                <button type="button" className="min-w-0 break-words text-left font-medium text-indigo-700 hover:underline"
                  aria-label={labels.apply(view.name)} onClick={() => { onApply(view); setFeedback(null); }}>
                  {view.name}
                </button>
                <button type="button" className="shrink-0 rounded p-1 text-[#6b6460] hover:bg-[#f4f1ec] hover:text-red-700"
                  aria-label={labels.remove(view.name)} onClick={() => remove(view)}>
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {storageAvailable && <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); save(); }}>
          <label className="min-w-0 flex-1 text-xs font-medium sm:max-w-64">
            {labels.name}
            <input value={name} maxLength={maxAssessmentViewNameLength}
              className="mt-1 block w-full rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm"
              onChange={(event) => { setName(event.target.value); setFeedback(null); }} />
          </label>
          <button type="submit" className="rounded-md border border-[#ded9cf] px-2.5 py-1.5 text-sm font-medium hover:bg-[#f4f1ec] disabled:opacity-50"
            disabled={!name.trim()}>{labels.save}</button>
        </form>}
        {feedback && <p role="status" className="mt-2 text-xs text-[#6b6460]">{labels[feedback]}</p>}
      </div>
    </details>
  );
}
