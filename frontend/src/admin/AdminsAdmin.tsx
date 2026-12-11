import { FormEvent, useEffect, useState } from 'react';
import { api } from '../api';
import { btn, Card, input } from './ui';

export default function AdminsAdmin() {
  const [list, setList] = useState<any[]>([]), [me, setMe] = useState<any>(null), [err, setErr] = useState(''), [msg, setMsg] = useState('');
  const load = () => api('/admins').then(setList);
  useEffect(() => { load(); api('/auth/me').then(setMe); }, []);
  const run = (p: Promise<any>, ok: string) => { setErr(''); setMsg(''); return p.then(() => { setMsg(ok); load(); }).catch((e) => setErr(e.message)); };
  const create = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget));
    run(api('/admins', { body: f }), 'Compte créé. Transmettez le mot de passe en main propre.').then(() => (e.target as HTMLFormElement).reset());
  };
  return (
    <div className="space-y-5">
      <h1 className="font-display text-3xl font-bold">Comptes administrateurs</h1>
      {msg && <p role="status" className="text-sm text-cobalt">{msg}</p>}
      {err && <p role="alert" className="text-sm text-alert">{err}</p>}
      <ul className="divide-y divide-ink/10 rounded bg-white">
        {list.map((a) => (
          <li key={a.id} className="flex flex-wrap items-center gap-2 p-4 text-sm">
            <b>{a.displayName}</b> <span className="text-ink/60">@{a.username}{a.isSuperAdmin && ' · super-admin'}{!a.isActive && ' · désactivé'}</span>
            {me?.isSuperAdmin && a.isActive && a.id !== me.id &&
              <button onClick={() => window.confirm(`Désactiver ${a.displayName} ?`) && run(api(`/admins/${a.id}/deactivate`, { method: 'PATCH' }), 'Compte désactivé')} className="ml-auto text-alert underline">Désactiver</button>}
          </li>
        ))}
      </ul>
      {me?.isSuperAdmin && (
        <Card title="Nouvel administrateur">
          <form onSubmit={create} className="grid gap-2 sm:grid-cols-3">
            <input name="username" required pattern="[a-z0-9._\-]{3,50}" placeholder="identifiant" className={input} />
            <input name="displayName" required minLength={2} placeholder="Nom affiché" className={input} />
            <input name="password" required minLength={10} type="password" autoComplete="new-password" placeholder="Mot de passe (10+)" className={input} />
            <button className={`${btn} sm:col-span-3`}>Créer</button>
          </form>
        </Card>
      )}
    </div>
  );
}
