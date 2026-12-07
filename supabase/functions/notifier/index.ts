// Edge Function « notifier » : e-mails de bienvenue et de nouvelle commande via Resend.
// Aucune clé dans ce fichier : RESEND_API_KEY est un secret Supabase (Edge Functions → Secrets).
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
// Tant que dukaa.com n'est pas vérifié dans Resend, on envoie depuis l'adresse de test.
const FROM = Deno.env.get("RESEND_FROM") ?? "dukaa <onboarding@resend.dev>";
// Adresse du site, fixée côté serveur (jamais prise dans la requête, pour éviter les liens piégés).
const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://dukaa.vercel.app").replace(/\/$/, "");

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const SYMBOLES: Record<string, string> = {
  CDF: "FC", USD: "$", XAF: "FCFA", XOF: "FCFA", KES: "KSh", RWF: "FRw",
  UGX: "USh", TZS: "TSh", BIF: "FBu", NGN: "₦", GHS: "GH₵",
};
const montant = (n: number, devise: string) =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " " + (SYMBOLES[devise] ?? devise);

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function gabarit(titre: string, corpsHtml: string, bouton: { texte: string; lien: string }) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#F6F1E9;font-family:'Schibsted Grotesk',Arial,Helvetica,sans-serif;color:#14110F">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F1E9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #E2D9CB;border-radius:14px">
<tr><td style="padding:24px 24px 0"><img src="${SITE_URL}/assets/icone-96.png" width="40" height="40" alt="dukaa" style="display:block;border-radius:10px"></td></tr>
<tr><td style="padding:18px 24px 0"><h1 style="margin:0;font-size:22px;line-height:1.25;letter-spacing:-0.02em">${titre}</h1></td></tr>
<tr><td style="padding:12px 24px 0;font-size:16px;line-height:1.55;color:#4A4540">${corpsHtml}</td></tr>
<tr><td style="padding:22px 24px 26px"><a href="${bouton.lien}" style="display:inline-block;background:#0B6B4F;color:#ffffff;text-decoration:none;font-weight:600;font-size:16px;padding:14px 22px;border-radius:12px">${esc(bouton.texte)}</a></td></tr>
</table>
<p style="font-size:12px;color:#7A736B;margin:16px 0 0">dukaa · Votre boutique en ligne, les commandes sur WhatsApp</p>
</td></tr></table></body></html>`;
}

async function envoyer(to: string, subject: string, html: string, text: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], subject, html, text }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${(await r.text()).slice(0, 300)}`);
}

async function emailProprietaire(proprietaire: string) {
  const { data, error } = await admin.auth.admin.getUserById(proprietaire);
  if (error || !data.user?.email) throw new Error("e-mail du commerçant introuvable");
  return data.user.email;
}

async function bienvenue(req: Request) {
  const jeton = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: u, error } = await admin.auth.getUser(jeton);
  if (error || !u.user) return json({ erreur: "non connecté" }, 401);

  // Réserve l'envoi : une seule fois par boutique
  const { data: b } = await admin.from("boutiques")
    .update({ bienvenue_at: new Date().toISOString() })
    .eq("proprietaire", u.user.id).is("bienvenue_at", null)
    .select("id, nom, slug").maybeSingle();
  if (!b) return json({ ok: true, deja: true });

  const lien = `${SITE_URL}/b/${b.slug}`;
  try {
    await envoyer(u.user.email!, `Bienvenue sur dukaa, ${b.nom}`,
      gabarit(`Votre boutique ${esc(b.nom)} est en ligne`,
        `<p style="margin:0 0 12px">Votre lien : <a href="${esc(lien)}" style="color:#0B6B4F">${esc(lien.replace(/^https:\/\//, ""))}</a></p>
         <p style="margin:0 0 12px">Pour recevoir vos premières commandes : ajoutez vos produits avec une photo et un prix, puis partagez ce lien dans vos statuts WhatsApp.</p>
         <p style="margin:0">Vous avez 14 jours gratuits. Ensuite, c'est 10 $ par mois. On ne touche jamais l'argent de vos ventes.</p>`,
        { texte: "Ajouter mes produits", lien: `${SITE_URL}/app` }),
      `Votre boutique ${b.nom} est en ligne.\nVotre lien : ${lien}\nAjoutez vos produits : ${SITE_URL}/app\n14 jours gratuits, puis 10 $ par mois.`);
  } catch (e) {
    await admin.from("boutiques").update({ bienvenue_at: null }).eq("id", b.id);
    throw e;
  }
  return json({ ok: true });
}

