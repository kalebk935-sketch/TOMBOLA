# Tombola — Backend

## Installation
1. Copier `.env.example` en `.env` et renseigner les valeurs.
2. `npm install`
3. `npm run db:migrate -- --name init` (crée les tables)
4. `npm run db:seed` (crée le super-administrateur)
5. `npm run dev` → API sur http://localhost:3000/api

## Module 1 — Sécurité admin
- Mots de passe hachés Argon2id, session par cookie httpOnly (12 h), jeton stocké haché.
- 5 échecs → compte verrouillé 15 min ; 5 tentatives/minute max par IP.
- Seul le super-admin crée ou désactive les admins ; la désactivation coupe ses sessions.
- Chaque connexion, échec et action admin est enregistré dans `AuditLog`.

## Endpoints
| Méthode | Route | Accès |
|---|---|---|
| POST | /api/auth/login | public |
| POST | /api/auth/logout | admin |
| GET | /api/auth/me | admin |
| GET | /api/admins | admin |
| POST | /api/admins | super-admin |
| PATCH | /api/admins/:id/deactivate | super-admin |

## Module 2 — Tombolas
Cycle de vie : `DRAFT → (publish) → SCHEDULED/OPEN ⇄ SUSPENDED → CLOSED → DRAWN → ARCHIVED`.
- Publication : exige une devise active, un lot et une date de fin future ; génère tous les billets.
- Ouverture/clôture automatiques toutes les 30 s selon les dates.
- Nombre et numérotation des billets figés après publication.
- Seul un brouillon est supprimable ; packs et promotions sont désactivés, jamais supprimés.

| Méthode | Route | Rôle |
|---|---|---|
| GET/POST | /api/admin/raffles | lister / créer |
| GET/PATCH/DELETE | /api/admin/raffles/:id | détail / modifier / supprimer (brouillon) |
| POST | /api/admin/raffles/:id/{publish,suspend,resume,close,archive} | cycle de vie |
| PUT | /api/admin/raffles/:id/currencies | prix USD/CDF |
| POST/DELETE | /api/admin/raffles/:id/{prizes,packs,promotions}[/:pid] | lots, packs, promos |
| GET | /api/raffles, /api/raffles/:slug | pages publiques |

## Module 3 — Billetterie et réservations
- Réservation atomique : un seul `UPDATE … WHERE status = 'AVAILABLE'` verrouille les numéros ; si un seul est déjà pris, toute la commande est annulée et les numéros pris sont renvoyés.
- Durée : `reservationMinutes` de la tombola (10 min par défaut). Expiration vérifiée toutes les 15 s.
- Une commande avec preuve envoyée n'expire jamais automatiquement.
- Max 3 réservations en cours par téléphone et par tombola ; 10 requêtes/min par IP.
- Prix : pack (sans cumul) ou prix unitaire + meilleure promotion active, calculé côté serveur uniquement.

| Méthode | Route | Rôle |
|---|---|---|
| GET | /api/raffles/:slug/tickets | grille (numéros pris) |
| POST | /api/raffles/:slug/reservations | réserver |
| POST | /api/orders/access | consulter sa commande (code + téléphone) |
| POST | /api/orders/cancel | annuler une réservation |

## Module 4 — Paiements et fichiers
- Preuve : capture (JPEG/PNG/WebP, 5 Mo, type vérifié sur les octets) + identifiant de transaction + numéro expéditeur + montant.
- Un identifiant de transaction ne peut servir qu'une fois par opérateur (contrainte en base).
- Validation : l'admin doit cocher « vérifié sur le compte opérateur ». Le passage SUBMITTED → APPROVED ne réussit qu'une fois.
- Validation → billets SOLD ; refus → billets libérés. Tous billets vendus → tombola SOLD_OUT.
- Rappels admin après 2 h puis 12 h pour les preuves non traitées.
- Preuves dans un bucket privé, consultables via un lien valable 5 min ; images publiques dans un bucket séparé.

