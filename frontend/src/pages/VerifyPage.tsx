import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../api';

export default function VerifyPage() {
  const { code } = useParams();
  const [v, setV] = useState<any>(null), [err, setErr] = useState('');
  useEffect(() => { api(`/verify/${code}`).then(setV).catch((e) => setErr(e.message)); }, [code]);
  if (!v) return <p className={err ? 'text-alert' : ''}>{err || 'Vérification…'}</p>;
  return (
    <div className={`mx-auto max-w-sm rounded border-t-8 bg-white p-6 text-center ${v.valid ? 'border-cobalt' : 'border-alert'}`}>
      <p className="font-display text-2xl font-bold">{v.valid ? 'Billet valide' : 'Billet non valide'}</p>
      {v.number !== undefined && <p className="font-display text-6xl font-bold tabular-nums">{v.number}</p>}
      {v.raffle && <Link to={`/t/${v.raffleSlug}`} className="text-ink/70 underline">{v.raffle}</Link>}
      <p className="mt-3">{v.message}</p>
      {v.prizes?.map((p: any) => <p key={p.rank} className="mt-3 rounded bg-stub p-2 font-semibold">Gagnant : {p.title}</p>)}
    </div>
  );
}
