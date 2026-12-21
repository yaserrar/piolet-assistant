import { cn } from '~/lib/utils';

type Props = {
  /** Pieces available */
  stock: number;
  /** Of those, pieces sitting in quotes the customer has not validated yet: drawn in site orange on top */
  pending: number;
  /** Scale shared by every stack on the screen, so heights compare */
  maxStock: number;
  /** m² per piece: a 3 m² board is drawn twice as long as a 1.5 m² one */
  areaM2: number;
  kind: 'standard' | 'hydro';
  className?: string;
};

const HEIGHT = 168;
const WIDTH = 220;
const PALLET = 14;
const DEPTH = 16; // top face, seen slightly from above

/**
 * A pallet of plasterboard seen from the yard: one sheet per piece in stock, ivory paper for standard boards and
 * the familiar green for moisture-resistant ones. Sheets promised in open quotes are edged in site orange.
 * Pure SVG, drawn on the server.
 */
export function BoardStack({ stock, pending, maxStock, areaM2, kind, className }: Props) {
  const usable = HEIGHT - PALLET - DEPTH - 4;
  const sheet = Math.max(2, Math.min(5, usable / Math.max(maxStock, 1)));
  const length = Math.round(Math.min(WIDTH - DEPTH - 8, 44 + areaM2 * 48));
  const x0 = Math.round((WIDTH - length - DEPTH) / 2);
  const face = kind === 'hydro' ? 'var(--board-hydro)' : 'var(--board-standard)';
  const edge = kind === 'hydro' ? 'var(--board-hydro-edge)' : 'var(--board-standard-edge)';
  const base = HEIGHT - PALLET;
  const top = base - stock * sheet;
  const pendingFrom = Math.max(0, stock - Math.min(pending, stock));

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      className={cn('h-auto w-full', className)}
      role="img"
      aria-label={`${stock} pièces en stock${pending ? `, dont ${Math.min(pending, stock)} dans des devis en attente` : ''}`}
    >
      {/* ground shadow */}
      <ellipse cx={WIDTH / 2} cy={HEIGHT - 3} rx={length / 2 + 10} ry={3} fill="currentColor" opacity={0.06} />

      {/* pallet: deck, three blocks */}
      <rect x={x0} y={base} width={length} height={4} rx={1} fill="var(--pallet)" />
      {[0, 0.5, 1].map((t) => (
        <rect
          key={t}
          x={x0 + t * (length - 14)}
          y={base + 4}
          width={14}
          height={PALLET - 6}
          rx={1}
          fill="var(--pallet-shade)"
        />
      ))}
      <rect x={x0} y={base + PALLET - 3} width={length} height={3} rx={1} fill="var(--pallet)" />

      {/* sheets, bottom to top: front edge plus the visible side */}
      {Array.from({ length: stock }, (_, i) => {
        const y = base - (i + 1) * sheet;
        const promised = i >= pendingFrom;
        return (
          <g key={i}>
            <path
              d={`M${x0 + length} ${y} l${DEPTH} ${-DEPTH * 0.55} v${sheet} l${-DEPTH} ${DEPTH * 0.55} z`}
              fill={edge}
            />
            <rect
              x={x0}
              y={y}
              width={length}
              height={sheet - (sheet > 2.5 ? 0.6 : 0)}
              fill={promised ? 'var(--brand)' : face}
              opacity={promised ? 0.9 : 1}
            />
          </g>
        );
      })}

      {/* top face of the stack */}
      {stock > 0 && (
        <path
          d={`M${x0} ${top} l${DEPTH} ${-DEPTH * 0.55} h${length} l${-DEPTH} ${DEPTH * 0.55} z`}
          fill={pending > 0 ? 'var(--brand)' : face}
          opacity={pending > 0 ? 0.75 : 0.85}
        />
      )}
    </svg>
  );
}
