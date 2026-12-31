/* =========================================================
   SwingUp — mode vocal et vent (bêta 8).
   S'appuie sur le moteur de la page : S, measure, pickClub, elevations,
   uR… via window.__moteur, plus Store, LANG et toast. Rien ne quitte le téléphone côté micro.
   ========================================================= */
(function(){
"use strict";
const { S, measure, pickClub, elevations, uR, refresh, sizeMap, veilleOn, unite, zActive, zDist } = window.__moteur;
const g = id => document.getElementById(id);
const base = new URL("voix/", location.href).href;
const lire = (k, d) => { try{ const v = JSON.parse(Store.get(k)); return v == null ? d : v; }catch(e){ return d; } };
const ecrire = (k, v) => { try{ Store.set(k, JSON.stringify(v)); }catch(e){} };
const pause = ms => new Promise(r => setTimeout(r, ms));
/* Langue : le français est écrit ici ; anglais, espagnol et allemand sont dans langues.js. */
/* La langue du compte (mémorisée à la connexion) prime sur celle du téléphone, comme dans l'app. */
const LV = (() => { try{ if (LANGUES.includes(LANG_URL)) return LANG_URL; const l = Store.get("lang"); if (LANGUES.includes(l)) return l; }catch(e){} return LANG; })();
const P = LV === "fr" ? null : (window.SwingVoixLangues || {})[LV] || null;
const tr = (fr, ...v) => v.reduce((t, x, i) => t.split("{" + i + "}").join(x), (P && P.t[fr]) || fr);
const nomClub = n => window.__moteur.nom ? window.__moteur.nom(n) : n;

/* =================== VENT =================== */
let vent = null, ventBusy = false, ventEssai = 0;
const VENT_MS = 10 * 60 * 1000;
const loin = (a, b, c, d) => Math.hypot((a - c) * 111320, (b - d) * 111320 * Math.cos(a * Math.PI / 180));
async function majVent(force){
  if (!S.pos || ventBusy) return;
  const perime = !vent || Date.now() - vent.t > VENT_MS || loin(S.pos.lat, S.pos.lon, vent.lat, vent.lon) > 3000;
  if (!force && (!perime || Date.now() - ventEssai < 60000)) return;
  ventBusy = true; ventEssai = Date.now();
  try{
    const lat = S.pos.lat, lon = S.pos.lon, ac = new AbortController(), to = setTimeout(() => ac.abort(), 10000);
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + lat.toFixed(2) + "&longitude=" + lon.toFixed(2)
      + "&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m&wind_speed_unit=kmh", { signal:ac.signal });
    clearTimeout(to);
    const c = (await r.json()).current;
    if (c && Number.isFinite(c.wind_speed_10m) && Number.isFinite(c.wind_direction_10m))
      vent = { v:c.wind_speed_10m, d:c.wind_direction_10m, r:c.wind_gusts_10m, lat, lon, t:Date.now() };
  }catch(e){ console.warn("Vent indisponible :", e && e.message); }
  ventBusy = false; peindreVent(); try{ refresh(); }catch(e){}
}
/* Réglages > Vitesse du vent ; à défaut, on suit l'unité de distance. */
const mph = () => { const u = localStorage.getItem("su.ventU"); return u ? u === "mph" : unite() === "yd"; };
const ventCompte = () => localStorage.getItem("su.vent") !== "0";
const vit = k => Math.round(mph() ? k / 1.609344 : k);
const uVent = () => mph() ? "mph" : "km/h";
/* Au-delà d'une heure, une valeur de vent ne vaut plus rien. */
const ventOk = () => vent && Date.now() - vent.t < 3600000;
const RAF = { fr:"Raf.", en:"Gusts", es:"Ráf.", de:"Böen" };
const CARD = { fr:"NESO", en:"NESW", es:"NESO", de:"NOSW" };
/* Effet du vent sur la distance à jouer, en mètres. Règle d'usage : +1 % par mph de face,
   −0,5 % par mph dans le dos. Rien en compétition, ni sous 30 m. */
function effetVent(d, axe){
  if (!ventCompte() || !ventOk() || axe == null || !(d >= 30) || g("compet").classList.contains("on")) return 0;
  const face = vent.v * Math.cos((vent.d - axe) * Math.PI / 180);
  const x = d * face * (face > 0 ? .0062 : .0031);
  return Math.abs(x) < 2 ? 0 : x;
}
window.__ventEffet = effetVent;
/* Cap, en degrés depuis le nord, d'un point [lat, lon] vers un autre. */
const capVers = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360;
function peindreVent(){
  const b = g("rose"); if (!b) return;
  const ok = ventOk();
  b.classList.toggle("vide", !ok);
  b.classList.toggle("vieux", !!(ok && Date.now() - vent.t > 2 * VENT_MS));
  b.querySelector(".rv").textContent = ok ? vit(vent.v) : "–";
  b.querySelector(".ru").textContent = uVent();
  if (!ok) return;
  /* La direction météo dit d'où vient le vent ; la flèche montre où il va. */
  b.querySelector(".rf").style.transform = "rotate(" + (vent.d + 180) + "deg)";
  b.querySelector(".rl").textContent = Number.isFinite(vent.r) ? (RAF[LANG] || RAF.fr) + " " + vit(vent.r) : "";
}
/* Autour du logo : une flèche vert clair, à l'extérieur, du côté où va le vent.
   Elle tourne avec la carte. À droite du logo : vitesse et rafales. */
(function creerVent(){
  const logo = document.querySelector("header .mark"); if (!logo) return;
  const b = document.createElement("button");
  b.id = "rose"; b.type = "button"; b.className = "vide"; b.setAttribute("aria-label", tr("Vent"));
  logo.parentNode.insertBefore(b, logo);
  const c = document.createElement("span"); c.className = "vl"; c.appendChild(logo);
  c.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 70 70" aria-hidden="true"><g class="rg"><path class="rf" d="M35 2 L40.8 13.8 L35 11 L29.2 13.8 Z"/></g></svg>');
  b.appendChild(c);
  b.insertAdjacentHTML("beforeend", '<span class="vi"><b><span class="rv">–</span><small class="ru"></small></b><span class="rl"></span></span>');
  b.addEventListener("click", () => majVent(true));
})();
setInterval(() => { majVent(false); peindreVent(); }, 3000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") majVent(false); });

/* Réglages du vent. */
(function reglagesVent(){
  const seg = g("setVentU"), tg = g("setVent");
  const peindre = () => {
    if (seg) seg.querySelectorAll("button").forEach(b => b.classList.toggle("on", (b.dataset.v === "mph") === mph()));
    if (tg) tg.checked = ventCompte();
  };
  const appliquer = () => { peindre(); peindreVent(); try{ refresh(); }catch(e){} };
  if (seg) seg.addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (b){ localStorage.setItem("su.ventU", b.dataset.v); appliquer(); } });
  if (tg) tg.addEventListener("change", () => { localStorage.setItem("su.vent", tg.checked ? "1" : "0"); appliquer(); });
  if (g("btnSet")) g("btnSet").addEventListener("click", peindre);
  peindre();
})();

/* Sous le titre : le nom de la rubrique ouverte (sur le télémètre, le golf). */
(function titreRubrique(){
  const p = g("courseName"), barre = g("tabbar"); if (!p || !barre) return;
  const maj = () => {
    const b = barre.querySelector("button.on:not(#tabMap)"), l = document.body.classList.contains("vx-open") ? tr("Mode vocal")
      : b ? ((b.id && g(b.id + "T")) || b).textContent.trim() : "";
    if (l) p.setAttribute("data-rub", l); else p.removeAttribute("data-rub");
  };
  new MutationObserver(maj).observe(barre, { subtree:true, childList:true, attributes:true, attributeFilter:["class"] });
  new MutationObserver(maj).observe(document.body, { attributes:true, attributeFilter:["class"] });
  maj();
})();

/* =================== MODE VOCAL =================== */
if (LV !== "fr" && !P) return;

const INFOS = [["dist", tr("Distance au centre"), 1], ["bords", tr("Avant et arrière du green"), 0], ["deniv", tr("Dénivelé"), 0],
               ["club", tr("Club conseillé"), 0], ["area", tr("Areas quand le green est hors de portée"), 0], ["vent", tr("Vent"), 0]]; 
const NB = 3, PHRASE = tr("Je prends un fer sept, la balle est dans le bunker, à gauche du green.");
let choix = Object.assign(Object.fromEntries(INFOS.map(i => [i[0], !!i[2]])), lire("voix.infos2", {}));
delete choix.raf;   /* les rafales sont données avec le vent */
let appris = lire("voix.v3", null), sens = lire("voix.sens", 0), journal = [];
const noter = t => { journal.unshift(new Date().toLocaleTimeString(P ? P.tts : "fr-FR", { hour:"2-digit", minute:"2-digit" }) + "  " + t); journal.length = Math.min(journal.length, 40); if (g("vxLog")) g("vxLog").textContent = journal.join("\n"); };

/* ---------- nombres et commandes ---------- */
const NOMBRES = "un deux trois quatre cinq six sept huit neuf dix onze douze treize quatorze quinze seize dix-sept dix-huit dix-neuf vingt".split(" ");
const MOTS = ["trou", "numéro", "distance", "combien", "mètres", "club", "vent", "rafales", "bourrasques", "dénivelé", "pente",
  "avant", "arrière", "centre", "green", "quel", "quelle", "est", "suis-je", "je", "suis", "jouer", "dois", "à", "de", "du", "le", "la", "les", "et", "au", "zone", "zones", "area", "rio", "ariane", "l'", "combien",
  "coup", "coups", "score", "par", "quel", "peu", "peux", "note", "noter", "marque", "fait", "j'ai", "mon", "efface", "annule", "joueur", "total"];
/* Carte de score : coups ajoutés ou retirés, par du trou, joueurs désignés par leur rang ou leur prénom. */
MOTS.push("stop", "oui", "ouais", "enregistre", "non", "quelles", "sont", "commandes", "commande", "vocales", "en", "cours", "utiliser", "vitesse", "résume", "change", "changer", "pour", "moi", "quarante", "zéro", "trente", "quarante", "résumé", "carte", "premier", "deuxième", "second", "troisième", "quatrième",
  "démarre", "démarrer", "commence", "commencer", "lance", "nouvelle", "partie", "avec", "reprendre", "reprends");
