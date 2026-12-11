import { FormEvent, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, money } from '../api';
import { btn, btnGhost, Card, Field, fromLocalInput, input, toLocalInput } from './ui';
import { STATUS } from './RafflesAdmin';

const ACTIONS: Record<string, [string, string][]> = {
  DRAFT: [['publish', 'Publier']], SCHEDULED: [['close', 'Clôturer']], OPEN: [['suspend', 'Suspendre'], ['close', 'Clôturer']],
  SUSPENDED: [['resume', 'Reprendre'], ['close', 'Clôturer']], SOLD_OUT: [['close', 'Clôturer']], CLOSED: [['archive', 'Archiver']], DRAWN: [['archive', 'Archiver']],
};

export default function RaffleEdit() {
  const { id } = useParams();
  const [r, setR] = useState<any>(null), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const load = () => api(`/admin/raffles/${id}`).then(setR);
  useEffect(() => { load(); }, [id]);
  const run = (p: Promise<any>, ok: string) => { setErr(''); setMsg(''); return p.then(() => { setMsg(ok); load(); }).catch((e) => setErr(e.message)); };
  if (!r) return <p>Chargement…</p>;
  const draft = r.status === 'DRAFT';

  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const body: any = { name: f.name, description: f.description, rules: f.rules, paymentInstructions: f.paymentInstructions,
      endsAt: fromLocalInput(f.endsAt), minPerOrder: +f.minPerOrder, maxPerOrder: +f.maxPerOrder, winnerNameDisplay: f.winnerNameDisplay, allowMultipleWins: f.allowMultipleWins === 'on' };
    if (f.startsAt) body.startsAt = fromLocalInput(f.startsAt);
    if (draft) body.ticketCount = +f.ticketCount;
    run(api(`/admin/raffles/${id}`, { method: 'PATCH', body }), 'Enregistré');
  };
  const prices = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const items = ['USD', 'CDF'].filter((c) => f.get(`${c}-price`)).map((c) => ({ currency: c, enabled: f.get(`${c}-on`) === 'on', unitPrice: String(f.get(`${c}-price`)) }));
    run(api(`/admin/raffles/${id}/currencies`, { method: 'PUT', body: { items } }), 'Prix enregistrés');
  };
  const addPrize = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    run(api(`/admin/raffles/${id}/prizes`, { body: { rank: +f.rank, title: f.title } }), 'Lot ajouté').then(() => (e.target as HTMLFormElement).reset());
  };
  const upload = (path: string, file?: File) => {
    if (!file) return;
    const form = new FormData(); form.set('file', file);
    run(api(`/admin/raffles/${id}/${path}`, { form }), 'Image envoyée');
  };
  const cur = (c: string) => r.currencies.find((x: any) => x.currency === c);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-display text-3xl font-bold">{r.name}</h1>
        <span className="rounded bg-ink px-2 py-1 text-xs font-semibold text-white">{STATUS[r.status]}</span>
        <Link to="tirages" className="text-sm font-semibold text-cobalt underline">Tirages</Link>
        {(ACTIONS[r.status] ?? []).map(([a, l]) => (
          <button key={a} onClick={() => window.confirm(`${l} cette tombola ?`) && run(api(`/admin/raffles/${id}/${a}`, { method: 'POST' }), `${l} : fait`)} className={a === 'publish' ? btn : btnGhost}>{l}</button>
        ))}
      </div>
      {msg && <p role="status" className="text-sm text-cobalt">{msg}</p>}
      {err && <p role="alert" className="text-sm text-alert">{err}</p>}

      <Card title="Informations">
        <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
          <Field label="Nom"><input name="name" defaultValue={r.name} className={input} /></Field>
          <Field label="Nombre de billets"><input name="ticketCount" type="number" defaultValue={r.ticketCount} disabled={!draft} className={input} /></Field>
          <Field label="Ouverture"><input name="startsAt" type="datetime-local" defaultValue={toLocalInput(r.startsAt)} className={input} /></Field>
          <Field label="Clôture"><input name="endsAt" type="datetime-local" defaultValue={toLocalInput(r.endsAt)} className={input} /></Field>
          <Field label="Billets min. par commande"><input name="minPerOrder" type="number" min={1} defaultValue={r.minPerOrder} className={input} /></Field>
          <Field label="Billets max. par commande"><input name="maxPerOrder" type="number" min={1} defaultValue={r.maxPerOrder} className={input} /></Field>
          <Field label="Nom des gagnants affiché">
            <select name="winnerNameDisplay" defaultValue={r.winnerNameDisplay} className={input}>
              <option value="FIRST_INITIAL">Prénom + initiale</option><option value="FULL">Nom complet</option><option value="HIDDEN">Masqué</option>
            </select>
          </Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="allowMultipleWins" defaultChecked={r.allowMultipleWins} /> Un billet peut gagner plusieurs lots</label>
          <div className="sm:col-span-2"><Field label="Description"><textarea name="description" rows={3} defaultValue={r.description ?? ''} className={input} /></Field></div>
          <div className="sm:col-span-2"><Field label="Instructions de paiement (numéros marchands)"><textarea name="paymentInstructions" rows={3} defaultValue={r.paymentInstructions ?? ''} placeholder="M-Pesa : 081… au nom de…" className={input} /></Field></div>
          <div className="sm:col-span-2"><Field label="Règlement"><textarea name="rules" rows={4} defaultValue={r.rules ?? ''} className={input} /></Field></div>
          <button className={`${btn} sm:col-span-2`}>Enregistrer</button>
        </form>
      </Card>

      <Card title="Prix">
        <form onSubmit={prices} className="space-y-2">
          {['USD', 'CDF'].map((c) => (
            <div key={c} className="flex items-center gap-3">
              <label className="flex w-28 items-center gap-2 text-sm"><input type="checkbox" name={`${c}-on`} defaultChecked={cur(c)?.enabled ?? c === 'USD'} /> {c}</label>
              <input name={`${c}-price`} inputMode="decimal" placeholder="Prix d’un billet" defaultValue={cur(c)?.unitPrice ?? ''} className={input} />
            </div>
          ))}
          <button className={btn}>Enregistrer les prix</button>
        </form>
      </Card>

      <Card title="Lots">
        <ul className="space-y-2">
          {r.prizes.map((p: any) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
              <b>{p.rank}.</b> {p.title}
              <label className="ml-auto cursor-pointer text-cobalt underline">Photo<input type="file" accept="image/*" hidden onChange={(e) => upload(`prizes/${p.id}/image`, e.target.files?.[0])} /></label>
              <button onClick={() => run(api(`/admin/raffles/${id}/prizes/${p.id}`, { method: 'DELETE' }), 'Lot supprimé')} className="text-alert underline">Supprimer</button>
            </li>
          ))}
        </ul>
        <form onSubmit={addPrize} className="flex gap-2">
          <input name="rank" type="number" min={1} required placeholder="Rang" className={`${input} w-20`} />
          <input name="title" required minLength={2} placeholder="Intitulé du lot" className={input} />
          <button className={btn}>Ajouter</button>
        </form>
      </Card>

      <Card title="Images">
        <div className="flex flex-wrap gap-3">
          {[['logo', 'Logo'], ['banner', 'Bannière'], ['image', 'Image principale']].map(([k, l]) => (
            <label key={k} className={`${btnGhost} cursor-pointer`}>{l}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => upload(`media/${k}`, e.target.files?.[0])} /></label>
          ))}
        </div>
      </Card>

      <Card title="Packs et promotions">
        <ul className="space-y-1 text-sm">
          {r.packs.map((p: any) => <li key={p.id} className="flex gap-2">Pack {p.name} : {p.quantity} billets, {money(p.price, p.currency)}{p.active
            ? <button onClick={() => run(api(`/admin/raffles/${id}/packs/${p.id}`, { method: 'DELETE' }), 'Pack désactivé')} className="ml-auto text-alert underline">Désactiver</button> : ' (désactivé)'}</li>)}
          {r.promotions.map((p: any) => <li key={p.id} className="flex gap-2">Promo {p.name} : {p.discountType === 'PERCENT' ? `-${p.value} %` : `billet à ${money(p.value, p.currency)}`} jusqu’au {new Date(p.endsAt).toLocaleDateString('fr-FR')}{p.active
            ? <button onClick={() => run(api(`/admin/raffles/${id}/promotions/${p.id}`, { method: 'DELETE' }), 'Promotion désactivée')} className="ml-auto text-alert underline">Désactiver</button> : ' (désactivée)'}</li>)}
        </ul>
        <form onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as any;
          run(api(`/admin/raffles/${id}/packs`, { body: { name: f.name, quantity: +f.quantity, currency: f.currency, price: f.price } }), 'Pack ajouté'); }}
          className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <input name="name" required placeholder="Nom du pack" className={input} />
          <input name="quantity" type="number" min={2} required placeholder="Billets" className={input} />
          <select name="currency" className={input}><option>USD</option><option>CDF</option></select>
          <input name="price" required inputMode="decimal" placeholder="Prix du pack" className={input} />
          <button className={btn}>Ajouter le pack</button>
        </form>
        <form onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as any;
          run(api(`/admin/raffles/${id}/promotions`, { body: { name: f.name, currency: f.currency, discountType: f.discountType, value: f.value, startsAt: fromLocalInput(f.startsAt), endsAt: fromLocalInput(f.endsAt) } }), 'Promotion ajoutée'); }}
          className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <input name="name" required placeholder="Nom de la promotion" className={input} />
          <select name="currency" className={input}><option>USD</option><option>CDF</option></select>
          <select name="discountType" className={input}><option value="PERCENT">Remise en %</option><option value="FIXED_UNIT_PRICE">Prix unitaire réduit</option></select>
          <input name="value" required inputMode="decimal" placeholder="Valeur" className={input} />
          <Field label="Début"><input name="startsAt" type="datetime-local" required className={input} /></Field>
          <Field label="Fin"><input name="endsAt" type="datetime-local" required className={input} /></Field>
          <button className={`${btn} col-span-2 self-end`}>Ajouter la promotion</button>
        </form>
      </Card>
    </div>
  );
}
