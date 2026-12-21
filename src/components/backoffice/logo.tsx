import { cn } from '~/lib/utils';

/** Wordmark plus a flat mark: three boards stacked on a pallet, the thing PIOLET sells. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn('flex items-center gap-2.5 text-foreground', className)}>
      <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
        <rect x="2" y="3" width="16" height="3" rx="1" fill="currentColor" />
        <rect x="2" y="7.5" width="16" height="3" rx="1" fill="currentColor" opacity="0.7" />
        <rect x="2" y="12" width="16" height="3" rx="1" fill="currentColor" opacity="0.45" />
        <rect x="3" y="16.5" width="3" height="2" rx="0.5" fill="currentColor" opacity="0.45" />
        <rect x="14" y="16.5" width="3" height="2" rx="0.5" fill="currentColor" opacity="0.45" />
      </svg>
      <span className="text-[17px] leading-none font-semibold tracking-[0.04em]">PIOLET</span>
    </span>
  );
}
