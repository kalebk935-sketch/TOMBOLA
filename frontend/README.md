# Tombola — Frontend (React + Vite + Tailwind, PWA)

1. `npm install`
2. Ajouter deux icônes dans `public/` : `icon-192.png` et `icon-512.png`.
3. `npm run dev` (le backend doit tourner sur le port 3000 ; `/api` est relayé automatiquement).
4. Production : `npm run build`, puis copier `dist/` dans `backend/frontend-dist/` (servi par Caddy).

Livré : liste des tombolas, page tombola avec grille interactive, réservation, page commande avec compte à rebours.
Livré aussi : preuve de paiement, mes billets + PDF, notifications, vérification QR (/verifier/:code), résultats (/t/:slug/resultats).
Admin (/admin) : connexion, validation des paiements, tombolas (infos, prix, lots, images, cycle de vie).
Admin complet : packs, promotions, tirages, statistiques, dépenses, exports, comptes.
