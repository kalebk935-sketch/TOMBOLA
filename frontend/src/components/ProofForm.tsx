import { FormEvent, useState } from 'react';
import { api } from '../api';

const OPERATORS = [['MPESA', 'M-Pesa'], ['AIRTEL_MONEY', 'Airtel Money'], ['ORANGE_MONEY', 'Orange Money']];

type Props = { access: { code: string; phone: string }; total: string; currency: string; onDone: () => void };

export default function ProofForm({ access, total, currency, onDone }: Props) {
  const [operator, setOperator] = useState('MPESA');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const file = form.get('proof') as File;
    if (file.size > 5 * 1024 * 1024) return setErr('Image trop lourde (5 Mo maximum).');
    form.set('code', access.code); form.set('phone', access.phone); form.set('operator', operator);
    setBusy(true); setErr('');
    try { await api('/orders/proof', { form }); onDone(); }
    catch (ex) { setErr((ex as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Opérateur">
        {OPERATORS.map(([v, l]) => (
          <button key={v} type="button" role="radio" aria-checked={operator === v} onClick={() => setOperator(v)}
            className={`rounded border px-2 py-2 text-sm ${operator === v ? 'border-cobalt bg-cobalt text-white' : 'border-ink/20'}`}>{l}</button>
        ))}
      </div>
      <label className="block text-sm">Identifiant de la transaction (dans le SMS de confirmation)
        <input name="transactionRef" required pattern="[A-Za-z0-9.\-]{4,40}" className="mt-1 w-full rounded border border-ink/20 px-3 py-2 uppercase" />
      </label>
      <label className="block text-sm">Numéro qui a payé
        <input name="senderPhone" required type="tel" defaultValue={access.phone} className="mt-1 w-full rounded border border-ink/20 px-3 py-2" />
      </label>
      <label className="block text-sm">Montant envoyé ({currency})
        <input name="amount" required inputMode="decimal" pattern="\d+(\.\d{1,2})?" defaultValue={String(total)} className="mt-1 w-full rounded border border-ink/20 px-3 py-2" />
      </label>
      <label className="block text-sm">Capture d’écran du paiement
        <input name="proof" required type="file" accept="image/jpeg,image/png,image/webp" className="mt-1 block w-full text-sm" />
      </label>
      {err && <p role="alert" className="text-sm text-alert">{err}</p>}
      <button disabled={busy} className="w-full rounded bg-cobalt py-3 font-semibold text-white disabled:opacity-40">{busy ? 'Envoi…' : 'Envoyer la preuve'}</button>
      <p className="text-xs text-ink/60">Après l’envoi, vos numéros restent bloqués jusqu’à la vérification par l’organisateur.</p>
    </form>
  );
}
