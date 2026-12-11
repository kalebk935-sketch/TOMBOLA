import { FormEvent, useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { api } from '../api';
import { btn, input } from './ui';

export function AdminLogin() {
  const nav = useNavigate();
  const [u, setU] = useState(''), [p, setP] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('/auth/login', { body: { username: u, password: p } }); nav('/admin'); }
    catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  }
  return (
    <form onSubmit={submit} className="mx-auto mt-10 max-w-sm space-y-3 rounded bg-white p-6">
      <h1 className="font-display text-2xl font-bold">Administration</h1>
      <input required autoComplete="username" placeholder="Identifiant" value={u} onChange={(e) => setU(e.target.value)} className={input} />
      <input required type="password" autoComplete="current-password" placeholder="Mot de passe" value={p} onChange={(e) => setP(e.target.value)} className={input} />
      {err && <p role="alert" className="text-sm text-alert">{err}</p>}
      <button disabled={busy} className={`${btn} w-full py-3`}>{busy ? 'Connexion…' : 'Se connecter'}</button>
    </form>
  );
}

const link = ({ isActive }: { isActive: boolean }) => `rounded px-3 py-2 text-sm font-semibold ${isActive ? 'bg-ink text-white' : 'hover:bg-white'}`;

export function AdminLayout() {
  const nav = useNavigate();
  const [me, setMe] = useState<any>(null);
  const [pending, setPending] = useState(0);
  useEffect(() => {
    api('/auth/me').then(setMe).catch(() => nav('/admin/connexion', { replace: true }));
    const count = () => api('/admin/notifications?unread=1').then((n) => setPending(n.length)).catch(() => {});
    count(); const id = setInterval(count, 30_000);
    return () => clearInterval(id);
  }, []);
  if (!me) return <p>Chargement…</p>;
  const logout = () => api('/auth/logout', { method: 'POST' }).finally(() => nav('/admin/connexion'));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1">
        <NavLink to="paiements" className={link}>Paiements</NavLink>
        <NavLink to="tombolas" className={link}>Tombolas</NavLink>
        <NavLink to="statistiques" className={link}>Statistiques</NavLink>
        <NavLink to="comptes" className={link}>Comptes</NavLink>
        {pending > 0 && <span className="rounded-full bg-alert px-2 text-xs font-bold text-white" title="Notifications non lues">{pending}</span>}
        <span className="ml-auto text-sm text-ink/60">{me.displayName}</span>
        <button onClick={logout} className="text-sm underline">Déconnexion</button>
      </div>
      <Outlet />
    </div>
  );
}