| Méthode | Route | Rôle |
|---|---|---|
| POST | /api/orders/proof | envoyer la preuve (multipart, champ `proof`) |
| GET | /api/admin/payments?status=SUBMITTED | paiements à vérifier |
| GET | /api/admin/payments/:id/proof | lien temporaire vers la capture |
| POST | /api/admin/payments/:id/{approve,reject} | décision |
| POST | /api/admin/raffles/:id/media/{logo,banner,image} | images de la tombola |
| POST | /api/admin/raffles/:id/prizes/:pid/image | photo d'un lot |

## Module 5 — Billets numériques
- PDF : un billet par page (A6 paysage) avec tombola, numéro, participant, prix, devise, date, statut, commande et QR code.
- Disponible uniquement après confirmation du paiement.
- QR code → `PUBLIC_APP_URL/verifier/<code>` : affiche authenticité, numéro, tombola et lot gagné éventuel, jamais le nom ni le téléphone.

| Méthode | Route | Rôle |
|---|---|---|
| POST | /api/orders/tickets | mes billets (code + téléphone) |
| POST | /api/orders/tickets/pdf | télécharger le PDF |
| GET | /api/verify/:code | vérification publique (QR) |
| GET | /api/admin/orders/:code/tickets.pdf | PDF côté admin |

## Module 6 — Tirages et résultats
1. Clôturer les ventes et traiter tous les paiements en attente.
2. Effectuer le tirage hors plateforme, saisir les numéros par lot (`POST /draws`).
3. Joindre le procès-verbal ou une photo (facultatif), vérifier, puis publier.

Contrôles : billet existant, payé et confirmé ; lot de cette tombola et non attribué ; un billet = un lot sauf si `allowMultipleWins`.
Un tirage non publié peut être supprimé ; publié, il est définitif. Tous les lots attribués → tombola `DRAWN`.

| Méthode | Route | Rôle |
|---|---|---|
| GET/POST | /api/admin/raffles/:id/draws | lister / enregistrer |
| POST | /api/admin/draws/:id/proof | joindre le PV |
| POST | /api/admin/draws/:id/publish | publier |
| DELETE | /api/admin/draws/:id | supprimer (non publié) |
| GET | /api/raffles/:slug/results | résultats publics |
| POST | /api/raffles/:slug/check | « mon numéro a-t-il gagné ? » |

## Module 7 — Notifications internes
Participant (code + téléphone) : paiement confirmé/refusé, gain, résultats, rappel 24 h avant la fin des ventes.
Admin : nouvelle commande, paiement à vérifier, retards (2 h / 12 h), 50 % et 90 % vendus, tombola complète.
Routes : `POST /api/orders/notifications`, `POST /api/orders/notifications/read`, `GET /api/admin/notifications?unread=1`, `POST /api/admin/notifications/{:id/read,read-all}`.

## Module 8 — Statistiques, dépenses, rapports
Billets (vendus, en vérification, réservés, disponibles), participants, commandes, montants confirmés / en attente / refusés,
revenus par opérateur, dépenses, bénéfice estimé, progression journalière. **Chaque montant reste séparé par devise.**
Routes : `GET /api/admin/stats`, `GET /api/admin/stats/raffles/:id`, dépenses `GET|POST /api/admin/raffles/:id/expenses`, `DELETE /api/admin/expenses/:id`,
exports `GET /api/admin/reports/general.{xlsx,pdf}` et `/api/admin/reports/raffles/:id/{xlsx,pdf}`.

## Module 9 — Déploiement et sauvegardes
1. VPS Linux avec Docker. Pointer le domaine vers le serveur, l'écrire dans `Caddyfile`.
2. `.env` complet + `DB_PASSWORD` ; `docker compose up -d --build` (migrations appliquées au démarrage).
3. Premier admin : depuis votre poste, `DATABASE_URL=<url du serveur> npm run db:seed` (une seule fois).
4. Sauvegardes : planifier `scripts/backup.sh` (chiffré, 14 jours) et copier hors serveur.

## Tests des points critiques
Sur une base de **test** avec l'API démarrée :
`API_URL=http://localhost:3000/api ADMIN_USER=admin ADMIN_PASS=... node --test test/critical.test.mjs`
Vérifie : réservations simultanées, double validation, transaction réutilisée, billet vendu, tirage d'un billet non payé, accès sans session.
