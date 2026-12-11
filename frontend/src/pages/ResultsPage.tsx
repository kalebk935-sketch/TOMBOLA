import { FormEvent, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api';

export default function ResultsPage() {
  const { slug } = useParams();
  const [r, setR] = useState<any>(null), [err, setErr] = useState('');
  const [num, setNum] = useState(''), [check, setCheck] = useState<any>(null);
  useEffect(() => { api(`/raffles/${slug}/results`).then(setR).catch((e) => setErr(e.message)); }, [slug]);

  const verify = (e: FormEvent) => { e.preventDefault(); api(`/raffles/${slug}/check`, { body: { number: +num } }).then(setCheck).catch((x) => setErr(x.message)); };

  if (!r) return <p className={err ? 'text-alert' : ''}>{err || 'Chargement…'}</p>;
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="font-display text-4xl font-bold">Résultats : {r.raffle}</h1>
      {!r.draws.length && <p>Le tirage n’a pas encore eu lieu. Revenez après la date annoncée.</p>}
      {r.draws.map((d: any, i: number) => (
        <section key={i} className="rounded bg-white p-5">
          <p className="text-sm text-ink/60">Tirage du {new Date(d.drawnAt).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}</p>
          <ol className="mt-3 divide-y divide-ink/10">
            {d.winners.map((w: any) => (
              <li key={w.rank} className="flex items-center gap-4 py-3">
                <span className="stub w-20 shrink-0 rounded-sm bg-stub py-2 text-center font-display text-2xl font-bold tabular-nums">{w.number}</span>
                <div><p className="font-semibold">{w.rank}. {w.prize}</p>{w.name && <p className="text-sm text-ink/70">{w.name}</p>}</div>
              </li>
            ))}
          </ol>
          {d.proofUrl && <a href={d.proofUrl} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-cobalt underline">Voir le procès-verbal</a>}
        </section>
      ))}
      <form onSubmit={verify} className="flex gap-2 rounded bg-white p-5">
        <input required inputMode="numeric" pattern="\d+" placeholder="Votre numéro" value={num} onChange={(e) => setNum(e.target.value)} className="flex-1 rounded border border-ink/20 px-3 py-2" />
        <button className="rounded bg-cobalt px-4 font-semibold text-white">Vérifier</button>
      </form>
      {check && <p role="status" className="rounded bg-white p-4 font-semibold">{check.won ? `Gagnant : ${check.prizes.map((p: any) => p.title).join(', ')}` : check.message}</p>}
    </div>
  );
}
