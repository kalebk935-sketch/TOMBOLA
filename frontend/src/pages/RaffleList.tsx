import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

const LABEL: Record<string, string> = { SCHEDULED: 'Bientôt', OPEN: 'Ventes ouvertes', SUSPENDED: 'Ventes suspendues', SOLD_OUT: 'Complet', CLOSED: 'Ventes terminées', DRAWN: 'Résultats publiés' };

export default function RaffleList() {
  const [items, setItems] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => { api('/raffles').then(setItems).catch((e) => setErr(e.message)); }, []);

  if (err) return <p className="text-alert">{err}</p>;
  if (!items) return <p>Chargement…</p>;
  if (!items.length) return <p>Aucune tombola en cours pour le moment. Revenez bientôt.</p>;
  return (
    <ul className="divide-y divide-ink/10 rounded bg-white">
      {items.map((r) => (
        <li key={r.slug}>
          <Link to={`/t/${r.slug}`} className="flex items-center justify-between gap-4 p-4 hover:bg-paper">
            <div>
              <h2 className="font-display text-xl font-bold">{r.name}</h2>
              <p className="text-sm text-ink/60">{r.ticketCount} billets{r.endsAt && `, fin le ${new Date(r.endsAt).toLocaleDateString('fr-FR')}`}</p>
            </div>
            <span className={`shrink-0 text-sm font-semibold ${r.status === 'OPEN' ? 'text-cobalt' : 'text-ink/50'}`}>{LABEL[r.status]}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
