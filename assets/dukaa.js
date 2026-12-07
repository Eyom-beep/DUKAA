/* dukaa — outils communs. Seule la clé PUBLIQUE est ici (jamais de clé secrète). */
(function () {
  "use strict";

  var SUPABASE_URL = "https://znleqggviauxbtxhludj.supabase.co";
  var SUPABASE_CLE_PUBLIQUE = "sb_publishable_mMPMSYajqGEMxfO5dp6Ffg_7gZ6TcFp";

  var DEVISES = {
    CDF: { nom: "Franc congolais", symbole: "FC" },
    USD: { nom: "Dollar américain", symbole: "$" },
    XAF: { nom: "Franc CFA (Afrique centrale)", symbole: "FCFA" },
    XOF: { nom: "Franc CFA (Afrique de l'Ouest)", symbole: "FCFA" },
    KES: { nom: "Shilling kényan", symbole: "KSh" },
    RWF: { nom: "Franc rwandais", symbole: "FRw" },
    UGX: { nom: "Shilling ougandais", symbole: "USh" },
    TZS: { nom: "Shilling tanzanien", symbole: "TSh" },
    BIF: { nom: "Franc burundais", symbole: "FBu" },
    NGN: { nom: "Naira", symbole: "₦" },
    GHS: { nom: "Cedi", symbole: "GH₵" }
  };

  // 36000 -> "36 000 FC" (espace fine insécable pour les milliers)
  function montant(n, devise) {
    var v = Math.round(Number(n) || 0);
    var s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    var sym = (DEVISES[devise] || { symbole: devise || "" }).symbole;
    return (v < 0 ? "-" : "") + s + " " + sym;
  }

  // Crée un élément. Les enfants texte deviennent des nœuds texte : jamais de HTML injecté.
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === "class") el.className = v;
        else if (k === "text") el.textContent = v;
        else if (k.slice(0, 2) === "on" && typeof v === "function") el.addEventListener(k.slice(2), v);
        else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
        else el.setAttribute(k, v === true ? "" : String(v));
      });
    }
    for (var i = 2; i < arguments.length; i++) ajouter(el, arguments[i]);
    return el;
  }
  function ajouter(el, c) {
    if (c === null || c === undefined || c === false) return;
    if (Array.isArray(c)) { c.forEach(function (x) { ajouter(el, x); }); return; }
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  function vider(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }

  // Une URL d'image n'est acceptée que si elle vient de notre stockage Supabase
  function urlSure(u) {
    if (typeof u !== "string") return null;
    return u.indexOf(SUPABASE_URL + "/storage/v1/object/public/") === 0 ? u : null;
  }
  function couleurSure(c, defaut) {
    return /^#[0-9A-Fa-f]{6}$/.test(c || "") ? c : (defaut || "#0B6B4F");
  }
  // Texte blanc ou encre selon la clarté de la couleur de fond
  function texteSur(hex) {
    hex = couleurSure(hex);
    var r = parseInt(hex.substr(1, 2), 16) / 255, g = parseInt(hex.substr(3, 2), 16) / 255, b = parseInt(hex.substr(5, 2), 16) / 255;
    function lin(c) { return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    var L = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return L > 0.36 ? "#14110F" : "#FFFFFF";
  }

  function slugifier(t) {
    return String(t || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().replace(/&/g, " et ")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
      .slice(0, 30).replace(/-+$/g, "");
  }
  function slugValide(s) { return /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/.test(s || ""); }

  // "+243 971 000 000" / "00243..." -> "+243971000000" ; null si invalide
  function normaliserWhatsapp(t) {
    var s = String(t || "").replace(/[\s().-]/g, "");
    if (s.indexOf("00") === 0) s = "+" + s.slice(2);
    return /^\+[1-9][0-9]{7,14}$/.test(s) ? s : null;
  }

  function lienWhatsapp(numero, texte) {
    return "https://wa.me/" + String(numero).replace(/[^0-9]/g, "") + "?text=" + encodeURIComponent(texte);
  }

  function toast(texte, ms) {
    var t = h("div", { class: "toast", role: "status", text: texte });
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 2600);
  }

  function client() {
    if (!window.supabase) throw new Error("supabase-js non chargé");
    if (!window.__dukaa) window.__dukaa = window.supabase.createClient(SUPABASE_URL, SUPABASE_CLE_PUBLIQUE);
    return window.__dukaa;
  }

  function stockage(cle, valeur) {
    try {
      if (valeur === undefined) return JSON.parse(localStorage.getItem(cle) || "null");
      if (valeur === null) localStorage.removeItem(cle);
      else localStorage.setItem(cle, JSON.stringify(valeur));
    } catch (e) { return null; }
  }

  window.Dukaa = {
    SUPABASE_URL: SUPABASE_URL,
    CLE_PUBLIQUE: SUPABASE_CLE_PUBLIQUE,
    DEVISES: DEVISES,
    montant: montant, h: h, vider: vider, urlSure: urlSure, couleurSure: couleurSure,
    texteSur: texteSur, slugifier: slugifier, slugValide: slugValide,
    normaliserWhatsapp: normaliserWhatsapp, lienWhatsapp: lienWhatsapp,
    toast: toast, client: client, stockage: stockage
  };
})();
