'use client';

import { useState } from 'react';
import { confirmLibraryReview } from '@/actions/componentLibrary';
import { useComponentLibraryT } from '@/i18n/componentLibrary';
import { useDiagramStore } from '@/store/diagramStore';
import type { LibraryReviewNotice, NodeData } from '@/types';
import { libraryUsage, preserveLibraryUpdates } from '@/utils/componentLibraryUpdates';

export function ComponentLibraryReviews({ componentId, versionId, data, onOpen }: {
  componentId: string; versionId: string | null; data: NodeData; onOpen: (tab: 'risks' | 'security-tests') => void;
}) {
  const t = useComponentLibraryT();
  const diagramId = useDiagramStore((state) => state.diagramId);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const rows = (libraryUsage(data)?.reviewNotices ?? []).flatMap((notice) => {
    if (notice.reviewedAt) return [];
    switch (notice.kind) {
      case 'risk': {
        const risk = data.risks?.find(({ id }) => id === notice.id);
        if (!risk) return [];
        return [{ notice, title: data.threats?.find(({ id }) => id === risk.threatId)?.name ?? risk.id, rerun: false }];
      }
      case 'measure': {
        const measure = data.measures?.find(({ id }) => id === notice.id);
        return measure ? [{ notice, title: measure.title, rerun: false }] : [];
      }
      case 'test': {
        const test = data.securityTests?.find(({ id }) => id === notice.id);
        return test ? [{ notice, title: test.title, rerun: notice.previousStatus !== undefined && test.status === 'untested' }] : [];
      }
    }
  });

  async function confirm({ kind, id, revision }: LibraryReviewNotice) {
    if (!diagramId || !versionId || pending) return;
    setError(false);
    setPending(true);
    try {
      const result = await confirmLibraryReview({ componentId, diagramId, versionId, kind, id, revision });
      const store = useDiagramStore.getState();
      const node = store.diagramId === diagramId && store.nodes.find(({ id: nodeId }) => nodeId === componentId);
      if (result.status === 'saved') {
        if (node) store.updateNodeData(componentId, preserveLibraryUpdates(node.data, result.updates));
      } else setError(true);
    } catch { setError(true); }
    finally { setPending(false); }
  }

  if (!rows.length) return null;
  return (
    <details className="shrink-0 border-b border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-950">
      <summary className="cursor-pointer font-medium">{t.reviewNotices(rows.length)}</summary>
      <ul className="mt-1 max-h-40 divide-y divide-amber-100 overflow-auto">
        {rows.map(({ notice, title, rerun }) => <li key={`${notice.kind}:${notice.id}`} className="space-y-1 py-2">
          <button type="button" className="block break-words text-left font-medium underline"
            onClick={() => onOpen(notice.kind === 'test' ? 'security-tests' : 'risks')}>
            {t.affected[notice.kind]} · {title} · v{notice.version}
          </button>
          <p>{rerun ? t.rerunTest : t.reviewEvidence}</p>
          {!rerun && versionId && <button type="button" className="rounded border border-amber-300 bg-white px-2 py-1 hover:bg-amber-100 disabled:opacity-50"
            disabled={pending} onClick={() => void confirm(notice)}>{t.confirmReview}</button>}
        </li>)}
      </ul>
      {error && <p role="alert" className="mt-1">{t.reviewFailed}</p>}
    </details>
  );
}
