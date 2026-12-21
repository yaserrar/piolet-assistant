import { cn } from '~/lib/utils';

export type StampTone = 'active' | 'confirmed' | 'void' | 'neutral';

const tones: Record<StampTone, string> = {
  // The quote waiting for the customer's answer: the one thing the desk watches
  active: 'border-brand/40 text-brand',
  confirmed: 'border-success/35 text-success',
  // Replaced or cancelled: struck through, like a voided slip
  void: 'border-border text-muted-foreground line-through decoration-1',
  neutral: 'border-input text-foreground',
};

/**
 * The back-office signature: every quote and order reference is a small mono stamp, the way references are
 * written on delivery slips. Same shape everywhere; only the ink changes with the state.
 */
export function RefStamp({
  children,
  tone = 'neutral',
  className,
}: {
  children: React.ReactNode;
  tone?: StampTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'tabular inline-flex h-6 shrink-0 items-center rounded-[4px] border px-1.5 font-mono text-xs whitespace-nowrap',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export const quoteTone = (status: string): StampTone =>
  status === 'ACTIVE' ? 'active' : status === 'CONFIRMED' ? 'confirmed' : 'void';

export const quoteStatusLabel: Record<string, string> = {
  ACTIVE: 'En attente du client',
  SUPERSEDED: 'Remplacé',
  CONFIRMED: 'Validé',
  CANCELLED: 'Annulé',
};
