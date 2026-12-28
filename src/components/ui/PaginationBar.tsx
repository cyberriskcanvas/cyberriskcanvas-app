'use client';

export function PaginationBar({
  page,
  totalPages,
  previousLabel,
  nextLabel,
  pageLabel,
  onChange,
  disabled = false,
  className = 'flex items-center justify-between gap-2 text-sm',
  buttonClassName = 'rounded border border-[#e5e1d8] bg-white px-2.5 py-1 font-medium text-[#1a1917] hover:bg-[#faf9f7] disabled:opacity-50',
}: {
  page: number;
  totalPages: number;
  previousLabel: string;
  nextLabel: string;
  pageLabel: string;
  onChange: (page: number) => void;
  disabled?: boolean;
  className?: string;
  buttonClassName?: string;
}) {
  if (totalPages <= 1) return null;
  return (
    <nav className={className}>
      <button type="button" disabled={disabled || page <= 1} onClick={() => onChange(page - 1)} className={buttonClassName}>
        {previousLabel}
      </button>
      <span>{pageLabel}</span>
      <button type="button" disabled={disabled || page >= totalPages} onClick={() => onChange(page + 1)} className={buttonClassName}>
        {nextLabel}
      </button>
    </nav>
  );
}