async function commande(corps: { slug?: unknown; numero?: unknown }) {
  const slug = String(corps.slug ?? "");
  const numero = String(corps.numero ?? "");
  if (!/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(slug) || !/^[A-Z0-9]{4,5}$/.test(numero)) return json({ erreur: "requête invalide" }, 400);

  const { data: b } = await admin.from("boutiques").select("id, nom, devise, proprietaire").eq("slug", slug).maybeSingle();
  if (!b) return json({ erreur: "introuvable" }, 404);

  // Une seule notification par commande, et seulement pour une commande récente
  const depuis = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const { data: c } = await admin.from("commandes")
    .update({ notifie_at: new Date().toISOString() })
    .eq("boutique_id", b.id).eq("numero", numero).is("notifie_at", null).gte("created_at", depuis)
    .select("id, numero, client_nom, client_tel, adresse, note, articles, total").maybeSingle();
  if (!c) return json({ ok: true, deja: true });

  try {
    const to = await emailProprietaire(b.proprietaire);
    const total = montant(Number(c.total), b.devise);
    const articles = (Array.isArray(c.articles) ? c.articles : []) as Array<{ nom: string; qte: number; prix: number; sous_total?: number }>;
    const lignes = articles.map((a) =>
      `<tr><td style="padding:4px 0">${esc(a.qte)} × ${esc(a.nom)}</td><td align="right" style="padding:4px 0;white-space:nowrap">${esc(montant(a.sous_total ?? a.prix * a.qte, b.devise))}</td></tr>`).join("");
    const infos = [`Client : ${esc(c.client_nom)}`, `Téléphone : ${esc(c.client_tel)}`]
      .concat(c.adresse ? [`Adresse : ${esc(c.adresse)}`] : [], c.note ? [`Note : ${esc(c.note)}`] : []).join("<br>");
    await envoyer(to, `Nouvelle commande ${c.numero} · ${total}`,
      gabarit(`Nouvelle commande <span style="font-family:'IBM Plex Mono',Menlo,monospace;color:#0B6B4F">${esc(c.numero)}</span>`,
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px;color:#14110F;border-top:1px solid #E2D9CB;border-bottom:1px solid #E2D9CB;margin:4px 0 12px">${lignes}
           <tr><td style="padding:8px 0;font-weight:700">Total</td><td align="right" style="padding:8px 0;font-weight:700;white-space:nowrap">${esc(total)}</td></tr></table>
         <p style="margin:0">${infos}</p>`,
        { texte: "Voir dans mon tableau de bord", lien: `${SITE_URL}/app` }),
      `Nouvelle commande ${c.numero}\n` + articles.map((a) => `${a.qte} × ${a.nom}`).join("\n") +
        `\nTotal : ${total}\nClient : ${c.client_nom} (${c.client_tel})${c.adresse ? "\nAdresse : " + c.adresse : ""}\n${SITE_URL}/app`);
  } catch (e) {
    await admin.from("commandes").update({ notifie_at: null }).eq("id", c.id);
    throw e;
  }
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ erreur: "méthode" }, 405);
  if (!RESEND_API_KEY) return json({ erreur: "RESEND_API_KEY manquante" }, 503);
  try {
    const corps = await req.json().catch(() => ({}));
    if (corps.type === "bienvenue") return await bienvenue(req);
    if (corps.type === "commande") return await commande(corps);
    return json({ erreur: "type inconnu" }, 400);
  } catch (e) {
    console.error("notifier", e instanceof Error ? e.message : e);
    return json({ erreur: "envoi impossible" }, 502);
  }
});
