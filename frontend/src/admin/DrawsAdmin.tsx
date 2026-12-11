import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api';
import { btn, btnGhost, Card, Field, fromLocalInput, input } from './ui';

export default function DrawsAdmin() {
  const { id } = useParams();
  const [r, setR] = useState<any>(null), [draws, setDraws] = useState<any[]>([]);
  const [nums, setNums] = useState<Record<string, string>>({}), [when, setWhen] = useState(''), [notes, setNotes] = useState('');
  const [err, setErr] = useState<string[]>([]), [msg, setMsg] = useState('');
  const load = () => { api(`/admin/raffles/${id}`).then(setR); api(`/admin/raffles/${id}/draws`).then(setDraws); };
  useEffect(load, [id]);
  const run = (p: Promise<any>, ok: string) => { setErr([]); setMsg(''); return p.then(() => { setMsg(ok); load(); }).catch((e) => setErr(e.data?.errors ?? [e.message])); };
  if (!r) return <p>Chargement…</p>;
  const free = r.prizes.filter((p: any) => !draws.some((d) => d.winners.some((w: any) => w.prizeId === p.id)));

  const save = () => {
    const winners = free.filter((p: any) => nums[p.id]).map((p: any) => ({ prizeId: p.id, number: +nums[p.id] }));
    run(api(`/admin/raffles/${id}/draws`, { body: { drawnAt: fromLocalInput(when), notes: notes || undefined, winners } }), 'Tirage enregistré (non publié)').then(() => setNums({}));
  };
  const proof = (drawId: string, file?: File) => { if (!file) return; const form = new FormData(); form.set('file', file); run(api(`/admin/draws/${drawId}/proof`, { form }), 'PV joint'); };

  return (
    <div className="space-y-5">
      <h1 className="font-display text-3xl font-bold">Tirages : {r.name}</h1>
      {msg && <p role="status" className="text-sm text-cobalt">{msg}</p>}
      {err.length > 0 && <ul role="alert" className="list-disc pl-5 text-sm text-alert">{err.map((e) => <li key={e}>{e}</li>)}</ul>}

      {draws.map((d) => (
        <Card key={d.id} title={`Tirage du ${new Date(d.drawnAt).toLocaleString('fr-FR')}${d.publishedAt ? ' · publié' : ' · non publié'}`}>
          <ul className="text-sm">{d.winners.map((w: any) => (
            <li key={w.id}><b>{w.prize.rank}. {w.prize.title}</b> : n° {w.ticket.number}, {w.ticket.currentOrder?.participant.fullName} ({w.ticket.currentOrder?.participant.phone}), commande {w.ticket.currentOrder?.code}</li>
          ))}</ul>
          <p className="text-xs text-ink/60">Saisi par {d.recordedBy.displayName}</p>
          {!d.publishedAt && (
            <div className="flex flex-wrap gap-2">
              <label className={`${btnGhost} cursor-pointer`}>Joindre le PV<input type="file" accept="image/*" hidden onChange={(e) => proof(d.id, e.target.files?.[0])} /></label>
              <button onClick={() => window.confirm('Publier ? Les résultats deviennent publics et définitifs.') && run(api(`/admin/draws/${d.id}/publish`, { method: 'POST' }), 'Résultats publiés')} className={btn}>Publier</button>
              <button onClick={() => window.confirm('Supprimer ce tirage pour le ressaisir ?') && run(api(`/admin/draws/${d.id}`, { method: 'DELETE' }), 'Tirage supprimé')} className={`${btnGhost} text-alert`}>Supprimer</button>
            </div>
          )}
        </Card>
      ))}

      {free.length > 0 && (
        <Card title="Saisir les numéros gagnants">
          <p className="text-sm text-ink/70">Les ventes doivent être clôturées et tous les paiements traités. Laissez vide un lot non encore tiré.</p>
          {free.map((p: any) => (
            <div key={p.id} className="flex items-center gap-3">
              <span className="flex-1 text-sm"><b>{p.rank}.</b> {p.title}</span>
              <input inputMode="numeric" placeholder="N° gagnant" value={nums[p.id] ?? ''} onChange={(e) => setNums({ ...nums, [p.id]: e.target.value.replace(/\D/g, '') })} className={`${input} w-32`} />
            </div>
          ))}
          <Field label="Date et heure du tirage"><input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={input} /></Field>
          <Field label="Notes (lieu, témoins, huissier…)"><textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={input} /></Field>
          <button disabled={!when || !Object.values(nums).some(Boolean)} onClick={save} className={btn}>Vérifier et enregistrer</button>
        </Card>
      )}
    </div>
  );
}
