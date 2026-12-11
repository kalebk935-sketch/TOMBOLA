import { FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { btn, Card, Field, fromLocalInput, input } from './ui';

export const STATUS: Record<string, string> = { DRAFT: 'Brouillon', SCHEDULED: 'Programmée', OPEN: 'Ouverte', SUSPENDED: 'Suspendue', SOLD_OUT: 'Complète', CLOSED: 'Clôturée', DRAWN: 'Tirée', ARCHIVED: 'Archivée' };

export default function RafflesAdmin() {
  const nav = useNavigate();
  const [list, setList] = useState<any[]>([]), [err, setErr] = useState('');
  useEffect(() => { api('/admin/raffles').then(setList); }, []);

  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('');
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    try {
      const r = await api('/admin/raffles', { body: { name: f.name, ticketCount: +f.ticketCount, endsAt: fromLocalInput(f.endsAt), startsAt: fromLocalInput(f.startsAt) } });
      nav(`/admin/tombolas/${r.id}`);
    } catch (x) { setErr((x as Error).message); }
  }

  return (
    <div className="space-y-5">
      <h1 className="font-display text-3xl font-bold">Tombolas</h1>
      <ul className="divide-y divide-ink/10 rounded bg-white">
        {list.map((r) => (
          <li key={r.id}><Link to={r.id} className="flex justify-between p-4 hover:bg-paper">
            <span className="font-semibold">{r.name}</span><span className="text-sm text-ink/60">{STATUS[r.status]} · {r._count.orders} commandes</span>
          </Link></li>
        ))}
      </ul>
      <Card title="Nouvelle tombola">
        <form onSubmit={create} className="grid gap-3 sm:grid-cols-2">
          <Field label="Nom"><input name="name" required minLength={3} className={input} /></Field>
          <Field label="Nombre de billets"><input name="ticketCount" required type="number" min={1} max={200000} className={input} /></Field>
          <Field label="Ouverture (vide = à la publication)"><input name="startsAt" type="datetime-local" className={input} /></Field>
          <Field label="Clôture"><input name="endsAt" required type="datetime-local" className={input} /></Field>
          {err && <p role="alert" className="text-sm text-alert sm:col-span-2">{err}</p>}
          <button className={`${btn} sm:col-span-2`}>Créer le brouillon</button>
        </form>
      </Card>
    </div>
  );
}
