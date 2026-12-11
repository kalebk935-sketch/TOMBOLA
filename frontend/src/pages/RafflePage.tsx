import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, lastOrder, money } from '../api';
import TicketGrid from '../components/TicketGrid';

export default function RafflePage() {
  const { slug } = useParams();
  const nav = useNavigate();
  const [r, setR] = useState<any>(null);
  const [taken, setTaken] = useState<Set<number>>(new Set());
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [currency, setCurrency] = useState('');
  const [name, setName] = useState(''), [phone, setPhone] = useState('');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);

  const loadGrid = () => api(`/raffles/${slug}/tickets`).then((g) => setTaken(new Set(g.taken)));
  useEffect(() => {
    api(`/raffles/${slug}`).then((d) => { setR(d); setCurrency(d.currencies[0]?.currency ?? ''); }).catch((e) => setErr(e.message));
    loadGrid();
    const id = setInterval(loadGrid, 20_000); // la grille se met à jour toute seule
    return () => clearInterval(id);
  }, [slug]);

  if (!r) return <p className={err ? 'text-alert' : ''}>{err || 'Chargement…'}</p>;
  const price = r.currencies.find((c: any) => c.currency === currency);
  const open = r.status === 'OPEN';

  const toggle = (n: number) => setSel((s) => { const x = new Set(s); x.has(n) ? x.delete(n) : x.add(n); return x; });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const res = await api(`/raffles/${slug}/reservations`, { body: { fullName: name, phone, currency, numbers: [...sel] } });
      lastOrder.save(res.code, phone);
      nav('/commande', { state: { code: res.code, phone } });
    } catch (e) {
      const ex = e as ApiError;
      if (ex.data?.taken) { // numéros pris entre-temps : on les retire de la sélection
        setSel((s) => new Set([...s].filter((n) => !ex.data.taken.includes(n))));
        await loadGrid();
      }
      setErr(ex.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
      <section>
        <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl">{r.name}</h1>
        {r.description && <p className="mt-3 max-w-prose text-ink/80">{r.description}</p>}
        <p className="mt-2 text-sm text-ink/60">{r.availableTickets} billets disponibles sur {r.ticketCount}</p>
        {['CLOSED', 'DRAWN'].includes(r.status) && <Link to={`/t/${slug}/resultats`} className="mt-3 inline-block font-semibold text-cobalt underline">Voir les résultats</Link>}

        {r.prizes.length > 0 && (
          <ol className="mt-6 space-y-1">
            {r.prizes.map((p: any) => <li key={p.rank}><span className="font-display font-bold">{p.rank}.</span> {p.title}</li>)}
          </ol>
        )}

        <h2 className="mt-8 mb-3 font-display text-2xl font-bold">Choisissez vos numéros</h2>
        {!open && <p className="mb-3 rounded bg-white p-3 text-sm">Les ventes ne sont pas ouvertes pour cette tombola.</p>}
        <TicketGrid first={r.firstNumber} count={r.ticketCount} taken={taken} selected={sel} max={open ? r.maxPerOrder : 0} onToggle={toggle} />
      </section>

      <aside className="lg:sticky lg:top-4 lg:self-start">
        <form onSubmit={submit} className="space-y-3 rounded bg-white p-4">
          <p className="font-display text-lg font-bold">{sel.size} billet{sel.size > 1 ? 's' : ''} choisi{sel.size > 1 ? 's' : ''}</p>
          {sel.size > 0 && <p className="text-sm text-ink/70">{[...sel].sort((a, b) => a - b).join(', ')}</p>}
          {r.currencies.length > 1 && (
            <div className="flex gap-2">
              {r.currencies.map((c: any) => (
                <button key={c.currency} type="button" onClick={() => setCurrency(c.currency)} aria-pressed={currency === c.currency}
                  className={`flex-1 rounded border px-3 py-2 text-sm ${currency === c.currency ? 'border-cobalt bg-cobalt text-white' : 'border-ink/20'}`}>
                  Payer en {c.currency}
                </button>
              ))}
            </div>
          )}
          {price && <p className="text-sm">Prix unitaire : <b>{money(price.unitPrice, currency)}</b>. Total estimé : <b>{money(+price.unitPrice * sel.size, currency)}</b></p>}
          <input required minLength={3} placeholder="Nom complet" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded border border-ink/20 px-3 py-2" />
          <input required type="tel" inputMode="tel" placeholder="Téléphone (ex. 0812345678)" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded border border-ink/20 px-3 py-2" />
          {err && <p role="alert" className="text-sm text-alert">{err}</p>}
          <button disabled={!open || busy || sel.size < r.minPerOrder} className="w-full rounded bg-cobalt py-3 font-semibold text-white disabled:opacity-40">
            {busy ? 'Réservation…' : 'Réserver pendant 10 minutes'}
          </button>
          <p className="text-xs text-ink/60">Vous aurez 10 minutes pour payer et envoyer la preuve. Promotions éventuelles appliquées au total final.</p>
        </form>
      </aside>
    </div>
  );
}
