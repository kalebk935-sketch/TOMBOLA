import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, lastOrder, money } from '../api';
import { Countdown, useRemaining } from '../components/Countdown';
import ProofForm from '../components/ProofForm';

const STATUS: Record<string, string> = {
  RESERVED: 'En attente de paiement', PENDING_VERIFICATION: 'Preuve reçue, vérification en cours', CONFIRMED: 'Payé et confirmé',
  REJECTED: 'Paiement refusé', EXPIRED: 'Réservation expirée', CANCELLED: 'Annulée',
};

export default function OrderPage() {
  const init = (useLocation().state as any) ?? lastOrder.get() ?? { code: '', phone: '' };
  const [code, setCode] = useState(init.code), [phone, setPhone] = useState(init.phone);
  const [o, setO] = useState<any>(null), [tickets, setTickets] = useState<any>(null), [notifs, setNotifs] = useState<any[]>([]);
  const [err, setErr] = useState('');
  const access = { code, phone };

  async function load(c = code, p = phone) {
    try {
      const order = await api('/orders/access', { body: { code: c, phone: p } });
      setO(order); lastOrder.save(c, p);
      setNotifs(await api('/orders/notifications', { body: { code: c, phone: p } }));
      if (order.status === 'CONFIRMED') setTickets(await api('/orders/tickets', { body: { code: c, phone: p } }));
    } catch (e) { setErr((e as Error).message); }
  }
  useEffect(() => { if (init.code && init.phone) load(init.code, init.phone); }, []);
  const left = useRemaining(o?.status === 'RESERVED' ? o.reservedUntil : null);

  async function downloadPdf() {
    const res = await fetch('/api/orders/tickets/pdf', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(access) });
    if (!res.ok) return setErr('Téléchargement impossible. Réessayez.');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: `billets-${o.code}.pdf` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function cancel() {
    if (!window.confirm('Annuler cette réservation ? Vos numéros seront libérés.')) return;
    await api('/orders/cancel', { body: access }).then(() => load()).catch((e) => setErr(e.message));
  }

  if (!o) {
    const go = (e: FormEvent) => { e.preventDefault(); setErr(''); load(); };
    return (
      <form onSubmit={go} className="mx-auto max-w-sm space-y-3 rounded bg-white p-5">
        <h1 className="font-display text-2xl font-bold">Retrouver ma commande</h1>
        <input required placeholder="Code de commande (TMB-…)" value={code} onChange={(e) => setCode(e.target.value)} className="w-full rounded border border-ink/20 px-3 py-2 uppercase" />
        <input required type="tel" placeholder="Téléphone utilisé" value={phone} onChange={(e) => setPhone(e.target.value)} className="w-full rounded border border-ink/20 px-3 py-2" />
        {err && <p role="alert" className="text-sm text-alert">{err}</p>}
        <button className="w-full rounded bg-cobalt py-3 font-semibold text-white">Afficher</button>
      </form>
    );
  }

  return (
    <div className="mx-auto max-w-md space-y-5">
      <section className="space-y-3 rounded bg-white p-5">
        <Link to={`/t/${o.raffle.slug}`} className="text-sm text-ink/60 underline-offset-2 hover:underline">{o.raffle.name}</Link>
        <h1 className="font-display text-3xl font-bold">{o.code}</h1>
        <p className="font-semibold">{STATUS[o.status]}</p>
        {o.status === 'RESERVED' && <div><p className="text-sm">Temps restant pour payer</p><Countdown until={o.reservedUntil} /></div>}
        <p>Numéros : <b>{o.numbers.join(', ')}</b></p>
        <p>Total : <b className="font-display text-xl">{money(o.total, o.currency)}</b>
          {+o.discount > 0 && <span className="text-sm text-ink/60"> (remise {money(o.discount, o.currency)})</span>}</p>
        {err && <p role="alert" className="text-sm text-alert">{err}</p>}
      </section>

      {o.status === 'RESERVED' && left > 0 && (
        <section className="space-y-3 rounded bg-white p-5">
          <h2 className="font-display text-xl font-bold">Payer et envoyer la preuve</h2>
          {o.raffle.paymentInstructions && <p className="whitespace-pre-line rounded bg-stub/30 p-3 text-sm">{o.raffle.paymentInstructions}</p>}
          <ProofForm access={access} total={o.total} currency={o.currency} onDone={() => load()} />
          <button onClick={cancel} className="text-sm text-ink/60 underline">Annuler la réservation</button>
        </section>
      )}

      {tickets && (
        <section className="space-y-3 rounded bg-white p-5">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Mes billets</h2>
            <button onClick={downloadPdf} className="rounded bg-cobalt px-4 py-2 text-sm font-semibold text-white">Télécharger le PDF</button>
          </div>
          <ul className="grid grid-cols-3 gap-2">
            {tickets.tickets.map((t: any) => (
              <li key={t.number}><a href={t.verifyUrl} className="stub block rounded-sm bg-stub py-3 text-center font-display text-lg font-bold">{t.number}</a></li>
            ))}
          </ul>
        </section>
      )}

      {notifs.length > 0 && (
        <section className="rounded bg-white p-5">
          <h2 className="mb-2 font-display text-xl font-bold">Notifications</h2>
          <ul className="divide-y divide-ink/10">
            {notifs.map((n) => (
              <li key={n.id} className="py-2">
                <p className={n.readAt ? '' : 'font-semibold'}>{n.title}</p>
                <p className="text-sm text-ink/70">{n.body}</p>
              </li>
            ))}
          </ul>
          <button onClick={() => api('/orders/notifications/read', { body: access }).then(() => load())} className="mt-2 text-sm text-cobalt underline">Tout marquer comme lu</button>
        </section>
      )}
    </div>
  );
}
