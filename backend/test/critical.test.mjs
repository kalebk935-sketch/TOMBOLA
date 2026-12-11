// Tests des points critiques contre une API en marche (base de TEST, jamais la production).
// Lancement : API_URL=http://localhost:3000/api ADMIN_USER=admin ADMIN_PASS=... node --test test/critical.test.mjs
// Requiert le stockage S3 configuré (envoi d'une preuve).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API_URL ?? 'http://localhost:3000/api';
let cookie = '';
const call = async (path, { method = 'GET', body, form } = {}) => {
  const res = await fetch(API + path, { method: body || form ? (method === 'GET' ? 'POST' : method) : method,
    headers: { cookie, ...(body && { 'Content-Type': 'application/json' }) }, body: form ?? (body && JSON.stringify(body)) });
  const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
  return { status: res.status, data: await res.json().catch(() => null) };
};
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const ctx = {};

test('connexion admin', async () => {
  assert.equal((await call('/auth/login', { body: { username: process.env.ADMIN_USER, password: process.env.ADMIN_PASS } })).status, 200);
});

test('préparation d’une tombola de test', async () => {
  const r = await call('/admin/raffles', { body: { name: `Test ${Date.now()}`, ticketCount: 20, endsAt: new Date(Date.now() + 3600e3).toISOString() } });
  ctx.raffle = r.data;
  await call(`/admin/raffles/${ctx.raffle.id}/currencies`, { method: 'PUT', body: { items: [{ currency: 'USD', enabled: true, unitPrice: '1' }] } });
  await call(`/admin/raffles/${ctx.raffle.id}/prizes`, { body: { rank: 1, title: 'Lot test' } });
  assert.equal((await call(`/admin/raffles/${ctx.raffle.id}/publish`, { method: 'POST' })).data.status, 'OPEN');
});

test('8 réservations simultanées (limite anti-abus : 10/min par IP) du même numéro → une seule réussit', async () => {
  const tries = await Promise.all(Array.from({ length: 8 }, (_, i) =>
    call(`/raffles/${ctx.raffle.slug}/reservations`, { body: { fullName: `Testeur ${i}`, phone: `08100000${String(i).padStart(2, '0')}`, currency: 'USD', numbers: [7] } })));
  const ok = tries.filter((t) => t.status === 201);
  assert.equal(ok.length, 1, 'exactement une réservation acceptée');
  ctx.order = { code: ok[0].data.code, phone: `08100000${String(tries.indexOf(ok[0])).padStart(2, '0')}` };
});

test('preuve puis double validation simultanée → une seule passe', async () => {
  const form = new FormData();
  Object.entries({ ...ctx.order, operator: 'MPESA', transactionRef: `TEST${Date.now()}`, senderPhone: ctx.order.phone, amount: '1' }).forEach(([k, v]) => form.set(k, v));
  form.set('proof', new Blob([PNG], { type: 'image/png' }), 'p.png');
  assert.equal((await call('/orders/proof', { form })).status, 200);
  ctx.ref = form.get('transactionRef');
  const pay = (await call('/admin/payments?status=SUBMITTED')).data.find((p) => p.order.code === ctx.order.code);
  const [a, b] = await Promise.all([1, 2].map(() => call(`/admin/payments/${pay.id}/approve`, { body: { verifiedOnOperatorAccount: true } })));
  assert.deepEqual([a.status, b.status].sort(), [204, 409]);
});

test('identifiant de transaction réutilisé → refusé', async () => {
  const r = await call(`/raffles/${ctx.raffle.slug}/reservations`, { body: { fullName: 'Autre', phone: '0819999999', currency: 'USD', numbers: [8] } });
  const form = new FormData();
  Object.entries({ code: r.data.code, phone: '0819999999', operator: 'MPESA', transactionRef: ctx.ref, senderPhone: '0819999999', amount: '1' }).forEach(([k, v]) => form.set(k, v));
  form.set('proof', new Blob([PNG], { type: 'image/png' }), 'p.png');
  assert.equal((await call('/orders/proof', { form })).status, 409);
});

test('billet vendu → indisponible dans la grille et tirage d’un billet non payé refusé', async () => {
  assert.ok((await call(`/raffles/${ctx.raffle.slug}/tickets`)).data.taken.includes(7));
  await call(`/admin/raffles/${ctx.raffle.id}/close`, { method: 'POST' });
  const prize = (await call(`/admin/raffles/${ctx.raffle.id}`)).data.prizes[0];
  const draw = await call(`/admin/raffles/${ctx.raffle.id}/draws`, { body: { drawnAt: new Date().toISOString(), winners: [{ prizeId: prize.id, number: 3 }] } });
  assert.equal(draw.status, 400, 'le n° 3 n’a pas été vendu');
});

test('accès admin sans session → refusé', async () => {
  cookie = '';
  assert.equal((await call('/admin/raffles')).status, 401);
});