function nomsJoueurs(){ try{ return g("scFrame").contentWindow.__voixScore.noms(); }catch(e){ return []; } }
/* Le mot à reconnaître pour un joueur : son prénom. « Moi » et « Invité 2 » n'en sont pas. */
const jeton = nom => { const m = String(nom || "").toLowerCase().trim().split(/\s+/)[0] || ""; return m.length < 2 || /^(moi|invité|me|guest|yo|invitado|ich|gast)$/.test(m) || MOTS.includes(m) ? "" : m; };
const grammaire = prenoms => JSON.stringify((P ? motsDe(P) : MOTS.concat(NOMBRES)).concat(prenoms, ["[unk]"]));
const motsDe = p => [...new Set(Object.keys(p.mots).join(" ").split(" "))];
/* Autres langues : les mots entendus sont ramenés aux mots français que l'analyse connaît
   (suites les plus longues d'abord). Un mot inconnu reste « … » : il peut tenir la place d'un prénom. */
function canon(texte){
  if (!P) return texte;
  const noms = nomsJoueurs().map(jeton).filter(Boolean), w = texte.split(/\s+/).filter(Boolean), out = [];
  for (let i = 0; i < w.length; ){
    let n = 6, f;
    for (; n > 0; n--){ if (i + n > w.length) continue; const k = w.slice(i, i + n).join(" "); if (Object.prototype.hasOwnProperty.call(P.mots, k)){ f = P.mots[k]; break; } }
    if (n){ if (f) out.push(f); i += n; }
    else { out.push(noms.includes(w[i]) ? w[i] : "…"); i++; }
  }
  return out.join(" ");
}
/* Confusions constatées du moteur : « trou de » en fin de phrase = « trou deux », « trou en » = « trou un »
   (mais pas « trou en cours »), « note en coups » = « note un coup ». */
const corrige = t => P ? t : t.replace(/(trou|numéro) (de|du)$/, "$1 deux").replace(/(trou|numéro) (en|à)$/, "$1 un").replace(/(^| )(note|noter) (en|à) coups?( |$)/, "$1$2 un coup$4")
  .replace(/(^| )(note|noter) de (coups?|cours)( |$)/, "$1$2 deux coups$4").replace(/(trou|numéro) en coups$/, "$1 en cours");
