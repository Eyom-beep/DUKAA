/* dukaa — espace commerçant */
(function () {
  "use strict";
  var D = window.Dukaa, h = D.h, vider = D.vider;
  var sb = D.client();
  var racine = document.getElementById("racine");

  var NUMERO_DUKAA = "+243971601855";
  var COULEURS = ["#0B6B4F", "#14110F", "#A63A1F", "#1D4E89", "#C27C0E", "#2E7D32", "#B0263B", "#0E7C86"];
  var STATUTS = { nouvelle: "Nouvelle", en_preparation: "En préparation", livree: "Livrée", annulee: "Annulée" };
  var JOUR = 86400000;

  var etat = { session: null, boutique: null, vue: "apercu", commandes: [], produits: [], filtre: "toutes", nonVues: 0, canal: null, recuperation: false };

  /* ---------- Outils ---------- */
  function icone(nom) {
    var chemins = {
      apercu: ["M3 13h8V3H3z", "M13 21h8V11h-8z", "M13 3v6h8V3z", "M3 21h8v-6H3z"],
      commandes: ["M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z", "M3 6h18", "M16 10a4 4 0 0 1-8 0"],
      produits: ["M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z", "M7 7h.01"],
      boutique: ["M3 9l1.5-5h15L21 9", "M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z", "M5 13v8h14v-8", "M10 21v-5h4v5"],
      abonnement: ["M2 7h20v12H2z", "M2 11h20", "M6 15h4"]
    };
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("aria-hidden", "true");
    (chemins[nom] || []).forEach(function (d) {
      var p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); svg.appendChild(p);
    });
    return svg;
  }
  function fmt(n) { return D.montant(n, etat.boutique ? etat.boutique.devise : "USD"); }
  function lienVitrine() { return location.origin + "/b/" + etat.boutique.slug; }
  function finAcces(b) {
    return Math.max(new Date(b.essai_jusqu_au).getTime(), b.paye_jusqu_au ? new Date(b.paye_jusqu_au).getTime() : 0);
  }
  function joursRestants(b) { return Math.ceil((finAcces(b) - Date.now()) / JOUR); }
  function heure(d) {
    d = new Date(d);
    var auj = new Date(); auj.setHours(0, 0, 0, 0);
    var hm = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    if (d >= auj) return "Aujourd'hui, " + hm;
    if (d >= new Date(auj.getTime() - JOUR)) return "Hier, " + hm;
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) + ", " + hm;
  }
  function traduireErreur(e) {
    var m = (e && (e.message || e.error_description)) || "";
    if (/Invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect.";
    if (/already registered|already been registered/i.test(m)) return "Un compte existe déjà avec cet e-mail. Connectez-vous.";
    if (/Email not confirmed/i.test(m)) return "Confirmez d'abord votre adresse : ouvrez le lien reçu par e-mail.";
    if (/rate limit|too many/i.test(m)) return "Trop d'essais. Patientez quelques minutes puis réessayez.";
    if (/Password should be|at least/i.test(m)) return "Le mot de passe doit faire au moins 8 caractères.";
    if (/Unable to validate email|invalid format/i.test(m)) return "Cette adresse e-mail n'est pas valide.";
    if (/Failed to fetch|NetworkError|network/i.test(m)) return "Pas de connexion. Vérifiez internet et réessayez.";
    return m || "Une erreur est survenue. Réessayez.";
  }
  function bouton(el, occupe, texte) {
    if (occupe) { el.dataset.t = el.textContent; el.textContent = texte || "Un instant…"; el.disabled = true; }
    else { el.textContent = el.dataset.t || el.textContent; el.disabled = false; }
  }
  function champ(id, label, input, aide) {
    input.id = id;
    return h("div", { class: "champ" }, h("label", { for: id, text: label }), input, aide ? h("span", { class: "aide", text: aide }) : null);
  }
  function selectDevise(val) {
    var s = h("select");
    Object.keys(D.DEVISES).forEach(function (k) {
      var o = h("option", { value: k, text: D.DEVISES[k].nom + " (" + D.DEVISES[k].symbole + ")" });
      if (k === val) o.selected = true;
      s.appendChild(o);
    });
    return s;
  }

  /* ---------- Démarrage ---------- */
  sb.auth.onAuthStateChange(function (evt, session) {
    etat.session = session;
    if (evt === "PASSWORD_RECOVERY") { etat.recuperation = true; ecranNouveauMotDePasse(); return; }
    if (etat.recuperation) return;
    if (evt === "SIGNED_IN" || evt === "SIGNED_OUT" || evt === "INITIAL_SESSION") setTimeout(router, 0);
  });

  var routage = false;
  async function router() {
    if (routage) return; routage = true;
    try {
      if (!etat.session) { arreterTempsReel(); etat.boutique = null; ecranAcces(new URLSearchParams(location.search).get("inscription") ? "inscription" : "connexion"); return; }
      if (etat.boutique && etat.boutique.proprietaire === etat.session.user.id) {
        if (!(zoneContenu && document.body.contains(zoneContenu))) tableau();
        return;
      }
      var r = await sb.from("boutiques").select("*").eq("proprietaire", etat.session.user.id).maybeSingle();
      if (r.error) { vider(racine).appendChild(h("div", { class: "vide", style: { paddingTop: "30vh" } }, "Connexion difficile. ", h("button", { class: "btn btn-texte", text: "Réessayer", onclick: function () { routage = false; router(); } }))); return; }
      if (!r.data) { assistant(); return; }
      etat.boutique = r.data;
      await chargerDonnees();
      demarrerTempsReel();
      tableau();
    } finally { routage = false; }
  }

  /* ---------- Connexion / inscription ---------- */
  function cadreAcces() {
    vider(racine);
    var boite = h("div", { class: "carte boite" });
    racine.appendChild(h("div", { class: "acces" },
      h("a", { href: "/" }, h("img", { class: "logo-haut", src: "/assets/dukaa-logo.png", alt: "dukaa", width: 144, height: 30 })),
      boite));
    return boite;
  }

  function ecranAcces(mode) {
    var boite = cadreAcces();
    var onglets = h("div", { class: "onglets", role: "tablist" },
      h("button", { type: "button", role: "tab", "aria-selected": String(mode === "connexion"), text: "Se connecter", onclick: function () { ecranAcces("connexion"); } }),
      h("button", { type: "button", role: "tab", "aria-selected": String(mode === "inscription"), text: "Créer un compte", onclick: function () { ecranAcces("inscription"); } }));
    boite.appendChild(onglets);
    boite.appendChild(h("h1", { text: mode === "inscription" ? "Créez votre compte" : "Bon retour" }));
    boite.appendChild(h("p", { class: "sous", text: mode === "inscription" ? "14 jours gratuits. Sans carte bancaire." : "Connectez-vous pour voir vos commandes." }));

    var email = h("input", { type: "email", autocomplete: "email", required: true, inputmode: "email" });
    var mdp = h("input", { type: "password", autocomplete: mode === "inscription" ? "new-password" : "current-password", required: true, minlength: 8 });
    var msg = h("div", { role: "alert" });
    var go = h("button", { class: "btn btn-action btn-plein", type: "submit", text: mode === "inscription" ? "Créer mon compte" : "Se connecter" });
    var form = h("form", { novalidate: true },
      champ("a-email", "Adresse e-mail", email),
      champ("a-mdp", "Mot de passe", mdp, mode === "inscription" ? "Au moins 8 caractères." : null),
      msg, go,
      mode === "connexion" ? h("button", { class: "btn btn-texte", type: "button", text: "Mot de passe oublié ?", onclick: function () { ecranOubli(email.value); } }) : null);
    form.addEventListener("submit", async function (e) {
      e.preventDefault(); vider(msg);
      var em = email.value.trim(), pw = mdp.value;
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { msg.appendChild(h("p", { class: "erreur", text: "Entrez une adresse e-mail valide." })); return; }
      if (pw.length < 8) { msg.appendChild(h("p", { class: "erreur", text: "Le mot de passe doit faire au moins 8 caractères." })); return; }
      bouton(go, true);
      var r = mode === "inscription"
        ? await sb.auth.signUp({ email: em, password: pw, options: { emailRedirectTo: location.origin + "/app" } })
        : await sb.auth.signInWithPassword({ email: em, password: pw });
      bouton(go, false);
      if (r.error) { msg.appendChild(h("p", { class: "erreur", text: traduireErreur(r.error) })); return; }
      if (mode === "inscription" && !r.data.session) {
        vider(boite).append(h("h1", { text: "Vérifiez vos e-mails" }),
          h("p", { class: "sous", text: "Nous avons envoyé un lien à " + em + ". Ouvrez-le pour activer votre compte, puis revenez ici." }),
          h("button", { class: "btn btn-ligne btn-plein", style: { marginTop: "20px" }, text: "J'ai confirmé, me connecter", onclick: function () { ecranAcces("connexion"); } }));
      }
    });
    boite.appendChild(form);
    email.focus();
  }

  function ecranOubli(prerempli) {
    var boite = cadreAcces();
    boite.appendChild(h("h1", { text: "Mot de passe oublié" }));
    boite.appendChild(h("p", { class: "sous", text: "Entrez votre e-mail. Nous vous envoyons un lien pour en choisir un nouveau." }));
    var email = h("input", { type: "email", autocomplete: "email", value: prerempli || "" });
    var msg = h("div", { role: "alert" });
    var go = h("button", { class: "btn btn-action btn-plein", type: "submit", text: "Envoyer le lien" });
    var form = h("form", null, champ("o-email", "Adresse e-mail", email), msg, go,
      h("button", { class: "btn btn-texte", type: "button", text: "Retour à la connexion", onclick: function () { ecranAcces("connexion"); } }));
    form.addEventListener("submit", async function (e) {
      e.preventDefault(); vider(msg); bouton(go, true);
      var r = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + "/app" });
      bouton(go, false);
      msg.appendChild(r.error ? h("p", { class: "erreur", text: traduireErreur(r.error) })
        : h("p", { class: "message ok", text: "Si un compte existe pour cette adresse, le lien vient d'être envoyé." }));
    });
    boite.appendChild(form);
  }

  function ecranNouveauMotDePasse() {
    var boite = cadreAcces();
    boite.appendChild(h("h1", { text: "Nouveau mot de passe" }));
    var mdp = h("input", { type: "password", autocomplete: "new-password", minlength: 8 });
    var msg = h("div", { role: "alert" });
    var go = h("button", { class: "btn btn-action btn-plein", type: "submit", text: "Enregistrer" });
    var form = h("form", null, champ("n-mdp", "Nouveau mot de passe", mdp, "Au moins 8 caractères."), msg, go);
    form.addEventListener("submit", async function (e) {
      e.preventDefault(); vider(msg);
      if (mdp.value.length < 8) { msg.appendChild(h("p", { class: "erreur", text: "Au moins 8 caractères." })); return; }
      bouton(go, true);
      var r = await sb.auth.updateUser({ password: mdp.value });
      bouton(go, false);
      if (r.error) { msg.appendChild(h("p", { class: "erreur", text: traduireErreur(r.error) })); return; }
      etat.recuperation = false; D.toast("Mot de passe changé"); router();
    });
    boite.appendChild(form);
  }

  /* ---------- Assistant de création ---------- */
  function assistant() {
    var boite = cadreAcces();
    boite.appendChild(h("h1", { text: "Votre boutique" }));
    boite.appendChild(h("p", { class: "sous", text: "Trois informations, et votre lien est prêt." }));

    var nom = h("input", { type: "text", maxlength: 80, autocomplete: "organization", placeholder: "Ex. Pâtisserie Mama Furaha" });
    var wa = h("input", { type: "tel", inputmode: "tel", maxlength: 20, placeholder: "+243 971 000 000" });
    var devise = selectDevise("CDF");
    var slugInput = h("input", { type: "text", maxlength: 30, autocapitalize: "none", spellcheck: "false" });
    var slugZone = h("div", { class: "cache" }, champ("w-slug", "Adresse de votre boutique", slugInput, "Lettres minuscules, chiffres et tirets."));
    var apercu = h("p", { class: "apercu-lien" });
    var slugTouche = false, slugDispo = null, minuteur;

    function majApercu() {
      var s = slugTouche ? D.slugifier(slugInput.value) : D.slugifier(nom.value);
      if (!slugTouche) slugInput.value = s;
      vider(apercu);
      if (!s) return;
      apercu.append("Votre lien : " + location.host + "/b/", h("b", { text: s }), " ",
        slugDispo === false ? h("span", { class: "erreur", text: "(déjà pris)" }) : null,
        " ", h("button", { class: "btn btn-texte", type: "button", style: { minHeight: "32px", padding: "0 4px" }, text: "Modifier", onclick: function () { slugZone.classList.remove("cache"); slugTouche = true; slugInput.focus(); } }));
      clearTimeout(minuteur);
      minuteur = setTimeout(async function () {
        if (!D.slugValide(s)) { slugDispo = null; return; }
        var r = await sb.from("boutiques").select("id").eq("slug", s).maybeSingle();
        var dispo = !r.data;
        if (dispo !== slugDispo) { slugDispo = dispo; majApercu(); }
      }, 350);
    }
    nom.addEventListener("input", function () { slugDispo = null; majApercu(); });
    slugInput.addEventListener("input", function () { slugDispo = null; majApercu(); });

    var msg = h("div", { role: "alert" });
    var go = h("button", { class: "btn btn-action btn-plein", type: "submit", text: "Créer ma boutique" });
    var form = h("form", { novalidate: true },
      champ("w-nom", "Nom de votre commerce", nom),
      apercu, slugZone,
      champ("w-wa", "Votre numéro WhatsApp", wa, "Avec l'indicatif du pays : +243, +250, +257…"),
      champ("w-devise", "Votre monnaie", devise),
      msg, go,
      h("button", { class: "btn btn-texte", type: "button", text: "Se déconnecter", onclick: function () { sb.auth.signOut(); } }));

    form.addEventListener("submit", async function (e) {
      e.preventDefault(); vider(msg);
      var n = nom.value.trim(), w = D.normaliserWhatsapp(wa.value), s = D.slugifier(slugInput.value || nom.value);
      if (n.length < 2) return msg.appendChild(h("p", { class: "erreur", text: "Donnez un nom à votre boutique." }));
      if (!w) return msg.appendChild(h("p", { class: "erreur", text: "Numéro WhatsApp invalide. Commencez par + et l'indicatif, par exemple +243 971 000 000." }));
      if (s.length < 3) s = (s + "-boutique").replace(/^-/, "");
      if (!D.slugValide(s)) return msg.appendChild(h("p", { class: "erreur", text: "Adresse invalide : 3 à 30 caractères, lettres minuscules, chiffres et tirets." }));
      bouton(go, true, "Création…");
      var essai = s, r;
      for (var i = 0; i < 6; i++) {
        r = await sb.from("boutiques").insert({ nom: n, whatsapp: w, devise: devise.value, slug: essai }).select("*").single();
        if (!r.error || r.error.code !== "23505" || /proprietaire/.test(r.error.message)) break;
        essai = (s.slice(0, 26) + "-" + (i + 2)).replace(/--+/g, "-");
      }
      bouton(go, false);
      if (r.error) {
        if (/proprietaire/.test(r.error.message)) { router(); return; }
        return msg.appendChild(h("p", { class: "erreur", text: traduireErreur(r.error) }));
      }
      etat.boutique = r.data;
      // E-mail de bienvenue (ne bloque pas)
      sb.functions.invoke("notifier", { body: { type: "bienvenue" } }).catch(function () {});
      etat.vue = "produits";
      await chargerDonnees();
      demarrerTempsReel();
      tableau();
      D.toast("Votre boutique est créée. Ajoutez vos premiers produits.");
    });
    boite.appendChild(form);
    nom.focus();
  }

  /* ---------- Données ---------- */
  async function chargerDonnees() {
    var id = etat.boutique.id;
    var res = await Promise.all([
      sb.from("commandes").select("*").eq("boutique_id", id).order("created_at", { ascending: false }).limit(300),
      sb.from("produits").select("*").eq("boutique_id", id).order("ordre", { ascending: true }).order("created_at", { ascending: true })
    ]);
    etat.commandes = res[0].data || [];
    etat.produits = res[1].data || [];
  }

  function demarrerTempsReel() {
    arreterTempsReel();
    etat.canal = sb.channel("commandes-" + etat.boutique.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "commandes", filter: "boutique_id=eq." + etat.boutique.id }, function (p) {
        if (p.eventType === "INSERT") {
          if (etat.commandes.some(function (c) { return c.id === p.new.id; })) return;
          p.new._neuve = true;
          etat.commandes.unshift(p.new);
          if (etat.vue !== "commandes") etat.nonVues++;
          D.toast("Nouvelle commande " + p.new.numero + " · " + fmt(p.new.total), 4000);
        } else if (p.eventType === "UPDATE") {
          etat.commandes = etat.commandes.map(function (c) { return c.id === p.new.id ? Object.assign(c, p.new) : c; });
        }
        if (etat.vue === "commandes" || etat.vue === "apercu") afficherVue(); else majMenu();
      })
      .subscribe();
  }
  function arreterTempsReel() { if (etat.canal) { sb.removeChannel(etat.canal); etat.canal = null; } }

  /* ---------- Cadre du tableau de bord ---------- */
  var zoneContenu, menu;
  var VUES = [["apercu", "Vue d'ensemble", "Accueil"], ["commandes", "Commandes", "Commandes"], ["produits", "Produits", "Produits"], ["boutique", "Ma boutique", "Boutique"], ["abonnement", "Abonnement", "Compte"]];

  function tableau() {
    vider(racine);
    menu = h("nav", { class: "menu", "aria-label": "Menu" });
    zoneContenu = h("main", { class: "contenu" });
    racine.appendChild(h("div", { class: "tb" },
      h("header", { class: "tb-haut" }, h("div", { class: "in" },
        h("a", { href: "/", "aria-label": "dukaa" }, h("img", { src: "/assets/dukaa-logo.png", alt: "dukaa", width: 125, height: 26 })),
        h("div", { style: { display: "flex", alignItems: "center", gap: "10px" } },
          h("span", { class: "bt-nom", text: etat.boutique.nom }),
          h("a", { class: "btn btn-ligne btn-petit", href: lienVitrine(), target: "_blank", rel: "noopener", text: "Voir ma vitrine" })))),
      menu, zoneContenu));
    majMenu();
    afficherVue();
  }

  function majMenu() {
    vider(menu);
    VUES.forEach(function (v) {
      var court = window.matchMedia("(min-width: 900px)").matches ? v[1] : v[2];
      menu.appendChild(h("button", { type: "button", "aria-current": etat.vue === v[0] ? "page" : null,
        onclick: function () { etat.vue = v[0]; if (v[0] === "commandes") etat.nonVues = 0; majMenu(); afficherVue(); window.scrollTo(0, 0); } },
        icone(v[0]), h("span", { text: court }),
        v[0] === "commandes" && etat.nonVues ? h("span", { class: "pastille", text: etat.nonVues }) : null));
    });
  }

  function afficherVue() {
    vider(zoneContenu);
    ({ apercu: vueApercu, commandes: vueCommandes, produits: vueProduits, boutique: vueBoutique, abonnement: vueAbonnement })[etat.vue]();
  }

  function alerteEssai() {
    var b = etat.boutique, j = joursRestants(b);
    if (j > 5 && b.paye_jusqu_au) return null;
    if (j > 5) return null;
    var fini = j <= 0;
    return h("div", { class: "alerte-essai" + (fini ? " fini" : "") },
      h("span", { text: fini ? "Votre boutique ne prend plus de commandes. Payez l'abonnement pour la rouvrir." : "Il vous reste " + j + (j > 1 ? " jours" : " jour") + " d'accès." }),
      h("button", { class: "btn btn-ligne btn-petit", type: "button", text: "Voir l'abonnement", onclick: function () { etat.vue = "abonnement"; majMenu(); afficherVue(); } }));
  }

  /* ---------- Vue d'ensemble ---------- */
  function vueApercu() {
    var auj = new Date(); auj.setHours(0, 0, 0, 0);
    var debut7 = new Date(auj.getTime() - 6 * JOUR);
    var valides = etat.commandes.filter(function (c) { return c.statut !== "annulee"; });
    var duJour = valides.filter(function (c) { return new Date(c.created_at) >= auj; });
    var sem = valides.filter(function (c) { return new Date(c.created_at) >= debut7; });
    var somme = function (l) { return l.reduce(function (s, c) { return s + Number(c.total); }, 0); };

    zoneContenu.append(h("h1", { text: "Bonjour" }), h("p", { class: "sous", text: etat.boutique.nom + " · " + new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) }));
    var al = alerteEssai(); if (al) zoneContenu.appendChild(al);

    if (!etat.produits.length) {
      zoneContenu.appendChild(h("div", { class: "carte", style: { padding: "20px", marginBottom: "20px" } },
        h("h2", { style: { fontSize: "20px" }, text: "Pour recevoir vos premières commandes" }),
        h("ol", { style: { margin: "12px 0 16px", paddingLeft: "20px", display: "grid", gap: "6px", color: "var(--encre-2)" } },
          h("li", { text: "Ajoutez vos produits avec une photo et un prix." }),
          h("li", { text: "Choisissez les couleurs de votre boutique." }),
          h("li", { text: "Partagez votre lien dans vos statuts WhatsApp." })),
        h("button", { class: "btn btn-action", type: "button", text: "Ajouter mon premier produit", onclick: function () { etat.vue = "produits"; majMenu(); afficherVue(); feuilleProduit(null); } })));
    }

    zoneContenu.appendChild(h("div", { class: "chiffres" },
      tuile("Commandes aujourd'hui", String(duJour.length)),
      tuile("Ventes aujourd'hui", fmt(somme(duJour))),
      tuile("Ventes sur 7 jours", fmt(somme(sem))),
      tuile("Panier moyen", sem.length ? fmt(Math.round(somme(sem) / sem.length)) : "—")));

    var jours = [];
    for (var i = 6; i >= 0; i--) {
      var d0 = new Date(auj.getTime() - i * JOUR), d1 = new Date(d0.getTime() + JOUR);
      jours.push({ d: d0, v: somme(valides.filter(function (c) { var t = new Date(c.created_at); return t >= d0 && t < d1; })) });
    }
    zoneContenu.appendChild(h("div", { class: "carte graph" },
      h("p", { class: "etiquette", style: { marginBottom: "12px" }, text: "Ventes des 7 derniers jours" }), graphique(jours)));

    zoneContenu.appendChild(h("div", { class: "section-titre" }, h("h2", { text: "Dernières commandes" }),
      etat.commandes.length ? h("button", { class: "btn btn-texte", type: "button", text: "Tout voir", onclick: function () { etat.vue = "commandes"; etat.nonVues = 0; majMenu(); afficherVue(); } }) : null));
    var l = h("div", { class: "cmd-liste" });
    etat.commandes.slice(0, 5).forEach(function (c) { l.appendChild(carteCommande(c, false)); });
    if (!etat.commandes.length) l.appendChild(h("div", { class: "carte vide", text: "Pas encore de commande. Partagez votre lien pour recevoir les premières." }));
    zoneContenu.appendChild(l);
  }
  function tuile(lbl, val) { return h("div", { class: "carte chiffre" }, h("div", { class: "lbl", text: lbl }), h("div", { class: "val", text: val })); }

  function graphique(jours) {
    var NS = "http://www.w3.org/2000/svg", W = 560, H = 180, bas = 150, haut = 20;
    var max = Math.max.apply(null, jours.map(function (j) { return j.v; })) || 1;
    var svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Ventes par jour : " + jours.map(function (j) { return j.d.toLocaleDateString("fr-FR", { weekday: "long" }) + " " + fmt(j.v); }).join(", "));
    function el(t, a, txt) { var e = document.createElementNS(NS, t); for (var k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; }
    el("line", { x1: 0, x2: W, y1: bas + .5, y2: bas + .5, stroke: "#E2D9CB" });
    var pas = W / 7, larg = Math.min(44, pas * 0.56);
    jours.forEach(function (j, i) {
      var hBar = j.v ? Math.max(3, (j.v / max) * (bas - haut)) : 0;
      var x = i * pas + (pas - larg) / 2, estAuj = i === 6;
      if (hBar) el("rect", { x: x, y: bas - hBar, width: larg, height: hBar, rx: 5, fill: estAuj ? "#0B6B4F" : "#9CC4B3" });
      if (j.v && (j.v === max || estAuj)) el("text", { x: x + larg / 2, y: bas - hBar - 6, "text-anchor": "middle" }, D.montant(j.v, etat.boutique.devise));
      el("text", { x: x + larg / 2, y: bas + 20, "text-anchor": "middle", "font-weight": estAuj ? "600" : "400" },
        estAuj ? "Auj." : j.d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", ""));
    });
    return svg;
  }

  /* ---------- Commandes ---------- */
  function vueCommandes() {
    zoneContenu.append(h("h1", { text: "Commandes" }), h("p", { class: "sous", text: "Les nouvelles commandes arrivent ici toutes seules." }));
    var al = alerteEssai(); if (al) zoneContenu.appendChild(al);
    var f = h("div", { class: "filtres", role: "group", "aria-label": "Filtrer" });
    [["toutes", "Toutes"], ["nouvelle", "Nouvelles"], ["en_preparation", "En préparation"], ["livree", "Livrées"], ["annulee", "Annulées"]].forEach(function (x) {
      var n = x[0] === "toutes" ? etat.commandes.length : etat.commandes.filter(function (c) { return c.statut === x[0]; }).length;
      f.appendChild(h("button", { type: "button", "aria-pressed": String(etat.filtre === x[0]), text: x[1] + " · " + n,
        onclick: function () { etat.filtre = x[0]; afficherVue(); } }));
    });
    zoneContenu.appendChild(f);
    var l = h("div", { class: "cmd-liste" });
    var liste = etat.commandes.filter(function (c) { return etat.filtre === "toutes" || c.statut === etat.filtre; });
    liste.forEach(function (c) { l.appendChild(carteCommande(c, true)); });
    if (!liste.length) l.appendChild(h("div", { class: "carte vide", text: "Aucune commande ici." }));
    zoneContenu.appendChild(l);
  }

  function carteCommande(c, detail) {
    var carte = h("article", { class: "carte cmd" + (c._neuve ? " neuve" : "") },
      h("div", { class: "l1" },
        h("div", { style: { display: "flex", gap: "10px", alignItems: "center" } }, h("span", { class: "no", text: c.numero }), h("span", { class: "puce " + c.statut, text: STATUTS[c.statut] })),
        h("span", { class: "tt", text: fmt(c.total) })),
      h("div", { class: "l2", text: c.client_nom + " · " + heure(c.created_at) }));
    if (!detail) {
      carte.style.cursor = "pointer";
      carte.addEventListener("click", function () { etat.vue = "commandes"; etat.nonVues = 0; majMenu(); afficherVue(); });
      return carte;
    }
    var art = h("div", { class: "art" });
    (Array.isArray(c.articles) ? c.articles : []).forEach(function (a) {
      art.appendChild(h("div", { class: "r" }, h("span", { text: a.qte + " × " + a.nom }), h("span", { text: fmt(a.sous_total != null ? a.sous_total : a.prix * a.qte) })));
    });
    carte.appendChild(art);
    var infos = ["Téléphone : " + c.client_tel];
    if (c.adresse) infos.push("Adresse : " + c.adresse);
    if (c.note) infos.push("Note : " + c.note);
    carte.appendChild(h("p", { class: "infos", text: infos.join("\n") }));
    var actions = h("div", { class: "actions" });
    [["en_preparation", "En préparation"], ["livree", "Livrée"], ["annulee", "Annulée"]].forEach(function (s) {
      if (c.statut === s[0]) return;
      actions.appendChild(h("button", { class: "btn btn-petit " + (s[0] === "annulee" ? "btn-danger" : s[0] === "livree" ? "btn-action" : "btn-ligne"), type: "button", text: s[1],
        onclick: async function (e) {
          if (s[0] === "annulee" && !confirm("Annuler la commande " + c.numero + " ?")) return;
          bouton(e.currentTarget, true, "…");
          var r = await sb.from("commandes").update({ statut: s[0] }).eq("id", c.id);
          if (r.error) { D.toast("Échec : " + traduireErreur(r.error)); afficherVue(); return; }
          c.statut = s[0]; c._neuve = false; afficherVue();
        } }));
    });
    var telClient = String(c.client_tel || "").replace(/[^0-9]/g, "");
    if (telClient.length >= 8) actions.appendChild(h("a", { class: "btn btn-texte btn-petit", href: D.lienWhatsapp(telClient, "Bonjour " + c.client_nom + ", c'est " + etat.boutique.nom + " pour votre commande " + c.numero + ". "), target: "_blank", rel: "noopener", text: "Écrire au client" }));
    carte.appendChild(actions);
    return carte;
  }

  /* ---------- Produits ---------- */
  function vueProduits() {
    zoneContenu.append(h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "12px", flexWrap: "wrap" } },
      h("div", null, h("h1", { text: "Produits" }), h("p", { class: "sous", text: etat.produits.length + (etat.produits.length > 1 ? " produits" : " produit") + " dans votre boutique." })),
      h("button", { class: "btn btn-action", type: "button", text: "Ajouter un produit", onclick: function () { feuilleProduit(null); } })));
    var l = h("div", { class: "prod-liste" });
    var cats = {};
    etat.produits.forEach(function (p) {
      if (p.categorie) cats[p.categorie] = 1;
      var url = D.urlSure(p.photo_url);
      l.appendChild(h("div", { class: "carte prod-l" + (p.actif ? "" : " masque") },
        url ? h("img", { src: url, alt: "", loading: "lazy" }) : h("div", { class: "ph", text: p.nom.charAt(0).toUpperCase() }),
        h("div", null, h("div", { class: "nm", text: p.nom }), h("div", { class: "mt", text: fmt(p.prix) + (p.categorie ? " · " + p.categorie : "") + (p.actif ? "" : " · masqué") })),
        h("button", { class: "btn btn-ligne btn-petit", type: "button", text: "Modifier", onclick: function () { feuilleProduit(p); } })));
    });
    if (!etat.produits.length) l.appendChild(h("div", { class: "carte vide", text: "Votre boutique est vide. Ajoutez votre premier produit : une photo, un nom et un prix suffisent." }));
    zoneContenu.appendChild(l);
  }

  function ouvrirFeuille(titre) {
    var voile = h("div", { class: "feuille-voile" });
    var f = h("div", { class: "feuille", role: "dialog", "aria-modal": "true", "aria-label": titre }, h("h2", { text: titre }));
    function fermer() { voile.remove(); f.remove(); document.body.style.overflow = ""; document.removeEventListener("keydown", esc); }
    function esc(e) { if (e.key === "Escape") fermer(); }
    voile.addEventListener("click", fermer);
    document.addEventListener("keydown", esc);
    document.body.append(voile, f);
    document.body.style.overflow = "hidden";
    return { el: f, fermer: fermer };
  }

  // Réduit la photo (max 1000 px, JPEG) pour qu'elle charge vite sur un petit forfait
  function reduireImage(fichier, maxCote) {
    return new Promise(function (ok, ko) {
      var img = new Image(), url = URL.createObjectURL(fichier);
      img.onload = function () {
        var r = Math.min(1, maxCote / Math.max(img.width, img.height));
        var c = document.createElement("canvas");
        c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
        var ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? ok(b) : ko(new Error("image")); }, "image/jpeg", 0.82);
      };
      img.onerror = function () { URL.revokeObjectURL(url); ko(new Error("Cette image ne peut pas être lue.")); };
      img.src = url;
    });
  }
  async function envoyerImage(fichier, prefixe, maxCote) {
    var blob = await reduireImage(fichier, maxCote || 1000);
    var id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
    var chemin = etat.session.user.id + "/" + prefixe + "-" + id + ".jpg";
    var r = await sb.storage.from("produits").upload(chemin, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
    if (r.error) throw r.error;
    return sb.storage.from("produits").getPublicUrl(chemin).data.publicUrl;
  }

  function lirePrix(t) {
    var s = String(t || "").replace(/[\s  ]/g, "");
    if (/[.,]/.test(s)) return { err: "Écrivez le prix sans virgule, par exemple 36000." };
    if (!/^\d{1,12}$/.test(s)) return { err: "Entrez un prix en chiffres." };
    return { v: parseInt(s, 10) };
  }

  function feuilleProduit(p) {
    var F = ouvrirFeuille(p ? "Modifier le produit" : "Nouveau produit");
    var fichier = null;
    var vignette = h("div", { class: "ph" });
    function dessinerVignette(src) { vider(vignette); if (src) vignette.appendChild(h("img", { src: src, alt: "" })); else vignette.textContent = "Pas de photo"; }
    dessinerVignette(p && D.urlSure(p.photo_url));
    var entreePhoto = h("input", { type: "file", accept: "image/*", class: "sr", id: "p-photo" });
    entreePhoto.addEventListener("change", function () {
      fichier = entreePhoto.files[0] || null;
      if (fichier) dessinerVignette(URL.createObjectURL(fichier));
    });
    var nom = h("input", { type: "text", maxlength: 120, value: p ? p.nom : "", placeholder: "Ex. Gâteau au chocolat" });
    var prix = h("input", { type: "text", inputmode: "numeric", value: p ? String(p.prix) : "", placeholder: "Ex. 25000" });
    var listeCats = h("datalist", { id: "cats-existantes" });
    Object.keys(etat.produits.reduce(function (o, x) { if (x.categorie) o[x.categorie] = 1; return o; }, {})).forEach(function (c) { listeCats.appendChild(h("option", { value: c })); });
    var cat = h("input", { type: "text", maxlength: 40, list: "cats-existantes", value: (p && p.categorie) || "", placeholder: "Ex. Gâteaux" });
    var desc = h("textarea", { maxlength: 500, placeholder: "Facultatif" }); desc.value = (p && p.description) || "";
    var actif = h("input", { type: "checkbox", id: "p-actif" }); actif.checked = p ? p.actif : true;
    var msg = h("div", { role: "alert" });
    var go = h("button", { class: "btn btn-action btn-plein", type: "submit", text: "Enregistrer" });

    var form = h("form", { novalidate: true },
      h("div", { class: "photo-zone" }, vignette, h("div", null,
        h("label", { for: "p-photo", class: "btn btn-ligne btn-petit", text: "Choisir une photo" }), entreePhoto,
        h("p", { class: "aide petit muet", style: { marginTop: "6px" }, text: "Une photo claire, prise de jour." }))),
      champ("p-nom", "Nom du produit", nom),
      h("div", { class: "deux" }, champ("p-prix", "Prix (" + D.DEVISES[etat.boutique.devise].symbole + ")", prix), champ("p-cat", "Catégorie", cat)),
      listeCats,
      champ("p-desc", "Description", desc),
      h("label", { class: "interrupteur", for: "p-actif" }, h("span", null, h("b", { style: { fontWeight: 600 }, text: "Visible dans la boutique" }), h("br"), h("span", { class: "petit muet", text: "Décochez si le produit est épuisé." })), actif),
      msg, go,
      p ? h("button", { class: "btn btn-danger btn-plein", type: "button", text: "Supprimer ce produit", onclick: async function () {
        if (!confirm("Supprimer « " + p.nom + " » ? Les anciennes commandes restent gardées.")) return;
        var r = await sb.from("produits").delete().eq("id", p.id);
        if (r.error) { msg.appendChild(h("p", { class: "erreur", text: traduireErreur(r.error) })); return; }
        etat.produits = etat.produits.filter(function (x) { return x.id !== p.id; });
        F.fermer(); afficherVue(); D.toast("Produit supprimé");
      } }) : null,
      h("button", { class: "btn btn-texte btn-plein", type: "button", text: "Fermer", onclick: F.fermer }));

    form.addEventListener("submit", async function (e) {
      e.preventDefault(); vider(msg);
      var px = lirePrix(prix.value);
      if (nom.value.trim().length < 1) return msg.appendChild(h("p", { class: "erreur", text: "Donnez un nom au produit." }));
      if (px.err) return msg.appendChild(h("p", { class: "erreur", text: px.err }));
      bouton(go, true, fichier ? "Envoi de la photo…" : "Enregistrement…");
      try {
        var donnees = { nom: nom.value.trim(), prix: px.v, categorie: cat.value.trim() || null, description: desc.value.trim() || null, actif: actif.checked };
        if (fichier) donnees.photo_url = await envoyerImage(fichier, "produit", 1000);
        var r;
        if (p) r = await sb.from("produits").update(donnees).eq("id", p.id).select("*").single();
        else {
          donnees.boutique_id = etat.boutique.id;
          donnees.ordre = etat.produits.reduce(function (m, x) { return Math.max(m, x.ordre); }, 0) + 1;
          r = await sb.from("produits").insert(donnees).select("*").single();
        }
        if (r.error) throw r.error;
        if (p) etat.produits = etat.produits.map(function (x) { return x.id === p.id ? r.data : x; });
        else etat.produits.push(r.data);
        F.fermer(); afficherVue(); D.toast(p ? "Produit modifié" : "Produit ajouté");
      } catch (err) {
        bouton(go, false);
        msg.appendChild(h("p", { class: "erreur", text: traduireErreur(err) }));
      }
    });
    F.el.appendChild(form);
    if (!p) nom.focus();
  }

  /* ---------- Ma boutique ---------- */
  function vueBoutique() {
    var b = etat.boutique;
    var brouillon = { nom: b.nom, description: b.description || "", ville: b.ville || "", whatsapp: b.whatsapp, devise: b.devise, theme_couleur: D.couleurSure(b.theme_couleur), theme_mode: b.theme_mode, logo_url: b.logo_url };
    var fichierLogo = null, apercuLogo = D.urlSure(b.logo_url);

    zoneContenu.append(h("h1", { text: "Ma boutique" }), h("p", { class: "sous", text: "Ce que vos clients voient, et comment partager votre lien." }));

    var nom = h("input", { type: "text", maxlength: 80, value: brouillon.nom });
    var desc = h("textarea", { maxlength: 500, placeholder: "Ex. Gâteaux sur commande, livraison à Himbi et au centre-ville." }); desc.value = brouillon.description;
    var ville = h("input", { type: "text", maxlength: 80, value: brouillon.ville, placeholder: "Ex. Goma" });
    var wa = h("input", { type: "tel", inputmode: "tel", maxlength: 20, value: brouillon.whatsapp });
    var devise = selectDevise(brouillon.devise);
    var entreeLogo = h("input", { type: "file", accept: "image/*", class: "sr", id: "b-logo" });
    var mini = h("div", { class: "mini" });

    [nom, desc, ville].forEach(function (i) { i.addEventListener("input", function () { brouillon.nom = nom.value; brouillon.description = desc.value; brouillon.ville = ville.value; dessinerMini(); }); });
    entreeLogo.addEventListener("change", function () { fichierLogo = entreeLogo.files[0] || null; if (fichierLogo) { apercuLogo = URL.createObjectURL(fichierLogo); dessinerMini(); } });

    var nuancier = h("div", { class: "nuancier", role: "group", "aria-label": "Couleur du thème" });
    function dessinerNuancier() {
      vider(nuancier);
      COULEURS.forEach(function (c) {
        nuancier.appendChild(h("button", { type: "button", "aria-label": "Couleur " + c, "aria-pressed": String(brouillon.theme_couleur.toUpperCase() === c), style: { background: c },
          onclick: function () { brouillon.theme_couleur = c; dessinerNuancier(); dessinerMini(); } }));
      });
    }
    var modes = h("div", { class: "modes", role: "group", "aria-label": "Mode" });
    function dessinerModes() {
      vider(modes);
      [["clair", "Clair"], ["sombre", "Sombre"]].forEach(function (m) {
        modes.appendChild(h("button", { type: "button", "aria-pressed": String(brouillon.theme_mode === m[0]), text: m[1], onclick: function () { brouillon.theme_mode = m[0]; dessinerModes(); dessinerMini(); } }));
      });
    }
    function dessinerMini() {
      vider(mini);
      var sombre = brouillon.theme_mode === "sombre", c = brouillon.theme_couleur, sur = D.texteSur(c);
      var fond = sombre ? "#14110F" : "#F6F1E9", surface = sombre ? "#1E1A17" : "#fff", texte = sombre ? "#F6F1E9" : "#14110F", ligne = sombre ? "#3A332D" : "#E2D9CB";
      var lg = h("div", { class: "lg", style: { background: c, color: sur } });
      if (apercuLogo) lg.appendChild(h("img", { src: apercuLogo, alt: "" })); else lg.textContent = (brouillon.nom || "?").trim().charAt(0).toUpperCase();
      var ex = etat.produits.filter(function (p) { return p.actif; }).slice(0, 3);
      if (!ex.length) ex = [{ nom: "Votre produit", prix: 5000 }, { nom: "Un autre produit", prix: 12000 }];
      mini.appendChild(h("div", { class: "e", style: { background: fond, color: texte } },
        h("div", { class: "t", style: { borderBottom: "1px solid " + ligne } }, lg, h("div", null, h("b", { text: brouillon.nom || "Nom de la boutique" }), h("small", { text: brouillon.ville || "Votre ville" }))),
        ex.map(function (p) { return h("div", { class: "p", style: { background: surface, border: "1px solid " + ligne } }, h("span", { text: p.nom }), h("span", { class: "num", text: D.montant(p.prix, devise.value) })); }),
        h("div", { class: "c", style: { background: c, color: sur } }, h("span", { text: "Voir le panier" }), h("span", { class: "num", text: D.montant(ex[0].prix, devise.value) }))));
    }
    devise.addEventListener("change", dessinerMini);
    dessinerNuancier(); dessinerModes(); dessinerMini();

    var msg = h("div", { role: "alert" });
    var go = h("button", { class: "btn btn-action btn-plein", type: "submit", text: "Enregistrer les changements" });
    var form = h("form", { class: "pile", novalidate: true },
      h("div", { class: "carte bloc-r pile" }, h("h2", { text: "Informations" }),
        h("div", { class: "photo-zone" }, h("div", { class: "ph", style: { borderRadius: "14px", width: "72px", height: "72px" } }, apercuLogo ? h("img", { src: apercuLogo, alt: "" }) : "Logo"),
          h("div", null, h("label", { for: "b-logo", class: "btn btn-ligne btn-petit", text: "Changer le logo" }), entreeLogo)),
        champ("b-nom", "Nom", nom), champ("b-desc", "Description", desc), champ("b-ville", "Ville ou quartier", ville),
        champ("b-wa", "Numéro WhatsApp qui reçoit les commandes", wa), champ("b-devise", "Monnaie", devise)),
      h("div", { class: "carte bloc-r pile" }, h("h2", { text: "Apparence" }),
        h("div", null, h("p", { class: "etiquette", style: { marginBottom: "10px" }, text: "Couleur" }), nuancier),
        h("div", null, h("p", { class: "etiquette", style: { marginBottom: "10px" }, text: "Fond" }), modes)),
      msg, go);
    entreeLogo.addEventListener("change", function () { var ph = form.querySelector(".photo-zone .ph"); if (fichierLogo) { vider(ph).appendChild(h("img", { src: apercuLogo, alt: "" })); } });

    form.addEventListener("submit", async function (e) {
      e.preventDefault(); vider(msg);
      var w = D.normaliserWhatsapp(wa.value);
      if (nom.value.trim().length < 2) return msg.appendChild(h("p", { class: "erreur", text: "Le nom est trop court." }));
      if (!w) return msg.appendChild(h("p", { class: "erreur", text: "Numéro WhatsApp invalide. Exemple : +243 971 000 000." }));
      bouton(go, true, "Enregistrement…");
      try {
        var maj = { nom: nom.value.trim(), description: desc.value.trim() || null, ville: ville.value.trim() || null, whatsapp: w, devise: devise.value, theme_couleur: brouillon.theme_couleur, theme_mode: brouillon.theme_mode };
        if (fichierLogo) maj.logo_url = await envoyerImage(fichierLogo, "logo", 400);
        var r = await sb.from("boutiques").update(maj).eq("id", b.id).select("*").single();
        if (r.error) throw r.error;
        etat.boutique = r.data;
        bouton(go, false); D.toast("Boutique enregistrée");
        tableau();
      } catch (err) { bouton(go, false); msg.appendChild(h("p", { class: "erreur", text: traduireErreur(err) })); }
    });

    // Lien, partage, QR
    var url = lienVitrine();
    var qrZone = h("div", { class: "qr" });
    try {
      var qr = window.qrcode(0, "M"); qr.addData(url); qr.make();
      // SVG produit par la bibliothèque à partir de NOTRE lien (slug validé), aucune donnée client
      qrZone.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
    } catch (e) { qrZone.textContent = "QR code indisponible"; }

    var partage = h("div", { class: "carte bloc-r" }, h("h2", { text: "Votre lien" }),
      h("div", { class: "lien-boite" }, h("span", { text: url })),
      h("div", { class: "boutons-lien" },
        h("button", { class: "btn btn-action", type: "button", text: "Copier le lien", onclick: async function () {
          try { await navigator.clipboard.writeText(url); D.toast("Lien copié"); }
          catch (e) { prompt("Copiez votre lien :", url); }
        } }),
        h("a", { class: "btn btn-ligne", href: "https://wa.me/?text=" + encodeURIComponent("Commandez chez " + etat.boutique.nom + " directement ici : " + url), target: "_blank", rel: "noopener", text: "Partager sur WhatsApp" })),
      qrZone,
      h("button", { class: "btn btn-ligne btn-plein", style: { marginTop: "8px" }, type: "button", text: "Imprimer le QR code", onclick: function () { imprimerQR(qrZone, url); } }));

    zoneContenu.appendChild(h("div", { class: "reglages" }, form,
      h("div", { class: "apercu-col pile" }, h("div", null, h("p", { class: "etiquette", style: { marginBottom: "10px" }, text: "Aperçu en direct" }), mini), partage)));
  }

  function imprimerQR(qrZone, url) {
    var ancien = document.getElementById("impression"); if (ancien) ancien.remove();
    var style = h("style", { id: "style-impr", text: "@media print{body>*{display:none!important}#impression{display:flex!important}}#impression{display:none;flex-direction:column;align-items:center;justify-content:center;gap:18px;min-height:90vh;text-align:center;font-family:'Schibsted Grotesk',sans-serif}#impression svg{width:9cm;height:9cm}#impression h1{font-size:34px}#impression p{font-size:20px}" });
    var qr = qrZone.querySelector("svg");
    var zone = h("div", { id: "impression" },
      h("h1", { text: etat.boutique.nom }),
      h("p", { text: "Scannez pour commander. La commande arrive sur notre WhatsApp." }),
      qr ? qr.cloneNode(true) : null,
      h("p", { text: url.replace(/^https?:\/\//, "") }),
      h("img", { src: "/assets/dukaa-logo.png", alt: "dukaa", style: { height: "24px", width: "auto" } }));
    document.body.append(style, zone);
    setTimeout(function () { window.print(); }, 150);
  }

  /* ---------- Abonnement ---------- */
  function vueAbonnement() {
    var b = etat.boutique, j = joursRestants(b);
    var paye = b.paye_jusqu_au && new Date(b.paye_jusqu_au) > new Date();
    zoneContenu.append(h("h1", { text: "Abonnement" }), h("p", { class: "sous", text: "10 $ par mois. On ne touche jamais l'argent de vos ventes." }));
    var titre, sous;
    if (j <= 0) { titre = "Accès terminé"; sous = "Votre boutique ne prend plus de commandes. Vos produits et vos commandes sont gardés."; }
    else if (paye) { titre = j + (j > 1 ? " jours" : " jour"); sous = "Abonnement payé jusqu'au " + new Date(b.paye_jusqu_au).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) + "."; }
    else { titre = j + (j > 1 ? " jours" : " jour"); sous = "d'essai gratuit restant" + (j > 1 ? "s" : "") + ", jusqu'au " + new Date(b.essai_jusqu_au).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) + "."; }

    var texte = "Bonjour Dukaa, je veux payer mon abonnement (10 $ par mois).\nBoutique : " + b.nom + "\nLien : " + lienVitrine() + "\nE-mail : " + (etat.session.user.email || "");
    zoneContenu.appendChild(h("div", { class: "carte abo" },
      h("p", { class: "etiquette", text: paye ? "Abonnement actif" : j > 0 ? "Essai gratuit" : "Abonnement" }),
      h("div", { class: "jours", text: titre }), h("p", { class: "muet", text: sous }),
      h("ol", null,
        h("li", { text: "Appuyez sur « Payer mon abonnement » : WhatsApp s'ouvre avec un message prêt." }),
        h("li", { text: "Envoyez le message. Nous vous répondons avec le moyen de paiement (Mobile Money)." }),
        h("li", { text: "Dès réception, nous activons votre mois. Rien n'est encaissé sur ce site." })),
      h("a", { class: "btn btn-action btn-plein", href: D.lienWhatsapp(NUMERO_DUKAA, texte), target: "_blank", rel: "noopener", text: "Payer mon abonnement" })));

    zoneContenu.appendChild(h("div", { class: "carte abo", style: { marginTop: "16px" } },
      h("p", { class: "etiquette", text: "Mon compte" }),
      h("p", { class: "muet", style: { margin: "6px 0 16px" }, text: etat.session.user.email || "" }),
      h("button", { class: "btn btn-ligne", type: "button", text: "Se déconnecter", onclick: async function () { await sb.auth.signOut(); } })));
  }
})();
