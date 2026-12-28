'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export function ModalDialog({
  title,
  subtitle,
  closeLabel,
  onClose,
  busy = false,
  widthClass = 'max-w-lg',
  headerExtra,
  children,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  busy?: boolean;
  widthClass?: string;
  headerExtra?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      onClose={() => {
        if (!busy) onClose();
      }}
      className={`m-auto w-[calc(100%-2rem)] ${widthClass} rounded-xl border border-[#e5e1d8] bg-white p-0 text-[#1a1917] shadow-xl backdrop:bg-black/40`}
    >
      <div className="flex items-start justify-between gap-3 border-b border-[#e5e1d8] px-5 py-4">
        <div className="min-w-0">
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-[#6b6460]">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {headerExtra}
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label={closeLabel}
            className="rounded p-1 text-[#6b6460] hover:bg-[#f4f1ec] hover:text-[#1a1917] disabled:opacity-50"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>
      {children}
    </dialog>
  );
}
