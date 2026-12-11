import { FormEvent, useEffect, useState } from 'react';
import { api, money } from '../api';
import { btn, btnGhost, Card, input } from './ui';

const amounts = (m: Record<string, string>) => Object.entries(m).map(([c, v]) => money(v, c)).join(' · ') || '0';

function Raffle({ s, reload }: { s: any; reload: () => void }) {
  const [open, setOpen] = useState(false), [exp, setExp] = useState<any[]>([]);
  const t = s.tickets, pct = Math.round((t.sold / t.total) * 100);
  const loadExp = () => api(`/admin/raffles/${s.raffle.id}/expenses`).then(setExp);
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as any;
    api(`/admin/raffles/${s.raffle.id}/expenses`, { body: { ...f, spentAt: new Date().toISOString() } }).then(() => { loadExp(); reload(); (e.target as HTMLFormElement).reset(); });
  };
  return (
    <Card title={s.raffle.name}>
      <div className="h-3 overflow-hidden rounded bg-paper" aria-label={`${pct} % vendus`}><div className="h-full bg-cobalt" style={{ width: `${pct}%` }} /></div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <dt className="text-ink/60">Vendus</dt><dd>{t.sold} / {t.total} ({pct} %)</dd>
        <dt className="text-ink/60">Disponibles</dt><dd>{t.available}</dd>
        <dt className="text-ink/60">En vérification</dt><dd>{t.pending}</dd>
        <dt className="text-ink/60">Participants</dt><dd>{s.participants}</dd>
        <dt className="text-ink/60">Confirmé</dt><dd className="font-semibold">{amounts(s.money.confirmed)}</dd>
        <dt className="text-ink/60">En attente</dt><dd>{amounts(s.money.pending)}</dd>
        <dt className="text-ink/60">Refusé</dt><dd>{amounts(s.money.rejected)}</dd>
        <dt className="text-ink/60">Dépenses</dt><dd>{amounts(s.money.expenses)}</dd>
        <dt className="text-ink/60">Bénéfice estimé</dt><dd className="font-semibold">{amounts(s.money.estimatedProfit)}</dd>
      </dl>
      {s.byOperator.length > 0 && <p className="text-sm text-ink/70">{s.byOperator.map((o: any) => `${o.operator} : ${money(o.amount, o.currency)} (${o.count})`).join(' · ')}</p>}
      <div className="flex flex-wrap gap-2">
        <a href={`/api/admin/reports/raffles/${s.raffle.id}/pdf`} className={btnGhost}>Rapport PDF</a>
        <a href={`/api/admin/reports/raffles/${s.raffle.id}/xlsx`} className={btnGhost}>Rapport Excel</a>
        <button onClick={() => { setOpen(!open); loadExp(); }} className={btnGhost}>Dépenses</button>
      </div>
      {open && (
        <div className="space-y-2">
          <ul className="text-sm">{exp.map((x) => <li key={x.id} className="flex gap-2">{x.label} : {money(x.amount, x.currency)}
            <button onClick={() => window.confirm('Supprimer cette dépense ?') && api(`/admin/expenses/${x.id}`, { method: 'DELETE' }).then(() => { loadExp(); reload(); })} className="ml-auto text-alert underline">Supprimer</button></li>)}</ul>
          <form onSubmit={add} className="flex flex-wrap gap-2">
            <input name="label" required minLength={2} placeholder="Libellé" className={`${input} flex-1`} />
            <input name="amount" required inputMode="decimal" pattern="\d+(\.\d{1,2})?" placeholder="Montant" className={`${input} w-28`} />
            <select name="currency" className={`${input} w-24`}><option>USD</option><option>CDF</option></select>
            <button className={btn}>Ajouter</button>
          </form>
        </div>
      )}
    </Card>
  );
}

export default function StatsAdmin() {
  const [d, setD] = useState<any>(null);
  const load = () => api('/admin/stats').then(setD);
  useEffect(() => { load(); }, []);
  if (!d) return <p>Chargement…</p>;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto font-display text-3xl font-bold">Statistiques</h1>
        <a href="/api/admin/reports/general.pdf" className={btnGhost}>Rapport général PDF</a>
        <a href="/api/admin/reports/general.xlsx" className={btnGhost}>Rapport général Excel</a>
      </div>
      <Card title="Toutes tombolas">
        <p>Confirmé : <b>{amounts(d.totals.confirmed)}</b></p>
        <p>Bénéfice estimé : <b>{amounts(d.totals.estimatedProfit)}</b></p>
        <p className="text-xs text-ink/60">USD et CDF ne sont jamais additionnés.</p>
      </Card>
      {d.raffles.map((s: any) => <Raffle key={s.raffle.id} s={s} reload={load} />)}
    </div>
  );
}
