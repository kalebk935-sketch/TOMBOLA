import { useEffect, useState } from 'react';
import { api, money } from '../api';
import { btn, btnGhost, Card, input } from './ui';

const OP: Record<string, string> = { MPESA: 'M-Pesa', AIRTEL_MONEY: 'Airtel Money', ORANGE_MONEY: 'Orange Money' };

function Review({ p, onDone }: { p: any; onDone: () => void }) {
  const [proof, setProof] = useState(''), [checked, setChecked] = useState(false), [reason, setReason] = useState('');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const mismatch = Number(p.amount) !== Number(p.order.total);
  const act = (path: string, body: object) => { setBusy(true); setErr(''); api(`/admin/payments/${p.id}/${path}`, { body }).then(onDone).catch((e) => setErr(e.message)).finally(() => setBusy(false)); };

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-display text-xl font-bold">{p.order.code}</p>
        <p className="text-sm text-ink/60">{p.order.raffle.name} · {new Date(p.createdAt).toLocaleString('fr-FR')}</p>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-ink/60">Participant</dt><dd>{p.order.participant.fullName} ({p.order.participant.phone})</dd>
        <dt className="text-ink/60">Opérateur</dt><dd>{OP[p.operator]} depuis {p.senderPhone}</dd>
        <dt className="text-ink/60">Transaction</dt><dd className="font-mono font-semibold">{p.transactionRef}</dd>
        <dt className="text-ink/60">Montant déclaré</dt><dd className={mismatch ? 'font-bold text-alert' : ''}>{money(p.amount, p.currency)}{mismatch && ` (attendu : ${money(p.order.total, p.order.currency)})`}</dd>
        <dt className="text-ink/60">Billets</dt><dd>{p.order.quantity}</dd>
      </dl>
      {proof ? <img src={proof} alt="Capture du paiement" className="max-h-96 rounded border" />
        : <button onClick={() => api(`/admin/payments/${p.id}/proof`).then((r) => setProof(r.url))} className={btnGhost}>Voir la capture</button>}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} className="mt-1" />
        J’ai vérifié cette transaction sur le compte {OP[p.operator]} : référence et montant reçus.
      </label>
      <div className="flex flex-wrap gap-2">
        <button disabled={!checked || busy} onClick={() => act('approve', { verifiedOnOperatorAccount: true })} className={btn}>Valider</button>
        <input placeholder="Motif du refus" value={reason} onChange={(e) => setReason(e.target.value)} className={`${input} flex-1`} />
        <button disabled={reason.length < 5 || busy} onClick={() => window.confirm('Refuser ? Les billets seront libérés.') && act('reject', { reason })} className={`${btnGhost} text-alert`}>Refuser</button>
      </div>
      {err && <p role="alert" className="text-sm text-alert">{err}</p>}
    </Card>
  );
}

export default function PaymentsAdmin() {
  const [list, setList] = useState<any[] | null>(null);
  const load = () => api('/admin/payments?status=SUBMITTED').then(setList);
  useEffect(() => { load(); }, []);
  if (!list) return <p>Chargement…</p>;
  return (
    <div className="space-y-4">
      <h1 className="font-display text-3xl font-bold">Paiements à vérifier ({list.length})</h1>
      {!list.length && <p>Aucun paiement en attente.</p>}
      {list.map((p) => <Review key={p.id} p={p} onDone={load} />)}
    </div>
  );
}
