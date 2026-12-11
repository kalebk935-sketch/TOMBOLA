export class ApiError extends Error {
  constructor(message: string, public status: number, public data: any) { super(message); }
}

export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; form?: FormData } = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: opts.method ?? (opts.body || opts.form ? 'POST' : 'GET'),
    credentials: 'include',
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.form ?? (opts.body ? JSON.stringify(opts.body) : undefined),
  }).catch(() => { throw new ApiError('Connexion impossible. Vérifiez votre accès Internet.', 0, null); });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const m = data?.message;
    const msg = typeof m === 'string' ? m : Array.isArray(m) ? m.join('. ') : m?.message ?? 'Une erreur est survenue';
    throw new ApiError(msg, res.status, typeof m === 'object' ? m : data);
  }
  return data as T;
}

export const money = (v: string | number, cur: string) =>
  `${Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${cur === 'CDF' ? 'FC' : '$'}`;

/** Dernière commande, pour la retrouver après fermeture de l'app. */
export const lastOrder = {
  save: (code: string, phone: string) => { try { localStorage.setItem('tmb:last', JSON.stringify({ code, phone })); } catch {} },
  get: (): { code: string; phone: string } | null => { try { return JSON.parse(localStorage.getItem('tmb:last') ?? 'null'); } catch { return null; } },
};
