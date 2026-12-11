import { ReactNode } from 'react';

export const input = 'w-full rounded border border-ink/20 bg-white px-3 py-2';
export const btn = 'rounded bg-cobalt px-4 py-2 text-sm font-semibold text-white disabled:opacity-40';
export const btnGhost = 'rounded border border-ink/20 px-4 py-2 text-sm font-semibold';

export const Card = ({ title, children }: { title?: string; children: ReactNode }) => (
  <section className="space-y-3 rounded bg-white p-5">{title && <h2 className="font-display text-xl font-bold">{title}</h2>}{children}</section>
);

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="block text-sm"><span className="mb-1 block text-ink/70">{label}</span>{children}</label>
);

/** Convertit une date ISO pour <input type="datetime-local"> (heure locale). */
export const toLocalInput = (iso?: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : undefined);