/* seul : l'app vient de demander un numéro, un nombre nu suffit. */
function comprendre(texte, seul){
  texte = corrige(texte);
  const w = texte.replace(/dix sept/g, "dix-sept").replace(/dix huit/g, "dix-huit").replace(/dix neuf/g, "dix-neuf").split(/\s+/).filter(Boolean);
  const num = m => NOMBRES.indexOf(m) + 1;
  let trou = 0;
  for (let i = 0; i < w.length && !trou; i++) if (w[i] === "trou" || w[i] === "numéro")
    for (let j = i + 1; j <= i + 2 && j < w.length && !trou; j++) trou = num(w[j]);
  const a = (...m) => m.some(x => w.includes(x));
  /* « area » est inconnu du moteur : il entend « rio », « ariane » ou « les arrière ». */
  const area = a("zone", "zones", "area", "rio", "ariane") || (!a("green") && /combien (est|et) (les |l' ?)?arrière|les arrière|distance (de )?(les|l') du/.test(texte))
    || (!a("avant", "green") && /distance ((de )?(l'|la|les)|de arrière)( \S+)? du/.test(texte)) || /distance (de |l' |la |les )*dénivelé/.test(texte);
  const q = { area, dist:a("distance", "combien", "mètres"), bords:a("avant", "arrière"), deniv:a("dénivelé", "pente"), club:a("club"), vent:a("vent"), raf:a("rafales", "bourrasques") };
  if (area) q.dist = q.bords = false;
  if (area && /distance (de |l' |la |les )*dénivelé/.test(texte)) q.deniv = false;
  if (q.bords) q.dist = false;   /* « la distance avant et arrière » : les deux bords, pas le menu complet */
  const demande = Object.keys(q).filter(k => q[k]);
  if (!trou && (seul || demande.length) && w.length) trou = num(w[w.length - 1]);
  /* « trou 4 » tout seul ne demande rien, sauf quand l'app vient de demander le numéro. */
  if (!demande.length && !(seul && trou)) return null;
  return !trou && w.includes("cours") ? { trou, demande, encours:true } : { trou, demande };
}

const INDICES = { dist:/distan|combien|mètre/, bords:/avant|arrière|derrière/, deniv:/niv|pente/, club:/clu|quel/, vent:/v[ae]n|sen[st]|vin/, raf:/raf|bour/, area:/./, trou:/tr[oe]|tou|gros|num|n°/ };
const aParle = brut => String(brut || "").split(/\s+/).some(m => m.length > 2 && !/^(the|huh|and|nun|einen|que|una)$|\[unk\]/.test(m));
function confirmer(c, texteLibre, seul, brut){
  if (!c) return null;
  const d = c.demande.filter(k => INDICES[k].test(texteLibre)), ok = d.length || (c.trou && (seul || INDICES.trou.test(texteLibre)));
  /* Un numéro entendu n'est jamais abandonné : mieux vaut se taire que répondre pour un autre trou. */
  if (ok){
    /* Numéro perdu par la grammaire mais entendu en dernier par le second avis. */
    const fin = NOMBRES.indexOf((texteLibre || "").trim().split(" ").pop()) + 1;
    return { trou:c.trou || (c.encours ? 0 : fin), demande:c.trou ? c.demande : d, encours:c.encours };
  }
  /* Hors français, le second avis se trompe souvent de mot : il suffit qu'il ait entendu une parole. */
  return P && aParle(brut) ? { trou:c.trou, demande:c.demande, encours:c.encours } : null;
}

/* ---------- carte de score ---------- */
/* « trou deux, Ethan, cinq coups » : le joueur se repère à sa PLACE, après le trou et avant le score.
   Un prénom inconnu du moteur, donc mal entendu, désigne ainsi quand même le joueur 2.
   Rien à cette place : c'est le joueur principal. Renvoie 0 si on ne peut pas trancher. */
function quiParle(w, joueurs, c, score){
  const num = m => NOMBRES.indexOf(m) + 1;
  const it = w.findIndex((m, i) => (m === "trou" || m === "numéro") && num(w[i + 1] || ""));
  const ic = w.findIndex((m, i) => num(m) && /^coups?$/.test(w[i + 1] || "")), ip = ic < 0 ? -1 : w.indexOf("pour", ic);
  if (ip >= 0){
    let f = w.findIndex((m, i) => i > ip && (m === "au" || m === "trou" || m === "numéro"));
    const apres = w.slice(ip + 1, f < 0 ? w.length : f).filter(m => !/^(le|la|de|à)$/.test(m));
    const k = joueurs.findIndex(nom => jeton(nom) && apres.includes(jeton(nom)));
    if (k >= 0) return k + 1;
    if (apres.includes("moi")) return 1;
    if (apres.length) return c.joueur || (joueurs.length === 2 ? 2 : 0);
  }
  /* « note cinq coups [Ethan] au trou deux » : seul ce qui suit « coups » peut nommer un joueur. */
  const iv = w.findIndex((m, i) => i < ic && i >= ic - 2 && /^(note|noter|marque|score)$/.test(m));
  if (iv >= 0){
    const f = w.findIndex((m, i) => i > ic + 1 && /^(au|trou|numéro|en)$/.test(m)), zone = w.slice(ic + 2, f < 0 ? w.length : f);
    if (c.joueur) return c.joueur;
    return f >= 0 && zone.some(m => !MOTS.includes(m) && !num(m)) ? (joueurs.length === 2 ? 2 : 0) : 1;
  }
  const debut = it < 0 ? 0 : it + 2;
  let fin = w.findIndex((m, i) => i >= debut && ((num(m) && /^coups?$/.test(w[i + 1] || "")) || score.test(m)));
  if (fin < 0) fin = w.length;
  const place = w.slice(debut, fin);
  if (place[place.length - 1] === "un" && !num(w[fin] || "")) place.pop();   /* « un bogey » */
  /* « peux », « gai » : restes du bip souvent entendus en tête de phrase. */
  const utiles = place.filter((m, k) => !(m === "un" && /^coups?$/.test(w[debut + k + 1] || "")) && !/^(j'ai|fait|coups?|à|de|le|la|les|et|pour|à|est|au|en|cours|du|numéro|trou|peu|peux|gai|oui|ouais|enregistre|non|stop)$/.test(m));
  const nomme = joueurs.findIndex(nom => jeton(nom) && place.includes(jeton(nom)));
  if (nomme >= 0) return nomme + 1;
  if (c.joueur) return c.joueur;
  if (!utiles.length) return 1;
  return joueurs.length === 2 ? 2 : 0;
}
function comprendreScore(texte, joueurs = nomsJoueurs()){
  texte = corrige(texte);
  const w = texte.replace(/dix sept/g, "dix-sept").replace(/dix huit/g, "dix-huit").replace(/dix neuf/g, "dix-neuf").split(/\s+/).filter(Boolean);
  const num = m => NOMBRES.indexOf(m) + 1, a = (...m) => m.some(x => w.includes(x)), t = " " + w.join(" ") + " ";
  const c = {}; const pris = new Set();
  /* « … coups au » : le numéro du trou manque encore, on n'écrit rien. */
  const coupe = / coups?( .*)? (au|à)( (le|la|l'|…))* $/.test(t);
  w.forEach((m, i) => {
    if ((m === "trou" || m === "numéro") && num(w[i + 1] || "")){ c.trou = num(w[i + 1]); pris.add(i + 1); }
    /* « deuxième joueur cinq coups » : « cinq » est le score, pas le numéro. */
    if (m === "joueur" && num(w[i + 1] || "") && !/^(premier|deuxième|second|troisième|quatrième)$/.test(w[i - 1] || "")){ c.joueur = num(w[i + 1]); pris.add(i + 1); }
  });
  const rang = { premier:1, "deuxième":2, second:2, "troisième":3, "quatrième":4 };
  w.forEach(m => { if (rang[m] && a("joueur")) c.joueur = rang[m]; });
  joueurs.forEach((nom, i) => { const k = jeton(nom); if (k && w.includes(k)) c.joueur = i + 1; });
  if (a("commandes", "commande", "vocales")) return { aide:true };
  /* « Démarre une nouvelle partie [de neuf trous, à deux joueurs] » : avant le résumé, à cause de « carte de score ». */
  if (a("démarre", "démarrer", "commence", "commencer", "lance", "nouvelle") && a("partie", "carte")){
    const avant = (...m) => num(w[w.findIndex(x => m.includes(x)) - 1] || "");
    const nb = avant("trou", "trous"), nj = avant("joueurs", "joueur");
    return { nouvelle:true, nb:nb === 9 || nb === 18 ? nb : 0, joueurs:nj >= 1 && nj <= 4 ? nj : 0 };
  }
  if (a("reprendre", "reprends")) return Object.assign(c, { resume:true });
  if ((a("résumé", "résume") && !a("distance")) || (a("carte") && a("score"))) return Object.assign(c, { resume:true });
  if (!a("distance", "combien", "club") && / (quel|quelle|est)( (est|et|le|les|la))* trou (en )?(cours )?(quel )?(… )*$|^ ((les|le|la|et|est) )+trou $/.test(t)) return Object.assign(c, { quel:true });
  /* « Par cinq » règle le par ; « quel est le par », « combien de coups » le lisent. */
  const ip = w.indexOf("par"), np = ip >= 0 ? num(w[ip + 1] || "") : 0;
  if (np >= 3 && np <= 7 && !a("fait") && !a("coups")){
    /* « change … deux … en par cinq » sans « trou » entendu : ne pas modifier le trou en cours. */
    if (!c.trou && a("change", "changer")){
      const av = w.filter((m, i) => i !== ip + 1 && num(m));
      if (av.length === 1 && w.indexOf(av[0]) < ip) c.trou = num(av[0]);   /* « change quatre en par cinq » */
      else if (av.length) return { manque:"trou" };
    }
    if (!c.trou && !a("change", "changer")) return null;
    return Object.assign(c, { setPar:np });
  }
  if ((ip >= 0 && (a("quel", "combien", "est") || /^ ((les|le|la|et) )+par $/.test(t))) || / combien (de )?coups /.test(t)) return Object.assign(c, { lire:true, leParSeul:ip >= 0 && !a("coups") });
  w.forEach((m, i) => {
    if (!num(m) || pris.has(i)) return;
    const s = w[i + 1] || "";
    if (/^coups?$/.test(s)){ c.coups = num(m); pris.add(i); }
  });
  if (c.coups == null) w.forEach((m, i) => {
    if (!/^(score|note|noter|marque|fait)$/.test(m)) return;
    for (let j = i + 1; j <= i + 2 && j < w.length; j++) if (num(w[j]) && !pris.has(j) && !(w[j] === "un" && j + 1 < w.length)){ c.coups = num(w[j]); pris.add(j); break; }
  });
  const verbe = a("score", "note", "noter", "marque", "fait");
  /* « on va boire un coup » ne doit rien écrire. */
  if (c.coups === 1 && !c.trou && !verbe) delete c.coups;
  /* Un score ne s'écrit que sur « note cinq coups… » ou avec un numéro de trou :
     « il fait froid », « on a mis deux coups » ne sont pas des ordres. */
  const iv = w.findIndex((m, i) => /^(score|note|noter|marque)$/.test(m) && [1, 2].some(k => num(w[i + k] || "") === c.coups));
  if (c.coups != null && iv < 0 && !(c.trou && a("coup", "coups"))) return a("trou") && a("coup", "coups") ? { manque:"trou" } : null;
  const ecrit = c.coups != null;
  /* « note cinq au trois » : « trou » mal entendu, ne pas écrire sur un autre trou. */
  /* Hors français, « trou » se perd souvent : « anota cinco golpes en dos ». Le numéro final est celui du trou. */
  if (P && ecrit && !c.trou && iv >= 0 && / coups? (.* )?au (le )?\S+ $/.test(t) && num(w[w.length - 1])){ c.trou = num(w[w.length - 1]); pris.add(w.length - 1); }
  if (ecrit && !c.trou && w.some((m, i) => m === "au" && num(w[i + 1] || "") && !pris.has(i + 1))) return { manque:"trou" };
  if (ecrit && !c.trou && coupe) return null;
  if (a("efface", "annule") && (c.trou || ((a("trou", "score") || w.some(num)) && !ecrit))) return c.trou ? Object.assign(c, { efface:true }) : { manque:"trou" };
  if (ecrit){
    /* Un numéro de trou dit mais pas compris ne doit pas écrire sur le trou suivant. */
    const sans = w.indexOf("trou");
    /* « … au deux », le mot « trou » perdu : ce numéro ne doit pas écrire sur un autre trou. */
    const ic = w.findIndex((m, i) => num(m) && /^coups?$/.test(w[i + 1] || ""));
    if (!c.trou && ic >= 0 && w.some((m, i) => i > ic && m !== "un" && num(m) && !pris.has(i))) return { manque:"trou" };
    if (!c.trou && sans >= 0 && !(w[sans + 1] === "en" && w[sans + 2] === "cours") && !/^coups?$/.test(w[sans + 2] || "")) return { manque:"trou" };
    if (joueurs.length > 1){
      const q = quiParle(w, joueurs, c, /^(par|score|note|noter|marque)$/);
      if (!q) return { manque:"qui" };
      c.joueur = q;
    }
    return c;
  }
  if (a("total") || (a("score") && (c.joueur || a("quel", "mon") || !num(w[w.length - 1] || "")))) return Object.assign(c, { total:true });
  return null;
}
/* Écrire sur la carte demande que le second avis ait lui aussi entendu quelque chose du même genre. */
const INDICE_SCORE = /combien|cou[rpt]|coût|août|score|note|marqu|fai|efface|fasse|joueur|total|portatif|par\b|pot|pet|peu|tr[oe]|trente|prou|résum|carte|command|vocal|nouvel|d[ée]marr|commen|partie|lance|repr/;
/* Le second avis finit par un numéro que la grammaire a perdu : on ne devine pas le trou. */
function verifier(c, lc){
  if (!c || c.coups == null || c.trou) return c;
  const n = NOMBRES.indexOf((lc || "").trim().split(" ").pop()) + 1;
  return n && n !== c.coups ? { manque:"trou" } : c;
}
/* Une question sur la carte n'écrit rien : il suffit que le second avis ait entendu une parole. */
const lectureSeule = c => !!(c.aide || c.quel || c.lire || c.total || c.resume);
function cadreScore(){
  const f = g("scFrame"); if (!f) return Promise.resolve(null);
  window.__scCharger && window.__scCharger();
  return new Promise(fin => {
    let n = 0, demande = null;
    (function essayer(){
      try{
        const w = f.contentWindow, d = f.contentDocument;
        if (w && d && d.readyState === "complete" && w.location.pathname.includes("score/")){
          if (w.__voixScore && w.__voixScore.pret()) return fin(w.__voixScore);
          if (!w.__voixScore && demande !== d){ demande = d; const s = d.createElement("script"); s.src = base + "score-voix.js?v=22"; d.head.appendChild(s); }
        }
      }catch(e){ console.warn(e); }
      if (++n > 40) return fin(null);
      setTimeout(essayer, 200);
    })();
  });
}
const dire = n => n === 1 ? tr("un coup") : tr("{0} coups", n);
const auPar = n => n === 0 ? tr("dans le par") : tr(n > 0 ? "plus {0}" : "moins {0}", Math.abs(n));
async function scorer(c){
  if (c.aide) return { dit:tr("Touche le i en haut à droite de l'écran noir : toutes les commandes y sont.") };
  if (c.manque === "trou") return { dit:tr("Ce numéro de trou n'existe pas, ou je l'ai mal compris. Rien de noté.") };
  if (c.manque) return { dit:tr("Rien de noté. Dis par exemple : note cinq coups pour Ethan au trou 2.") };
  const api = await cadreScore();
  if (!api) return { dit:tr("La carte de score n'est pas prête. Ouvre-la une fois, puis réessaie.") };
  /* Le « trou en cours » est celui affiché sur le télémètre. */
  const r = api.agir(Object.assign({ courant:S.sel ? numTrou(S.sel.name) : 0 }, c));
  if (r.erreur) return { dit:r.erreur === "attente" ? tr("La carte de score n'est pas prête.")
    : r.erreur === "aucune" ? tr("Aucune partie en cours. Dis « démarre une nouvelle partie ».")
    : r.erreur === "joueur" ? tr(r.nb > 1 ? "Il n'y a que {0} joueurs sur la carte." : "Il n'y a que {0} joueur sur la carte.", r.nb)
    : tr("Le trou {0} n'existe pas : la carte a {1} trous. Rien de noté.", c.trou, r.nb) };
  if (r.fait === "remplacer") return { dit:tr("Une partie est en cours au trou {0}. Est-ce que je l'efface pour en démarrer une nouvelle ? Réponds « oui, démarre » ou « non, annule ».", r.trou),
    attente:Object.assign({}, c, { confirme:true }) };
  if (r.fait === "nouvelle") return { dit:tr(r.nb > 1 ? "Nouvelle partie : {0} trous, {1} joueurs. Trou 1, par {2}." : "Nouvelle partie : {0} trous, {1} joueur. Trou 1, par {2}.", r.trous, r.nb, r.par) };
  if (r.fait === "alerte") return { dit:tr("Le trou {0} n'est pas fini. Est-ce que je renseigne quand même le trou numéro {1} ?", r.manquant, r.trou),
    attente:Object.assign({}, c, { trou:r.trou, confirme:true }) };
  const qui = !r.plusieurs ? "" : r.joueur ? r.nom + ", " : tr("Pour toi.") + " ";
  const nomme = r.joueur ? r.nom + " : " : "";
  const sur = b => tr(b.joues > 1 ? "{0} en {1} trous, {2}" : "{0} en {1} trou, {2}", dire(b.total), b.joues, auPar(b.ecart));
  if (r.fait === "resume"){
    const ligne = (b, i) => (r.plusieurs ? (i ? b.nom : tr("Toi")) + " : " : "") + (b.joues ? sur(b) : tr("aucun score")) + ".";
    const coups = x => x === "–" ? tr("aucun score") : dire(x);
    const trous = r.trous.map(t => tr("Trou {0}, par {1} : {2}.", t[0], t[1], r.plusieurs
      ? t.slice(2).map((x, i) => (i ? r.bilans[i].nom : tr("Toi")) + " " + coups(x)).join(", ") : coups(t[2])));
    return { dit:[tr(r.plusieurs ? "Vous êtes au trou {0}." : "Tu es au trou {0}.", r.trou)].concat(trous, r.bilans.map(ligne)).join(" ") };
  }
  if (r.fait === "par") return { dit:tr("Trou {0} changé en par {1}.", r.trou, r.par) };
  if (r.fait === "quel" || (r.fait === "lire" && c.leParSeul)) return { dit:tr("Trou numéro {0}, par {1}.", r.trou, r.par) };
  if (r.fait === "total"){
    if (!r.joues) return { dit:nomme + tr("Aucun score saisi pour l'instant.") };
    return { dit:nomme + tr("Trou {0}, {1}, {2}.", r.trou, dire(r.coups), auPar(r.coups - r.par)) + " " + tr("Au total, {0}.", sur(r)) };
  }
  if (r.fait === "lire") return { dit:qui + tr("Trou {0}, par {1}, {2}.", r.trou, r.par, r.coups ? dire(r.coups) : tr("aucun coup")) };
  if (r.fait === "efface") return { dit:tr(r.plusieurs ? "Trou {0} effacé pour tous les joueurs." : "Trou {0} effacé.", r.trou) };
  const p = [qui + tr("Noté. Trou {0}", r.trou)];
  if (r.coups != null) p.push(dire(r.coups));
  if (r.coups != null && r.ancien != null && r.ancien !== r.coups) p.push(tr("à la place de {0}", r.ancien));
  if (r.coups != null) p.push(tr("total {0}", auPar(r.ecart)));
  if (r.suivant){
    p.push(tr("On passe au trou {0}, par {1}", r.suivant, r.parSuivant));
    viserTrou(r.suivant);
  }
  return { dit:p.join(". ") + "." };
}
/* Le green le plus proche portant ce numéro, s'il est tracé. */
function viserTrou(n){
  if (!S.pos) return;
  const l = S.greens.filter(x => numTrou(x.name) === n).map(x => ({ x, m:measure(x, S.pos) })).filter(o => o.m && o.m.centre.d < 3000).sort((a, b) => a.m.centre.d - b.m.centre.d);
  if (l.length){ S.sel = l[0].x; S.zTgt = null; refresh(); }
}

/* ---------- réponse ---------- */
const numTrou = n => { const m = /(?:trou|hole|hoyo|loch|green|n°)\s*(\d{1,2})\b/i.exec(n || "") || /^\s*(\d{1,2})\s*$/.exec(n || ""); return m ? +m[1] : 0; };
const uDit = () => unite() === "yd" ? tr("yards") : tr("mètres");
function phraseVent(axe, rafales, vitesse){
  if (!ventOk()) return tr("vent indisponible");
  const p = [];
  if (vitesse){
    let s = mph() ? tr("vent {0} miles par heure", vit(vent.v)) : tr("vent {0} kilomètres heure", vit(vent.v));
    if (vit(vent.v) < 3) s = tr("vent presque nul");
    else if (axe != null){
      const r = ((vent.d - axe) % 360 + 540) % 360 - 180, a = Math.abs(r);
      s += ", " + (a < 30 ? tr("de face") : a > 150 ? tr("dans le dos") : (a < 60 ? tr("trois quarts face") : a > 120 ? tr("trois quarts dos") : tr("de travers")) + ", " + (r > 0 ? tr("venant de droite") : tr("venant de gauche")));
    }
    p.push(s);
  }
  if (rafales && Number.isFinite(vent.r)) p.push(tr("rafales {0}", vit(vent.r)));
  return p.join(", ");
}
async function denivele(m){
  const c = m.ll(m.centre);
  const z = await Promise.race([elevations([[S.pos.lat, S.pos.lon], c]).catch(() => null), pause(2500)]);
  return z && z[0] != null && z[1] != null ? z[1] - z[0] : null;
}
async function conseilArea(cible, compet){
  const zones = zActive(cible);
  if (!zones.length) return tr("Pas d'area devant toi");
  const moi = [S.pos.lat, S.pos.lon];
  const l = zones.map(z => ({ z, d:zDist(moi, z) })).map(o => Object.assign(o, { c:pickClub(o.d + effetVent(o.d, capVers(moi, o.z))) })).filter(o => o.c);
  /* Plusieurs areas : toutes les distances sont annoncées, de la plus proche à la plus lointaine. */
  const ds = zones.map(z => uR(zDist(moi, z))).sort((a, b) => a - b);
  const toutes = ds.length > 1 ? tr("{0} areas devant toi, à {1} et {2} {3}.", ds.length, ds.slice(0, -1).join(", "), ds[ds.length - 1], uDit()) + " " : "";
  if (!l.length) return toutes;
  const ok = l.filter(o => !o.c.short).sort((a, b) => b.d - a.d);
  const o = ok[0] || l.sort((a, b) => a.d - b.d)[0];
  let dz = null;
  if (!compet){ const h = await Promise.race([elevations([moi, [o.z[0], o.z[1]]]).catch(() => null), pause(2500)]); if (h && h[0] != null && h[1] != null) dz = h[1] - h[0]; }
  const h = o.d + (dz || 0), c = pickClub(h + effetVent(h, capVers(moi, o.z))), gc = cible.coords.reduce((s, q) => [s[0] + q[0] / cible.coords.length, s[1] + q[1] / cible.coords.length], [0, 0]);
  const reste = uR(zDist([o.z[0], o.z[1]], gc)) + " " + uDit();
  if (c.short) return toutes + tr(toutes ? "L'area à {0} {1} est hors de portée : {2}" : "L'area à {0} {1} est hors de portée aussi : {2}", uR(o.d), uDit(), nomClub(c.club.n));
  return toutes + tr(toutes ? "Vise celle à {0} {1}, joue {2}. Il te restera {3}" : "Tu as une area à {0} {1}, joue {2}. Il te restera {3}", uR(o.d), uDit(), clubForce(c, h + effetVent(h, capVers(moi, o.z))), reste);
}
/* Club et force : distance visée rapportée à la portée du club, comme à l'écran (100 % = coup plein). */
const clubForce = (c, d) => tr("{0} à {1} % de force", nomClub(c.club.n), Math.max(1, Math.round(d / c.club.d * 100)));
async function repondre(cmd){
  const d = cmd.demande, ventSeul = d.length && d.every(k => k === "vent" || k === "raf");
  if (!S.pos) return { dit:tr("Je n'ai pas encore de position GPS.") };
  /* « Le vent » : force, direction et rafales. */
  if (ventSeul){
    await Promise.race([majVent(false), pause(2500)]);
    /* Direction par rapport au trou demandé, sinon au green affiché. */
    const v = cmd.trou ? S.greens.filter(x => numTrou(x.name) === cmd.trou).map(x => ({ x, m:measure(x, S.pos) })).filter(o => o.m && o.m.centre.d < 3000).sort((a, b) => a.m.centre.d - b.m.centre.d)[0] : null;
    const green = v ? v.x : S.sel, m = green && measure(green, S.pos), n = m ? numTrou(green.name) : 0;
    let t = [...new Set(phraseVent(m ? m.axis : null, true, true).split(", "))];
    if (!m && ventOk() && vit(vent.v) >= 3) t.splice(1, 0, [tr("venant du nord"), tr("venant du nord-est"), tr("venant de l'est"), tr("venant du sud-est"),
      tr("venant du sud"), tr("venant du sud-ouest"), tr("venant de l'ouest"), tr("venant du nord-ouest")][Math.round(vent.d / 45) % 8]);
    t = t.join(", ");
    if (n) t = tr("trou {0}", n) + ". " + t.charAt(0).toUpperCase() + t.slice(1);
    return { dit:t.charAt(0).toUpperCase() + t.slice(1) + "." };
  }
  /* « du trou en cours » : celui de la partie ; sans partie, le green affiché. */
  if (!cmd.trou && cmd.encours){
    const api = await cadreScore(), r = api && api.agir({ quel:true, courant:S.sel ? numTrou(S.sel.name) : 0 });
    if (r && !r.erreur) cmd.trou = r.trou;
  }
  let cible = null;
  if (cmd.trou){
    const l = S.greens.filter(x => numTrou(x.name) === cmd.trou).map(x => ({ x, m:measure(x, S.pos) })).filter(o => o.m && o.m.centre.d < 3000).sort((a, b) => a.m.centre.d - b.m.centre.d);
    if (!l.length) return { dit:tr("Le trou {0} n'est pas enregistré sur ce parcours.", cmd.trou) };
    cible = l[0].x; S.sel = cible; S.zTgt = null; refresh();
  } else cible = S.sel;
  if (!cible){
    return { dit:tr("Sur quel trou veux-tu la donnée ?"), suite:d };
  }
  /* « Distance » ou « trou 4 » : les infos cochées dans le menu.
     Une question précise (« quel club ») : seulement ce qui est demandé. */
  const menu = !d.length || d.includes("dist"), veut = k => menu ? choix[k] || (k !== "dist" && d.includes(k)) : d.includes(k);
  const m = measure(cible, S.pos), compet = g("compet").classList.contains("on");
  if (!m) return { dit:tr("Ce green est mal tracé.") };
  const milieu = (m.front.d + m.back.d) / 2, but = S.target === "front" ? m.front.d : S.target === "back" ? m.back.d : milieu;
  const n = numTrou(cible.name), p = [n ? tr("trou {0}", n) : cible.name];
  const dist = veut("dist");   /* « Distance au centre » décochée : elle n'est pas dite */
  let dz = null;
  if (!compet && (dist || veut("deniv") || veut("club"))) dz = await denivele(m);
  if (dist || veut("club") || veut("vent")) await Promise.race([majVent(false), pause(2500)]);
  /* Distance calculée (dénivelé et vent compris) : la même que sur l'écran, dite en premier. */
  const brut = but + (dz || 0), dv = effetVent(brut, m.axis), calc = brut + dv;
  if (dist && !compet) p.push(tr("joue {0} {1}", uR(calc), uDit()));
  const detail = [];
  if (dist) detail.push(tr(compet ? "{0} {1}" : "tu as {0} {1}", uR(but), uDit()) + " " + (S.target === "front" ? tr("à l'avant") : S.target === "back" ? tr("à l'arrière") : tr("au centre")));
  if (veut("deniv")) detail.push(compet ? tr("dénivelé coupé en mode compétition") : dz == null ? tr("dénivelé indisponible")
    : Math.abs(dz) < 1 ? tr("terrain plat") : tr(dz > 0 ? "{0} {1} en montée" : "{0} {1} en descente", uR(Math.abs(dz)), uDit()));
  if (veut("vent") || veut("raf")){
    let t = phraseVent(m.axis, false, veut("vent"));
    if (veut("vent") && Math.abs(dv) >= 1) t += ", " + tr(dv > 0 ? "soit {0} {1} de plus" : "soit {0} {1} de moins", uR(Math.abs(dv)), uDit());
    detail.push([...new Set([t, phraseVent(m.axis, true, false)].filter(Boolean))].join(", "));
  }
  if (detail.length) p.push(detail.join(", "));
  if (veut("bords")) p.push(tr("avant {0}, arrière {1}", uR(m.front.d), uR(m.back.d)));
  const coup = pickClub(calc), loinDuGreen = !!coup && coup.short;
  /* « Quel club utiliser » seul : la réponse rappelle le trou. */
  if (d.length === 1 && d[0] === "club" && n && coup && !loinDuGreen){
    const nom = nomClub(coup.club.n), art = P ? "" : /^[aeiouéèh]/i.test(nom) ? "l'" : "le ";
    let dit = tr("Utilise {0} pour le trou {1}, à {2} % de force", art + nom, n, Math.max(1, Math.round(calc / coup.club.d * 100))) + ".";
    if (S.acc > 20) dit += " " + tr("attention, GPS imprécis") + ".";
    return { dit };
  }
  /* Green hors de portée : on propose la zone (area) la plus avancée qu'on peut atteindre. */
  /* Option « Areas » décochée : on n'en parle que si la question les nomme. */
  const area = (loinDuGreen && choix.area && (menu || veut("club"))) || d.includes("area") ? await conseilArea(cible, compet) : null;
  if (veut("club") || (area && loinDuGreen)){
    if (!coup) p.push(tr("sac vide"));
    else if (!loinDuGreen){ if (veut("club")) p.push(dist ? clubForce(coup, calc) : tr("{0} pour {1} {2}", clubForce(coup, calc), uR(calc), uDit())); }
    else if (area && (zActive(cible).length || d.includes("area"))) p.push(tr("green hors de portée. {0}", area));
    else p.push(tr("hors de portée, {0} au maximum", nomClub(coup.club.n)));
  }else if (area && d.includes("area")) p.push(area);
  if (p.length === 1) p.push(tr("aucune information n'est cochée dans l'onglet Voix"));
  if (S.acc > 20) p.push(tr("attention, GPS imprécis"));
  const dit = p.filter(Boolean).join(". ") + ".";
  return { dit:dit.charAt(0).toUpperCase() + dit.slice(1) };
}

/* ---------- parole et signaux ---------- */
let voixFr = null;
const choisirVoix = () => { try{ const v = speechSynthesis.getVoices().filter(x => x.lang.toLowerCase().startsWith(LV)); voixFr = v.find(x => x.localService && x.lang.replace("_", "-") === (P ? P.tts : "fr-FR")) || v.find(x => x.localService) || v[0] || null; }catch(e){} };
if ("speechSynthesis" in window){ choisirVoix(); speechSynthesis.addEventListener && speechSynthesis.addEventListener("voiceschanged", choisirVoix); }
function parler(t){
  return new Promise(fin => {
    if (!("speechSynthesis" in window)) return fin();
    const u = new SpeechSynthesisUtterance(t); u.lang = P ? P.tts : "fr-FR"; if (voixFr) u.voice = voixFr;
    /* Certains téléphones n'envoient jamais « end ». */
    const to = setTimeout(fini, 2500 + t.length * 130); let vu = false;
    function fini(){ if (vu) return; vu = true; clearTimeout(to); fin(); }
    u.onend = fini; u.onerror = fini;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  });
}
function bip(f, ms){
  if (!ctx) return; const o = ctx.createOscillator(), v = ctx.createGain(), t = ctx.currentTime;
  o.frequency.value = f; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(.8, t + .015); v.gain.linearRampToValueAtTime(0, t + ms / 1000);
  o.connect(v).connect(ctx.destination); o.start(t); o.stop(t + ms / 1000 + .02);
}

/* ---------- micro ---------- */
let ctx = null, flux = null, noeud = null, surSon = null;
const WORKLET = 'class C extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(1600);this.n=0}process(i){const x=i[0][0];if(x)for(let k=0;k<x.length;k++){this.b[this.n++]=x[k];if(this.n===1600){this.port.postMessage(this.b.slice());this.n=0}}return true}}registerProcessor("capte",C)';
async function ouvrirMicro(){
  if (flux && ctx && ctx.state !== "closed" && flux.getTracks().every(t => t.readyState === "live")){ await ctx.resume(); return; }
  fermerMicro();
  /* echoCancellation coupé : sur Android il bascule le téléphone en mode appel.
     noiseSuppression coupé : il rogne le début des mots courts. */
  const f = await navigator.mediaDevices.getUserMedia({ audio:{ channelCount:1, echoCancellation:false, noiseSuppression:false, autoGainControl:true } });
  flux = f; ctx = new AudioContext({ sampleRate:16000 });
  const u = URL.createObjectURL(new Blob([WORKLET], { type:"text/javascript" }));
  await ctx.audioWorklet.addModule(u); URL.revokeObjectURL(u);
  noeud = new AudioWorkletNode(ctx, "capte", { numberOfInputs:1, numberOfOutputs:0 });
  noeud.port.onmessage = e => { if (surSon) surSon(e.data); };
  ctx.createMediaStreamSource(f).connect(noeud);
  await ctx.resume();
}
function fermerMicro(){
  surSon = null;
  if (flux) flux.getTracks().forEach(t => t.stop());
  if (ctx) ctx.close().catch(() => {});
  flux = ctx = noeud = null;
}
const errMicro = e => e && (e.name === "NotAllowedError" || e.name === "SecurityError") ? tr("Micro refusé : autorise-le dans les réglages du navigateur.") : tr("Micro indisponible.");

/* ---------- moteur de reconnaissance ---------- */
let modele = null, chargement = null, reco = null, libre = null, recoNoms = null;
function preparerReco(){
  const prenoms = [...new Set(nomsJoueurs().map(jeton).filter(Boolean))], cle = prenoms.join(" ");
  if (reco && cle === recoNoms) return;
  if (reco && reco.remove) reco.remove();
  recoNoms = cle; reco = new modele.KaldiRecognizer(16000, grammaire(prenoms));
  reco.on("result", m => { if (surTexte) surTexte((m.result && m.result.text) || "", true); });
  reco.on("partialresult", m => { if (surTexte) surTexte((m.result && m.result.partial) || "", false); });
}
function script(u){ return new Promise((ok, ko) => { const s = document.createElement("script"); s.src = u; s.onload = ok; s.onerror = () => ko(new Error("script")); document.head.appendChild(s); }); }
/* Première fois : pourcentage et débit du téléchargement, puis installation sur le téléphone. */
let debutDl = 0;
function progression(m){
  const go = g("vxGo"); if (!go || !go.classList.contains("vx-charge")) return;
  if (m.fini){ go.textContent = tr("Installation du moteur vocal…"); debutDl = 0; return; }
  if (!debutDl){ debutDl = Date.now(); return; }
  const total = m.total > 0 ? m.total : (P ? P.mo : 42) * 1e6, s = (Date.now() - debutDl) / 1000;
  if (s < .4) return;
  go.textContent = tr("Téléchargement : {0} % · {1} Mo/s", Math.min(99, Math.round(m.recu / total * 100)), (m.recu / 1e6 / s).toFixed(1).replace(".", LV === "en" ? "." : ","));
}
function chargerMoteur(){
  if (chargement) return chargement;
  chargement = (async () => {
    if (!window.Vosk) await script(base + "vosk.js?v=2");
    modele = new window.Vosk.Model(base + (P ? P.modele : "modele-fr-022.tar.gz"), -1);
    modele.on("progression", progression);
    await new Promise((ok, ko) => { modele.on("load", m => m.result ? ok() : ko(new Error("modele"))); modele.on("error", e => ko(new Error(e.error || "modele"))); });
    reco = null; preparerReco();
    /* Second avis, vocabulaire libre : la grammaire réduite force n'importe quelle
       phrase à ressembler à une commande ; celui-ci sert à écarter les conversations. */
    libre = new modele.KaldiRecognizer(16000);
    const noterLibre = (t, fin) => { if (!ecoute || !t) return; ecoute.libre = ecoute.fixe + " " + t; if (fin) ecoute.fixe = ecoute.libre; };
    libre.on("result", m => noterLibre((m.result && m.result.text) || "", true));
    libre.on("partialresult", m => noterLibre((m.result && m.result.partial) || "", false));
  })();
  chargement.catch(() => { chargement = null; });
  return chargement;
}
let surTexte = null;

/* ---------- mode vocal ---------- */
const nettoie = t => { const n = t.replace(/\[unk\]/g, "…").replace(/\s+/g, " ").trim(); return /^[… ]*$/.test(n) ? "" : n; };
let actif = false, etat = "", eveil = null, tampon = [], ecoute = null;
/* Réveil : deux notes montantes, puis on écoute la demande. */
function bipReveil(){ bip(660, 90); setTimeout(() => bip(990, 130), 100); try{ navigator.vibrate && navigator.vibrate(60); }catch(e){} }
const comprise = (brut, seul) => { const t = canon(brut); return (!seul && comprendreScore(t)) || comprendre(t, seul); };
/* En attente d'une confirmation, seuls « oui » et « non » comptent. */
const veutStop = t => /(^| )stop( |$)/.test(canon(t));
/* Lecture en cours : « SwingUp » la coupe, « stop » ensuite la fait taire. « tour » dit à la
   réponse interrompue de ne plus rien faire. */
let tour = 0;
const entendu = (t, e) => e.attente ? /(^| )(oui|ouais|enregistre|non|annule)( |$)/.test(canon(t)) : veutStop(t) || comprise(t, e.seul);
/* Demande « oui » ou « non » avant d'écrire la donnée gardée dans « c ». */
async function ecouterReponse(c, relance){
  bipReveil(); await pause(280); if (!actif) return;
  commencerEcoute(false, null); ecoute.attente = c; ecoute.relance = relance;
}
async function confirmation(t, e){
  /* « ja » et « sí » n'ont que deux lettres : « aParle » ne les compterait pas. */
  const w = canon(t || "").split(" "), sur = String(e.libre || "").split(/\s+/).some(m => m.length > 1 && !/\[unk\]|^(huh|the)$/.test(m));
  /* Mot isolé manqué par la grammaire : on prend le second avis s'il n'a entendu que ce mot. */
  const seulement = canon(e.libre || "").trim();
  const non = w.includes("non") || w.includes("annule") || (!t && seulement === "non"), oui = !non && ((sur && w.some(m => /^(oui|ouais|enregistre)$/.test(m))) || (!t && /^(oui|ouais)$/.test(seulement)));
  let dit;
  if (oui){ try{ dit = (await scorer(e.attente)).dit; }catch(err){ console.error(err); dit = tr("Désolé, une erreur est survenue."); } }
  else if (non) dit = e.attente.nouvelle ? tr("La partie en cours est conservée.") : tr("Rien de noté.");
  else if (e.attente.nouvelle) dit = e.relance ? tr("La partie en cours est conservée.") : tr("Je n'ai pas compris. Dis « oui, démarre » ou « non, annule ».");
  else dit = e.relance ? tr("Rien de noté.") : tr("Je n'ai pas compris. Dis « oui, enregistre » ou « non, annule ».");
  if (!actif) return;
  noter("« " + (t || tr("rien")) + " » : " + dit); montrer(dit);
  if (!await annoncer(dit)) return;
  if (actif){ repos(); vif(1500); } await pause(250);
  if (!actif) return;
  if (!oui && !non && !e.relance) return ecouterReponse(e.attente, true);
  reprendre();
}
function commencerEcoute(seul, suite){
  preparerReco();
  etat = "commande";
  ecoute = { t:Date.now(), seul:!!seul, suite:suite || null, texte:"", acquis:"", change:Date.now(), libre:"", fixe:"" };
  surTexte = (t, final) => {
    if (etat !== "commande") return;
    const bout = nettoie(t); t = (ecoute.acquis + " " + bout).trim();
    if (final && bout) ecoute.acquis = t;
    if (t !== ecoute.texte && t){ ecoute.texte = t; ecoute.change = Date.now(); }
    if (final && t && entendu(t, ecoute)) finir(t);
  };
}
const envoyer = b => { reco.acceptWaveformFloat(b, 16000); libre.acceptWaveformFloat(b, 16000); };
function battement(){
  if (etat !== "commande") return;
  const n = Date.now(), e = ecoute;
  if (e.texte && n - e.change > 1200 && entendu(e.texte, e)) return finir(e.texte);
  if (n - e.t > (e.texte ? 9000 : 7000)) finir(e.texte);
}
async function finir(t){
  if (etat !== "commande") return;
  etat = "reponse"; surTexte = null;
  const e = ecoute; reco.retrieveFinalResult(); libre.retrieveFinalResult();
  await pause(120);   /* laisse arriver la fin du second avis */
  if (!actif) return;
  if (e.attente) return confirmation(t, e);
  if (veutStop(t)){ repos(); return reprendre(); }
  const tc = canon(t || ""), lc = canon(e.libre);
  const sc = tc && !e.seul ? verifier(comprendreScore(tc), lc) : null, ecrit = !!sc && (INDICE_SCORE.test(lc) || ((!!P || lectureSeule(sc)) && aParle(e.libre)));
  const c = ecrit ? sc : tc && !sc && confirmer(comprendre(tc, e.seul), lc, e.seul, e.libre);
  if (e.choix && !(c && (c.nouvelle || c.resume))){ bip(330, 180); return reprendre(); }
  /* Rien compris : une note grave le signale. */
  if (!c || (e.seul && !c.trou)){
    noter("« " + (t || tr("rien")) + " » / « " + e.libre.trim() + " » : " + tr("pas de commande (écart {0})", eveil.dernier.toFixed(2)));
    if (e.seul && e.suite && !e.relance){
      etat = "reponse"; await parler(tr("Je n'ai pas compris. Dis le numéro du trou.")); await pause(250);
      if (!actif) return;
      bipReveil(); await pause(280); if (!actif) return; commencerEcoute(true, e.suite); ecoute.relance = true; return;
    }
    bip(330, 180); return reprendre();
  }
  if (e.suite) c.demande = [...new Set(c.demande.concat(e.suite))];
  let r;
  try{ r = await (ecrit ? scorer(c) : repondre(c)); }catch(err){ console.error(err); r = { dit:tr("Désolé, une erreur est survenue.") }; }
  if (!actif) return;
  const p = eveil.retenir();
  if (p){ appris.jeux.forEach((j, i) => { if (eveil.J[i].plus.length) j.plus = eveil.J[i].plus.map(SwingEveil.ranger); }); ecrire("voix.v3", appris); }
  noter("« " + t + " » : " + r.dit);
  montrer(r.dit);
  if (!await annoncer(r.dit)) return;
  if (actif){ repos(); vif(1500); } await pause(250);
  if (!actif) return;
  if (r.attente) return ecouterReponse(r.attente, false);
  if (r.suite){ bipReveil(); await pause(280); if (!actif) return; commencerEcoute(true, r.suite); } else reprendre();
}
function reprendre(){ etat = "veille"; ecoute = null; tampon = []; eveil.vider(); eveil.meilleur = 1e9; }
function son(b){
  if (etat === "veille"){
    tampon.push(b); if (tampon.length > 5) tampon.shift();
    if (eveil.ecouter(b)){ bipReveil(); commencerEcoute(false); }
  } else if (etat === "parle"){
    if (eveil.ecouter(b)){ tour++; speechSynthesis.cancel(); repos(); bipReveil(); commencerEcoute(false); }
  } else if (etat === "commande") envoyer(b);
}

/* ---------- écran noir ---------- */
const noir = document.createElement("div");
noir.id = "voixNoir"; noir.hidden = true; noir.innerHTML = "<div><b></b><span></span></div>"
  /* Repère du geste : une empreinte là où poser le doigt, des pointillés et des flèches vers le haut. */
  + '<svg class="vx-geste" viewBox="0 0 120 420" aria-hidden="true">'
  + '<path class="trait" d="M60 292 V40"/><path class="fl f3" d="M38 62 L60 38 L82 62"/><path class="fl f2" d="M42 128 L60 109 L78 128"/><path class="fl f1" d="M42 198 L60 179 L78 198"/>'
  + '<circle class="rond" cx="60" cy="355" r="50"/>'
  + '<g class="empreinte" transform="translate(26 321) scale(2.83)"><path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 4"/><path d="M14 13.12c0 2.38 0 6.38-1 8.88"/><path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/><path d="M2 12a10 10 0 0 1 18-6"/><path d="M2 16h.01"/><path d="M21.8 16c.2-2 .131-5.354 0-6"/><path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/><path d="M8.65 22c.21-.66.45-1.32.57-2"/><path d="M9 6.8a6 6 0 0 1 9 5.2v2"/></g></svg>';
document.body.appendChild(noir);
const bloc = noir.firstChild, l1 = bloc.firstChild, l2 = bloc.lastChild;
let vifT = 0, texteT = 0;
const info = document.createElement("button"), panneau = document.createElement("section");
info.type = "button"; info.className = "vx-info"; info.textContent = "i"; info.setAttribute("aria-label", tr("Les mots à dire"));
panneau.className = "vx-panneau"; panneau.hidden = true;
noir.append(info, panneau);
let panneauT = 0;
const fermerPanneau = () => { clearTimeout(panneauT); panneau.hidden = true; };
function ouvrirPanneau(html, ms){ panneau.innerHTML = html + "<small>" + tr("Touche pour fermer") + "</small>"; panneau.hidden = false; clearTimeout(panneauT); panneauT = setTimeout(fermerPanneau, ms); }
/* Ces touches ne comptent pas comme le geste de sortie. */
[info, panneau].forEach(el => ["pointerdown", "pointerup", "pointercancel"].forEach(n => el.addEventListener(n, e => e.stopPropagation())));
info.addEventListener("click", () => ouvrirPanneau(AIDE, 40000));
panneau.addEventListener("click", fermerPanneau);
/* L'écran noir n'affiche que les mots à dire, jamais les scores. */
const AIDE = (P && P.aide) || "<h2>Dis « SwingUp », attends le bip</h2>"
  + "<p><b>« Quelles sont les commandes vocales ? »</b></p>"
  + "<p>Pour couper la réponse : « SwingUp », puis « stop ».</p>"
  + "<h3>Distances</h3><p><b>« Quelle est la distance du trou 4 ? »</b><br><b>« Quelle est la distance avant et arrière du trou 4 ? »</b><br><b>« Quel est le dénivelé du trou 4 ? »</b></p>"
  + "<h3>Club et area</h3><p><b>« Quel club utiliser au trou 4 ? »</b><br><b>« Quelle est la distance de l’area du trou 4 ? »</b></p>"
  + "<p>Pour les distances et le club, « trou en cours » peut remplacer « trou 4 ».</p>"
  + "<h3>Vent</h3><p><b>« Quelle est la vitesse du vent ? »</b></p>"
  + "<h3>Carte de score</h3>"
  + "<p><b>« Reprendre la partie »</b><br><b>« Démarre une nouvelle partie »</b><br>Au besoin : « de neuf trous », « à deux joueurs »</p>"
  + "<p><b>« Note cinq coups pour Ethan au trou 2 »</b><br>Sans prénom : toi<br>Sans trou : le prochain trou vide</p>"
  + "<p><b>« Quel est mon score ? »</b><br><b>« Résume la carte de score »</b><br><b>« Quel est le trou ? »</b><br><b>« Quel est le par ? »</b><br><b>« Change le trou 4 en par 5 »</b><br><b>« Efface le trou 4 »</b></p>";
const vif = ms => { noir.classList.add("vif"); clearTimeout(vifT); vifT = setTimeout(() => noir.classList.remove("vif"), ms); };
/* Le texte change de place pour ne pas marquer l'écran. */
const bouger = () => { bloc.style.top = (7 + Math.random() * 20) + "%"; };
function repos(){ l1.textContent = tr("Mode vocal"); l2.textContent = tr("Pose le doigt sur l’empreinte et glisse vers le haut"); }
function montrer(t){ l1.textContent = t; l2.textContent = ""; clearTimeout(texteT); vif(Math.min(60000, 2500 + t.length * 130)); }
let doigt = null;
noir.addEventListener("pointerdown", e => { e.preventDefault(); if (doigt && Date.now() - doigt.t < 1500){ doigt.multi = true; return; } doigt = { id:e.pointerId, x:e.clientX, y:e.clientY, t:Date.now() }; try{ noir.setPointerCapture(e.pointerId); }catch(_){} vif(1800); });
noir.addEventListener("pointerup", e => {
  const d = doigt; if (!d || d.id !== e.pointerId) return; doigt = null;
  const dy = d.y - e.clientY, dx = Math.abs(e.clientX - d.x);
  /* Long, assez droit et rapide : un frottement dans la poche ne suffit pas. */
  if (!d.multi && dy > innerHeight * .35 && dx < dy * .5 && Date.now() - d.t < 1200) quitter();
});
noir.addEventListener("pointercancel", () => { doigt = null; });
["click", "contextmenu", "touchmove"].forEach(n => noir.addEventListener(n, e => e.preventDefault(), { passive:false }));
document.addEventListener("keydown", e => { if (actif && e.key === "Escape") quitter(); });
/* Le geste retour ne doit ni quitter le mode vocal, ni fermer l'app. */
window.addEventListener("popstate", e => { if (!actif) return; e.stopImmediatePropagation(); try{ history.pushState({ voix:1 }, ""); }catch(_){} }, true);

let horloge = 0, deplace = 0, pleinAvant = false;
function finCharge(){ const go = g("vxGo"); go.classList.remove("vx-charge"); go.textContent = tr("Activer le mode vocal"); }
let depuis = 0, minuteurAvis = 0;
/* L'avis est anonyme : ni nom, ni adresse, ni identifiant. Gardé sur le téléphone tant qu'il n'est pas parti. */
async function envoyerAvis(){
  const a = lire("voix.avisAttente", null);
  if (!a || !window.firebase || !firebase.apps.length) return;
  try{ await firebase.firestore().collection("avisVocal").add(a); ecrire("voix.avisAttente", null); }
  catch(e){ console.warn("avis vocal :", e && e.code); }
}
setTimeout(envoyerAvis, 8000);
function demanderAvis(){
  const minutes = lire("voix.avisDu", 0);
  if (!minutes || actif || lire("voix.avisFait", false) || document.getElementById("vxAvis")) return;
  const f = document.createElement("div"); f.id = "vxAvis";
  f.innerHTML = '<div class="vx-boite" role="dialog" aria-modal="true"><h3>' + tr("Ton avis sur le mode vocal") + '</h3>'
    + '<div class="vx-etoiles">' + [1, 2, 3, 4, 5].map(n => '<button type="button" data-n="' + n + '" aria-label="' + n + '">★</button>').join("") + '</div>'
    + '<textarea maxlength="1000" rows="4" placeholder="' + tr("Ton commentaire (facultatif)") + '"></textarea>'
    + '<button type="button" class="btn btn-primary" data-ok disabled>' + tr("Envoyer") + '</button>'
    + '<button type="button" class="vx-tard" data-non>' + tr("Plus tard") + '</button></div>';
  document.body.appendChild(f);
  let note = 5; const ok = f.querySelector("[data-ok]");   /* 5 étoiles proposées, le joueur peut en retirer */
  ok.disabled = false; f.querySelectorAll("[data-n]").forEach(b => b.classList.add("on"));
  f.addEventListener("click", e => {
    const n = e.target.closest("[data-n]");
    if (n){ note = +n.dataset.n; f.querySelectorAll("[data-n]").forEach(b => b.classList.toggle("on", +b.dataset.n <= note)); ok.disabled = false; return; }
    if (e.target.closest("[data-non]")){ ecrire("voix.avisDu", 0); f.remove(); return; }   /* reposée après une prochaine longue séance */
    if (e.target.closest("[data-ok]") && note){
      ecrire("voix.avisAttente", { note, commentaire:f.querySelector("textarea").value.trim().slice(0, 1000), langue:LV, minutes, date:new Date().toISOString(), version:"beta8" });
      ecrire("voix.avisFait", true); ecrire("voix.avisDu", 0); envoyerAvis();
      try{ window.ev("avis_vocal", { note, minutes, langue:LV }); }catch(_){}   /* note seule : le commentaire reste dans Firestore */
      f.querySelector(".vx-boite").innerHTML = "<h3>" + tr("Merci !") + "</h3>"; setTimeout(() => f.remove(), 1500);
    }
  });
}
async function entrer(){
  if (actif || occupe || !appris) return;
  occupe = true;
  const m = g("vxMsg2"), go = g("vxGo"); go.disabled = true;
  try{
    parler(" ");   /* débloque la voix pendant l'appui */
    m.textContent = tr("Autorisation du micro…"); await ouvrirMicro();
    const deja = lire("voix.modele." + LV + (P ? (LV === "es" ? ".042" : "") : ".022"), false);
    m.textContent = deja ? "" : tr("Chargement du moteur vocal… ({0} Mo la première fois, reste sur cette page)", P ? P.mo : 42);
    try{ navigator.storage && navigator.storage.persist && navigator.storage.persist(); }catch(e){}   /* pour que le moteur ne soit pas effacé */ go.textContent = deja ? tr("Démarrage du mode vocal…") : tr("Chargement… {0} Mo la première fois", P ? P.mo : 42); go.classList.add("vx-charge"); go.scrollIntoView({ block:"center", behavior:"smooth" });
    await chargerMoteur();
    m.textContent = ""; finCharge(); ecrire("voix.modele." + LV + (P ? (LV === "es" ? ".042" : "") : ".022"), true);
  }catch(e){
    console.error("Mode vocal :", e); finCharge(); fermerMicro(); occupe = false; go.disabled = false;
    m.textContent = e && /NotAllowed|Security|NotFound|NotReadable/.test(e.name) ? errMicro(e) : tr("Moteur vocal non chargé : vérifie la connexion et réessaie.");
    return;
  }
  go.disabled = false;
  eveil = new SwingEveil.Eveil(appris, sens); actif = true; cadreScore(); occupe = false; feuille(false);
  depuis = Date.now(); minuteurAvis = setTimeout(() => { if (!lire("voix.avisFait", false)) ecrire("voix.avisDu", 5); }, 300000);   /* gardé même si l'app est fermée sans sortir du mode */ surSon = son; reprendre();
  noir.hidden = false; document.body.classList.add("voix-on"); repos(); bouger(); vif(4000);
  try{ history.pushState({ voix:1 }, ""); }catch(e){}
  pleinAvant = !!document.fullscreenElement;
  if (!pleinAvant && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen({ navigationUI:"hide" }).catch(() => {});
  horloge = setInterval(battement, 150); deplace = setInterval(bouger, 30000);
  veilleOn(); majVent(false);
  /* À l'entrée : on propose de reprendre la partie ou d'en démarrer une. « SwingUp » coupe l'annonce. */
  /* « Mode vocal activé » est dit tout de suite : la carte de score peut tarder à charger avec peu de réseau. */
  etat = "reponse";
  montrer(tr("Mode vocal activé."));
  if (!await annoncer(tr("Mode vocal activé.")) || !actif) return;
  etat = "reponse";
  const api = await cadreScore(); if (!actif) return;
  const suite = !api ? "" : api.noms().length ? tr("Une partie est en cours. Dis « reprendre la partie » ou « nouvelle partie ».")
    : tr("Aucune partie en cours. Dis « nouvelle partie » pour en démarrer une.");
  if (suite){ montrer(suite); if (!await annoncer(suite) || !actif) return; }
  repos(); vif(1500);
  if (!suite) return reprendre();
  /* La réponse se dit sans « SwingUp » ; seuls ces deux choix sont alors acceptés. */
  await pause(250); if (!actif) return;
  bipReveil(); await pause(280); if (!actif) return;
  commencerEcoute(false, null); ecoute.choix = true;
}
/* Dit un texte que « SwingUp » peut couper. Renvoie false s'il a été coupé. */
async function annoncer(t){
  const moi = ++tour; eveil.vider(); etat = "parle";
  await parler(t);
  if (moi !== tour) return false;
  if (etat === "parle") etat = "reponse";
  return true;
}
function quitter(){
  if (!actif) return;
  clearTimeout(minuteurAvis);
  const minutes = Math.floor((Date.now() - depuis) / 60000);
  if (minutes >= 5 && !lire("voix.avisFait", false)){ ecrire("voix.avisDu", minutes); setTimeout(demanderAvis, 600); }
  actif = false; etat = ""; surTexte = null; clearInterval(horloge); clearInterval(deplace); clearTimeout(texteT);
  try{ speechSynthesis.cancel(); }catch(e){}
  fermerMicro(); fermerPanneau(); noir.hidden = true; document.body.classList.remove("voix-on");
  if (!pleinAvant && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  try{ if (history.state && history.state.voix) history.back(); }catch(e){}
  setTimeout(() => { sizeMap(); refresh(); }, 350);
}
/* Bouton d'alimentation ou appel : on reprend l'écoute au retour. */
document.addEventListener("visibilitychange", async () => {
  if (!actif || document.visibilityState !== "visible") return;
  try{ const avant = flux; await ouvrirMicro(); surSon = son; if (avant !== flux || etat !== "veille") reprendre(); }
  catch(e){ console.error(e); quitter(); toast(errMicro(e)); }
});

/* ---------- réglages ---------- */
const sh = document.createElement("section");
sh.id = "voixSheet"; sh.className = "sheet"; sh.setAttribute("aria-hidden", "true");
sh.innerHTML = '<div class="shTop"><button class="shBack" id="vxBack" type="button">' + tr("Retour") + '</button><h2>' + tr("Mode vocal") + '</h2></div><div class="shBody">'
  + '<p class="flabel">' + tr("1. Ta voix") + '</p><div class="vx-card"><p class="vx-pose">' + tr("<b>Place le téléphone là où il sera pendant que tu joues</b> (poche droite par exemple), micro tourné vers ta bouche.") + '</p><p id="vxTxt"></p><div class="vx-dots" id="vxDots"></div><div class="vx-niv" id="vxNiv" hidden><i></i></div><div class="vx-row"><button class="btn btn-primary" id="vxRec" type="button"></button><button class="btn btn-ghost" id="vxTest" type="button">' + tr("Tester") + '</button></div><div class="vx-row vx-sous"><button class="btn btn-ghost" id="vxPlay" type="button" hidden>' + tr("Réécouter") + '</button><button class="btn btn-ghost" id="vxRedo" type="button" hidden>' + tr("Refaire") + '</button></div><p class="vx-msg" id="vxMsg"></p></div>'
  + '<p class="vx-rappel">' + tr("Avant d’activer : lance la partie dans l’onglet <b>Carte de score</b>, si ce n’est pas déjà fait.") + '</p>'
  + '<button class="btn btn-primary" id="vxGo" type="button">' + tr("Activer le mode vocal") + '</button><p class="vx-msg" id="vxMsg2"></p>'
  + '<p class="flabel">' + tr("2. Infos données à la demande") + '</p>' + INFOS.map(i => '<div class="swrow"><b>' + i[1] + '</b><span class="tg"><input type="checkbox" aria-label="' + i[1] + '" data-i="' + i[0] + '"><i></i></span></div>').join("")
  + '<p class="flabel">' + tr("3. Sensibilité au mot « SwingUp »") + '</p><div class="segrow" id="vxSens"><button type="button" data-s="-1">' + tr("Stricte") + '</button><button type="button" data-s="0">' + tr("Normale") + '</button><button type="button" data-s="1">' + tr("Souple") + '</button></div>'
  + ((P && P.guide) || ('<p class="flabel">Tout ce que tu peux dire</p><div class="vx-card"><p style="margin:0">Dis « SwingUp », attends le bip, puis :<br><br><b>Aide</b><br>« Quelles sont les commandes vocales ? »<br><br><b>Distances</b><br>« Quelle est la distance du trou 4 ? »<br>« Quelle est la distance avant et arrière du trou 4 ? »<br>« Quel est le dénivelé du trou 4 ? »<br><br><b>Club et area</b><br>« Quel club utiliser au trou 4 ? »<br>« Quelle est la distance de l’area du trou 4 ? »<br><br>Pour les distances et le club, « trou en cours » peut remplacer « trou 4 ».<br><br><b>Vent</b><br>« Quelle est la vitesse du vent ? »<br><br><b>Sortir</b> : balaie l’écran vers le haut.</p></div>'
  + '<p class="flabel">La carte de score à la voix</p><div class="vx-card"><p><b>1.</b> Avant de jouer, démarre une partie dans l’onglet Carte de score.<br><b>2.</b> Active le mode vocal, dis « SwingUp », attends le bip, puis donne ton score.<br><b>3.</b> Écoute la confirmation : elle répète le trou, les coups et ton total.</p>'
  + '<p><b>Nouvelle partie :</b><br>« Reprendre la partie » ou « Démarre une nouvelle partie », au besoin « de neuf trous » ou « à deux joueurs »</p><p><b>Score, joueur, trou :</b><br>« Note cinq coups pour Ethan au trou 2 »<br>Sans prénom : c’est toi<br>Sans numéro de trou : le prochain trou vide<br>« Quel est mon score ? » : trou, coups et total<br>« Résume la carte de score » : où tu en es<br>« Quel est le trou ? » / « Quel est le par ? »<br>« Change le trou 4 en par 5 »<br>« Efface le trou 4 »</p><p style="margin:0">Une erreur ? Redis le trou avec le bon score, il est remplacé.</p></div>'))
  + '<p class="flabel">' + tr("Derniers échanges") + '</p><div class="vx-card"><p class="vx-log" id="vxLog">' + tr("Rien pour l'instant.") + '</p></div><button class="btn btn-primary" id="vxVider" type="button">' + tr("Effacer les derniers échanges") + '</button></div>';
(g("setSheet").parentNode || document.body).insertBefore(sh, g("setSheet"));
let occupe = false, essai = false;
function feuille(on){ if (on) setTimeout(demanderAvis, 400); if (!on && essai) finTest(""); if (!on && occupe && etape) annuler = true; document.body.classList.toggle("vx-open", on); if (g("tabVoix")) g("tabVoix").classList.toggle("on", on); sh.classList.toggle("on", on); sh.setAttribute("aria-hidden", String(!on)); if (on) peindre(); else if (!actif && !occupe) fermerMicro(); }
function peindre(){
  const fait = !!appris, n = fait ? NB : prisesSon.length, enCours = !!etape;
  g("vxTxt").textContent = fait ? tr("Ton « SwingUp » est enregistré. Il reste sur ce téléphone.")
    : n === 0 ? tr("{0} prises, une par une. Pour chacune : touche le bouton, range le téléphone, attends la vibration, dis « SwingUp ». Tu réentends ensuite ce qui a été gardé. Mets le son et reste au calme.", NB)
    : n < NB ? tr("Prise {0} sur {1} enregistrée.", n, NB) : tr("Pour que l'app ne la confonde pas avec « SwingUp », dis ensuite cette phrase après la vibration : « {0} »", PHRASE);
  g("vxDots").innerHTML = Array.from({ length:NB }, (_, i) => '<i class="' + (i < n ? "ok" : enCours && i === n ? "rec" : "") + '"></i>').join("");
  g("vxNiv").hidden = !enCours && !essai;
  g("vxRec").textContent = enCours ? tr("Arrêter") : fait ? tr("Recommencer") : n === 0 ? tr("Enregistrer la prise 1") : n < NB ? tr("Prise {0}", n + 1) : tr("Lire la phrase");
  g("vxRedo").hidden = fait || enCours || !n; g("vxPlay").hidden = g("vxRedo").hidden;
  g("vxTest").style.display = fait ? "" : "none"; g("vxTest").textContent = essai ? tr("Arrêter") : tr("Tester");
  g("vxGo").disabled = !fait;
  sh.querySelectorAll("[data-i]").forEach(c => { c.checked = !!choix[c.dataset.i]; });
  sh.querySelectorAll("[data-s]").forEach(b => b.classList.toggle("on", +b.dataset.s === sens));
}
const niveau = f => { const i = g("vxNiv").firstChild; i.style.width = Math.round(f * 100) + "%"; i.classList.toggle("ok", f > .3); };
let annuler = false, prisesSon = [], etape = "";
const REFUS = {
  bruit:tr("Ce n'était pas une voix, seulement un bruit."),
  faible:tr("Trop faible par rapport au bruit autour. Rapproche le téléphone."),
  court:tr("Trop court. Dis bien les deux syllabes : « Swing-Up »."),
  long:tr("Trop long. Dis seulement « SwingUp »."),
  different:tr("Ça ne ressemble pas à tes autres prises."),
  rien:tr("Je n'ai rien entendu. Touche le bouton, attends le signal, puis parle.")
};
/* Le joueur réentend exactement ce que l'app a gardé. */
async function ecouterPrise(o){
  if (!o) return;
  await ouvrirMicro();
  let max = .01; for (const v of o.son) max = Math.max(max, Math.abs(v));
  const b = ctx.createBuffer(1, o.son.length, 16000), c = b.getChannelData(0);
  for (let i = 0; i < c.length; i++) c[i] = o.son[i] * Math.min(12, .9 / max);
  const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start();
  await pause(o.son.length / 16 + 150);
}
/* Une prise à la fois : on appuie, on attend le signal, on dit le mot. */
/* Le temps de ranger le téléphone à sa place de jeu avant d'enregistrer. */
async function seplacer(){
  for (let n = 4; n > 0 && !annuler; n--){ g("vxMsg").textContent = tr("Mets le téléphone à sa place de jeu… {0}", n); await pause(1000); }
  return !annuler;
}
async function prise(){
  const msg = g("vxMsg"), d = new SwingEveil.Decoupeur(); let trouve = null, refus = "";
  etape = "prepare"; peindre(); if (!await seplacer()) return; msg.textContent = tr("Chut… je mesure le bruit autour.");
  surSon = x => { d.ajouter(x); niveau(d.force); };
  await pause(900); if (annuler) return;
  etape = "parle"; peindre(); msg.textContent = tr("Dis « SwingUp » maintenant");
  try{ navigator.vibrate && navigator.vibrate(60); }catch(e){}
  surSon = x => {
    const q = d.ajouter(x); niveau(d.force);
    if (!q || trouve) return;
    const r = q.son ? SwingEveil.juger(q, prisesSon) : q.court ? "court" : "long";
    /* Un bruit avant le mot ne fait pas échouer la prise : on continue d'attendre. */
    if (r) refus = r; else trouve = q;
  };
  for (let i = 0; i < 50 && !trouve && !annuler; i++) await pause(100);
  surSon = null; if (annuler) return;
  if (!trouve){ msg.textContent = REFUS[refus || "rien"]; return; }
  prisesSon.push(trouve); etape = "ecoute"; peindre();
  msg.textContent = tr("Voici ce que j'ai retenu…");
  await ecouterPrise(trouve);
  msg.textContent = prisesSon.length < NB
    ? tr("Si tu as bien entendu « SwingUp », passe à la suivante. Sinon, refais-la.")
    : tr("Les {0} prises sont là. Dernière étape : une phrase à lire.", NB);
}
async function phrase(){
  const msg = g("vxMsg"), d = new SwingEveil.Decoupeur(), p = []; let parle = 0, silence = 0;
  etape = "phrase"; peindre(); if (!await seplacer()) return; msg.textContent = tr("Dis maintenant : « {0} »", PHRASE); try{ navigator.vibrate && navigator.vibrate(60); }catch(e){}
  surSon = x => { d.ajouter(x); niveau(d.force); p.push(x); if (d.force > .25){ parle++; silence = 0; } else silence++; };
  for (let i = 0; i < 100 && !annuler && !(parle > 15 && silence > 14); i++) await pause(100);
  surSon = null; if (annuler) return;
  msg.textContent = tr("Réglage en cours…"); await pause(60);
  const x = new Float32Array(p.length * 1600); p.forEach((b, i) => x.set(b, i * 1600));
  appris = SwingEveil.apprendre(prisesSon, parle > 10 ? x : null); ecrire("voix.v3", appris); prisesSon = [];
  msg.textContent = tr("Terminé. Touche « Tester ».");
}
/* Bouton principal : prise suivante, puis la phrase. */
async function enregistrer(){
  if (occupe){ annuler = true; return; } if (essai) finTest("");
  if (appris){ appris = null; prisesSon = []; ecrire("voix.v3", null); g("vxMsg").textContent = ""; peindre(); return; }
  await tache(() => prisesSon.length < NB ? prise() : phrase());
}
async function tache(f){
  occupe = true; annuler = false;
  try{ await ouvrirMicro(); await f(); }catch(e){ console.error(e); g("vxMsg").textContent = errMicro(e); }
  if (annuler) g("vxMsg").textContent = tr("Arrêté.");
  surSon = null; occupe = false; etape = ""; peindre(); if (!essai && !actif) fermerMicro();
}
function finTest(t){ essai = false; surSon = null; g("vxMsg").textContent = t; peindre(); }
async function tester(){
  if (occupe) return; if (essai) return finTest("");
  try{ await ouvrirMicro(); }catch(e){ g("vxMsg").textContent = errMicro(e); return; }
  essai = true; peindre(); let n = 0, pire = 1e9, quand = 0; const ev = new SwingEveil.Eveil(appris, sens), d = new SwingEveil.Decoupeur(), msg = g("vxMsg");
  msg.textContent = tr("Dis « SwingUp », puis parle normalement : il ne doit réagir qu'au mot.");
  surSon = b => {
    d.ajouter(b); niveau(d.force); ev.motif = 0;
    if (ev.ecouter(b)){ bipReveil(); n++; msg.textContent = tr("« SwingUp » reconnu ({0})", n); pire = 1e9; quand = Date.now(); return; }
    if (ev.motif && Date.now() - quand > 1500){ msg.textContent = tr("Son ignoré : {0}.", tr(ev.motif)); return; }
    /* De justesse : on le dit, pour savoir s'il faut assouplir. */
    if (ev.dernier < 1.25 && Date.now() - quand > 1500){ pire = Math.min(pire, ev.dernier); }
    else if (pire < 1e8){ msg.textContent = tr("Presque (il manque {0} %).", Math.max(1, Math.round((pire - 1) * 100))) + " " + (sens < 1 ? tr("Essaie « Souple » si ça se répète.") : tr("Recommence l'enregistrement si ça se répète.")); pire = 1e9; }
  };
}
g("vxVider").addEventListener("click", () => { journal.length = 0; g("vxLog").textContent = tr("Rien pour l'instant."); });
g("vxBack").addEventListener("click", () => feuille(false));
g("vxRec").addEventListener("click", enregistrer);
g("vxPlay").addEventListener("click", () => { if (!occupe) tache(() => ecouterPrise(prisesSon[prisesSon.length - 1])); });
g("vxRedo").addEventListener("click", () => { if (occupe) return; prisesSon.pop(); tache(prise); });
g("vxTest").addEventListener("click", tester);
g("vxGo").addEventListener("click", () => { if (essai) finTest(""); entrer(); });
sh.addEventListener("change", e => { const k = e.target.dataset.i; if (k){ choix[k] = e.target.checked; ecrire("voix.infos2", choix); } });
g("vxSens").addEventListener("click", e => { const b = e.target.closest("[data-s]"); if (!b) return; sens = +b.dataset.s; ecrire("voix.sens", sens); if (essai) finTest(""); peindre(); });
g("tabbar").addEventListener("click", e => { if (!e.target.closest("#tabVoix")) feuille(false); });

const bt = document.createElement("button");
bt.id = "tabVoix"; bt.type = "button";
bt.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M8.5 21h7"/></svg><span>' + tr("Voix") + '</span>';
/* On revient d'abord à la carte : sac, score ou réglages se ferment. */
bt.addEventListener("click", () => { g("tabMap").click(); setTimeout(() => feuille(true), 90); });
g("tabbar").insertBefore(bt, g("tabSac"));
peindre();
window.__voix = { comprendreScore, scorer, comprendre, repondre, entrer, quitter, get etat(){ return etat; }, get journal(){ return journal; }, get eveil(){ return eveil; } };
})();
