import { useMemo, useState } from 'react';

const BLOCK = 100;

type Props = { first: number; count: number; taken: Set<number>; selected: Set<number>; max: number; onToggle: (n: number) => void };

/** Grille par blocs de 100 numéros : reste rapide même avec des milliers de billets. */
export default function TicketGrid({ first, count, taken, selected, max, onToggle }: Props) {
  const blocks = Math.ceil(count / BLOCK);
  const [block, setBlock] = useState(0);
  const nums = useMemo(() => {
    const start = first + block * BLOCK;
    return Array.from({ length: Math.min(BLOCK, count - block * BLOCK) }, (_, i) => start + i);
  }, [first, count, block]);

  return (
    <div>
      {blocks > 1 && (
        <label className="mb-3 flex items-center gap-2 text-sm">
          Numéros
          <select className="rounded border border-ink/20 bg-white px-2 py-1" value={block} onChange={(e) => setBlock(+e.target.value)}>
            {Array.from({ length: blocks }, (_, b) => (
              <option key={b} value={b}>{first + b * BLOCK} à {Math.min(first + (b + 1) * BLOCK - 1, first + count - 1)}</option>
            ))}
          </select>
        </label>
      )}
      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
        {nums.map((n) => {
          const isTaken = taken.has(n), isSel = selected.has(n), full = !isSel && selected.size >= max;
          return (
            <button key={n} type="button" disabled={isTaken || full} onClick={() => onToggle(n)} aria-pressed={isSel}
              aria-label={`Numéro ${n}${isTaken ? ', déjà pris' : ''}`}
              className={`stub h-12 rounded-sm font-display text-base font-semibold tabular-nums transition-colors
                ${isTaken ? 'cursor-not-allowed bg-ink/5 text-ink/25 line-through' : isSel ? 'bg-stub text-ink' : 'bg-white hover:bg-cobalt/10'}
                ${full && !isTaken ? 'opacity-50' : ''}`}>
              {n}
            </button>
          );
        })}
      </div>
    </div>
  );
}
