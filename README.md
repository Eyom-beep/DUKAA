# dukaa

Votre boutique en ligne. Les commandes arrivent sur WhatsApp.

- `index.html` : page de vente
- `app.html` + `assets/app.js` : espace commerçant (inscription, tableau de bord)
- `b.html` + `assets/vitrine.js` : vitrine publique, servie sur `/b/<slug>` (voir `vercel.json`)
- `supabase/functions/notifier` : e-mails (bienvenue, nouvelle commande) via Resend

Pile : Supabase (Postgres, Auth, RLS, Storage, Realtime) + HTML/CSS/JS sans framework, déployé sur Vercel.

Sécurité : seule la clé **publique** Supabase (`sb_publishable_…`) est dans le code.
La clé Resend est un secret Supabase (`RESEND_API_KEY`), jamais dans ce dépôt.
