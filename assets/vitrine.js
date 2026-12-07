/* dukaa — vitrine publique /b/slug */
(function () {
  "use strict";
  var D = window.Dukaa, h = D.h;
  var sb = D.client();
  var page = document.getElementById("page");
  var barre = document.getElementById("barre");

  var slug = (location.pathname.match(/^\/b\/([^\/?#]+)/) || [])[1] ||
             new URLSearchParams(location.search).get("s") || "";
  slug = decodeURIComponent(slug).toLowerCase();

  var boutique = null, produits = [], categorie = null;
  var cleStock = "dukaa_panier_" + slug;
  var panier = D.stockage(cleStock) || {};           // { produitId: qte }
  var client = D.stockage("dukaa_client") || {};     // nom, tel, adresse

  function etat(titre, texte) {
    D.vider(page).appendChild(h("div", { class: "etat" }, h("h1", { text: titre }), h("p", { text: texte })));
    barre.classList.add("cache");
  }

  function fmt(n) { return D.montant(n, boutique.devise); }

  async function charger() {
    if (!D.slugValide(slug)) return etat("Boutique introuvable", "Vérifiez le lien qu'on vous a envoyé.");
    var r = await sb.from("boutiques")
      .select("id, slug, nom, whatsapp, devise, description, ville, logo_url, theme_couleur, theme_mode, essai_jusqu_au, paye_jusqu_au")
      .eq("slug", slug).maybeSingle();
    if (r.error) return etat("Connexion difficile", "Nous n'arrivons pas à joindre la boutique. Réessayez dans un instant.");
    if (!r.data) return etat("Boutique introuvable", "Vérifiez le lien qu'on vous a envoyé.");
    boutique = r.data;

    var p = await sb.from("produits")
      .select("id, nom, description, prix, photo_url, categorie, ordre")
      .eq("boutique_id", boutique.id).eq("actif", true)
      .order("ordre", { ascending: true }).order("created_at", { ascending: true });
    produits = p.data || [];

    // Nettoie le panier des produits disparus
    Object.keys(panier).forEach(function (id) { if (!produits.some(function (x) { return x.id === id; })) delete panier[id]; });

    appliquerTheme();
    afficher();
  }

  function appliquerTheme() {
    var c = D.couleurSure(boutique.theme_couleur);
    document.documentElement.style.setProperty("--theme", c);
    document.documentElement.style.setProperty("--sur-theme", D.texteSur(c));
    if (boutique.theme_mode === "sombre") {
      document.body.classList.add("sombre");
      document.querySelector('meta[name=theme-color]').setAttribute("content", "#14110F");
    }
    document.title = boutique.nom + " · Commander en ligne";
  }

  function ouverte() {
    var fin = Math.max(new Date(boutique.essai_jusqu_au).getTime(), boutique.paye_jusqu_au ? new Date(boutique.paye_jusqu_au).getTime() : 0);
    return fin > Date.now();
  }

  function afficher() {
    D.vider(page);
    var logoUrl = D.urlSure(boutique.logo_url);
    page.appendChild(h("header", { class: "tete" },
      logoUrl ? h("img", { class: "logo", src: logoUrl, alt: "" }) : h("div", { class: "logo", "aria-hidden": "true", text: boutique.nom.trim().charAt(0).toUpperCase() }),
      h("div", null, h("h1", { text: boutique.nom }), boutique.ville ? h("p", { class: "lieu", text: boutique.ville }) : null)
    ));
    if (boutique.description) page.appendChild(h("p", { class: "descr", text: boutique.description }));

    if (!ouverte()) {
      page.appendChild(h("div", { class: "etat" }, h("h1", { text: "Commandes en pause" }),
        h("p", { text: "Cette boutique ne prend pas de commandes en ligne pour le moment. Vous pouvez lui écrire directement." }),
        h("a", { class: "btn btn-ligne", style: { marginTop: "18px" }, href: D.lienWhatsapp(boutique.whatsapp, "Bonjour " + boutique.nom + ","), text: "Écrire sur WhatsApp" })));
      page.appendChild(pied());
      return;
    }

    if (!produits.length) {
      page.appendChild(h("div", { class: "etat" }, h("h1", { text: "Bientôt des produits" }), h("p", { text: "La boutique prépare son catalogue. Revenez un peu plus tard." })));
      page.appendChild(pied());
      return;
    }

    var cats = [];
    produits.forEach(function (p) { var c = (p.categorie || "").trim(); if (c && cats.indexOf(c) < 0) cats.push(c); });
    if (cats.length > 1) {
      var nav = h("nav", { class: "cats", "aria-label": "Catégories" });
      [null].concat(cats).forEach(function (c) {
        nav.appendChild(h("button", { type: "button", "aria-pressed": String(categorie === c), text: c || "Tout",
          onclick: function () { categorie = c; afficher(); } }));
      });
      page.appendChild(nav);
    }

    var liste = h("div", { class: "liste" });
    var visibles = produits.filter(function (p) { return !categorie || (p.categorie || "").trim() === categorie; });
    var groupe = null;
    visibles.forEach(function (p) {
      var g = (p.categorie || "").trim();
      if (!categorie && cats.length > 1 && g !== groupe) { groupe = g; liste.appendChild(h("p", { class: "groupe-titre", text: g || "Autres" })); }
      liste.appendChild(carteProduit(p));
    });
    page.appendChild(liste);
    page.appendChild(pied());
    majBarre();
  }

  function pied() {
    return h("footer", { class: "pied" }, h("a", { href: "/", target: "_blank", rel: "noopener" },
      h("img", { src: "/assets/favicon-32.png", alt: "" }), "Propulsé par dukaa"));
  }

  function carteProduit(p) {
    var url = D.urlSure(p.photo_url);
    var zone = h("div");
    function dessinerBouton() {
      D.vider(zone);
      var q = panier[p.id] || 0;
      if (!q) zone.appendChild(h("button", { class: "ajouter", type: "button", "aria-label": "Ajouter " + p.nom, text: "Ajouter", onclick: function () { changer(p.id, 1); dessinerBouton(); } }));
      else zone.appendChild(h("div", { class: "stepper" },
        h("button", { type: "button", "aria-label": "Retirer un", text: "−", onclick: function () { changer(p.id, -1); dessinerBouton(); } }),
        h("span", { "aria-live": "polite", text: q }),
        h("button", { type: "button", "aria-label": "Ajouter un", text: "+", onclick: function () { changer(p.id, 1); dessinerBouton(); } })));
    }
    dessinerBouton();
    return h("article", { class: "prod" },
      url ? h("img", { class: "photo", src: url, alt: "", loading: "lazy" }) : h("div", { class: "photo vide", "aria-hidden": "true", text: p.nom.trim().charAt(0).toUpperCase() }),
      h("div", null,
        h("h3", { text: p.nom }),
        p.description ? h("p", { class: "d", text: p.description }) : null,
        h("div", { class: "bas" }, h("span", { class: "px", text: fmt(p.prix) }), zone)));
  }

  function changer(id, delta) {
    var q = (panier[id] || 0) + delta;
    if (q <= 0) delete panier[id]; else panier[id] = Math.min(q, 999);
    D.stockage(cleStock, panier);
    majBarre();
  }

  function lignesPanier() {
    return Object.keys(panier).map(function (id) {
      var p = produits.find(function (x) { return x.id === id; });
      return p ? { p: p, qte: panier[id] } : null;
    }).filter(Boolean);
  }
  function totalLocal() { return lignesPanier().reduce(function (s, l) { return s + l.p.prix * l.qte; }, 0); }

  function majBarre() {
    var l = lignesPanier(), n = l.reduce(function (s, x) { return s + x.qte; }, 0);
    if (!n) { barre.classList.add("cache"); return; }
    barre.classList.remove("cache");
    document.getElementById("barre-gauche").textContent = "Voir le panier · " + n + (n > 1 ? " articles" : " article");
    document.getElementById("barre-total").textContent = fmt(totalLocal());
  }
  document.getElementById("ouvrir-panier").addEventListener("click", ouvrirPanier);

  var voile, panneau;
  function fermer() { if (voile) voile.remove(); if (panneau) panneau.remove(); voile = panneau = null; document.body.style.overflow = ""; }

  function ouvrirPanier() {
    fermer();
    voile = h("div", { class: "voile", onclick: fermer });
    panneau = h("div", { class: "panneau", role: "dialog", "aria-modal": "true", "aria-label": "Votre panier" });
    document.body.append(voile, panneau);
    document.body.style.overflow = "hidden";
    dessinerPanier();
  }

  function dessinerPanier() {
    D.vider(panneau);
    var l = lignesPanier();
    if (!l.length) { fermer(); afficher(); return; }
    panneau.appendChild(h("div", { class: "poignee" }));
    panneau.appendChild(h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center" } },
      h("h2", { text: "Votre commande" }), h("button", { class: "btn btn-texte", type: "button", text: "Fermer", onclick: fermer })));
    var lignes = h("div", { class: "lignes" });
    l.forEach(function (x) {
      lignes.appendChild(h("div", { class: "ligne" },
        h("div", null, h("div", { class: "n", text: x.p.nom }), h("div", { class: "st", text: fmt(x.p.prix) + " × " + x.qte + " = " + fmt(x.p.prix * x.qte) })),
        h("div", { class: "stepper" },
          h("button", { type: "button", "aria-label": "Retirer un", text: "−", onclick: function () { changer(x.p.id, -1); dessinerPanier(); } }),
          h("span", { text: x.qte }),
          h("button", { type: "button", "aria-label": "Ajouter un", text: "+", onclick: function () { changer(x.p.id, 1); dessinerPanier(); } }))));
    });
    panneau.appendChild(lignes);
    panneau.appendChild(h("div", { class: "total" }, h("span", { text: "Total" }), h("span", { text: fmt(totalLocal()) })));

    var nom = h("input", { type: "text", id: "c-nom", autocomplete: "name", required: true, maxlength: 80, value: client.nom || "" });
    var tel = h("input", { type: "tel", id: "c-tel", autocomplete: "tel", inputmode: "tel", required: true, maxlength: 20, placeholder: "+243 970 000 000", value: client.tel || "" });
    var adr = h("textarea", { id: "c-adr", autocomplete: "street-address", maxlength: 300, placeholder: "Quartier, avenue, numéro, repère" });
    adr.value = client.adresse || "";
    var note = h("textarea", { id: "c-note", maxlength: 500, placeholder: "Une précision pour le commerçant (facultatif)" });
    var err = h("p", { class: "erreur", role: "alert" });
    var bouton = h("button", { class: "commander", type: "submit", text: "Commander sur WhatsApp" });

    var form = h("form", { class: "form", novalidate: true },
      h("div", { class: "champ" }, h("label", { for: "c-nom", text: "Votre nom" }), nom),
      h("div", { class: "champ" }, h("label", { for: "c-tel", text: "Votre téléphone" }), tel),
      h("div", { class: "champ" }, h("label", { for: "c-adr", text: "Adresse de livraison" }), adr),
      h("div", { class: "champ" }, h("label", { for: "c-note", text: "Note" }), note),
      err, bouton);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      err.textContent = "";
      if (nom.value.trim().length < 2) { err.textContent = "Indiquez votre nom."; nom.focus(); return; }
      if (tel.value.replace(/[^0-9]/g, "").length < 8) { err.textContent = "Indiquez un numéro de téléphone valide."; tel.focus(); return; }
      client = { nom: nom.value.trim(), tel: tel.value.trim(), adresse: adr.value.trim() };
      D.stockage("dukaa_client", client);
      envoyer(client, note.value.trim(), bouton, err);
    });
    panneau.appendChild(form);
  }

  function texteWhatsapp(numero, articles, total, c, note) {
    var t = [];
    t.push("Bonjour " + boutique.nom + ", voici ma commande" + (numero ? " *" + numero + "*" : "") + " :");
    t.push("");
    articles.forEach(function (a) { t.push(a.qte + " × " + a.nom + " — " + fmt(a.prix * a.qte)); });
    t.push("");
    t.push("*Total : " + fmt(total) + "*");
    t.push("");
    t.push("Nom : " + c.nom);
    t.push("Téléphone : " + c.tel);
    if (c.adresse) t.push("Adresse : " + c.adresse);
    if (note) t.push("Note : " + note);
    if (!numero) { t.push(""); t.push("(Commande envoyée sans numéro : connexion lente)"); }
    return t.join("\n");
  }

  function avecDelai(promesse, ms) {
    return Promise.race([promesse, new Promise(function (_, rej) { setTimeout(function () { rej(new Error("delai")); }, ms); })]);
  }

  async function envoyer(c, note, bouton, err) {
    bouton.disabled = true;
    bouton.textContent = "Envoi de la commande…";
    var articles = lignesPanier().map(function (x) { return { id: x.p.id, qte: x.qte }; });
    var res = null, horsLigne = false;
    try {
      var r = await avecDelai(sb.rpc("passer_commande", {
        p_slug: boutique.slug, p_articles: articles, p_nom: c.nom, p_tel: c.tel, p_adresse: c.adresse || null, p_note: note || null
      }), 5000);
      if (r.error) {
        // Erreur métier claire (panier, boutique fermée, limite) : on l'affiche
        if (r.error.code === "P0001" || r.error.code === "P0002") {
          bouton.disabled = false; bouton.textContent = "Commander sur WhatsApp";
          err.textContent = r.error.message;
          return;
        }
        horsLigne = true;
      } else res = r.data;
    } catch (e) { horsLigne = true; }

    var texte;
    if (res) {
      texte = texteWhatsapp(res.numero, res.articles, res.total, c, note);
      // E-mail au commerçant (ne bloque jamais la commande)
      try {
        fetch(D.SUPABASE_URL + "/functions/v1/notifier", {
          method: "POST", keepalive: true,
          headers: { "Content-Type": "application/json", apikey: D.CLE_PUBLIQUE },
          body: JSON.stringify({ type: "commande", slug: boutique.slug, numero: res.numero })
        }).catch(function () {});
      } catch (e) {}
    } else {
      // La base ne répond pas : on n'empêche jamais la vente
      var loc = lignesPanier().map(function (x) { return { nom: x.p.nom, prix: x.p.prix, qte: x.qte }; });
      texte = texteWhatsapp(null, loc, totalLocal(), c, note);
    }

    panier = {}; D.stockage(cleStock, null);
    var lien = D.lienWhatsapp(boutique.whatsapp, texte);
    D.vider(panneau);
    panneau.appendChild(h("div", { class: "confirm" },
      h("p", { class: "muet", text: res ? "Commande enregistrée" : "Commande prête" }),
      res ? h("span", { class: "mono", text: res.numero }) : null,
      h("p", { text: res ? "Total : " + fmt(res.total) + ". Envoyez-la maintenant sur WhatsApp pour que " + boutique.nom + " la reçoive." :
                          "La connexion est lente. Envoyez votre commande sur WhatsApp, " + boutique.nom + " la recevra." }),
      h("a", { class: "commander", style: { display: "flex", alignItems: "center", justifyContent: "center", textDecoration: "none", marginTop: "20px" }, href: lien, text: "Ouvrir WhatsApp" }),
      h("button", { class: "btn btn-texte", type: "button", style: { marginTop: "10px" }, text: "Retour à la boutique", onclick: function () { fermer(); afficher(); } })));
    setTimeout(function () { location.href = lien; }, 600);
  }

  charger().catch(function () { etat("Connexion difficile", "Nous n'arrivons pas à joindre la boutique. Réessayez dans un instant."); });
})();
