/* =========================================================
   SwingUp — détection du mot « SwingUp » à partir de la voix du joueur.
   Le mot n'existe dans aucun dictionnaire : on compare donc le son capté
   aux enregistrements faits par le joueur (cepstres + alignement temporel).
   Tout se passe sur le téléphone. Entrée : son mono 16 kHz.
   ========================================================= */
(function(racine){
"use strict";
const FE = 16000, PAS = 160, FEN = 400, NFFT = 512, NMEL = 24, NCEP = 12, DIM = NCEP * 2 + 1;
const HAM = Float32Array.from({ length:FEN }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (FEN - 1)));
const mel = f => 1127 * Math.log(1 + f / 700), imel = m => 700 * (Math.exp(m / 1127) - 1);
/* Sous 200 Hz : surtout du vent. */
const BORNES = Array.from({ length:NMEL + 2 }, (_, i) => imel(mel(200) + (mel(7000) - mel(200)) * i / (NMEL + 1)) * NFFT / FE);
const DCT = Array.from({ length:NCEP }, (_, c) => Float32Array.from({ length:NMEL }, (_, m) =>
  Math.cos(Math.PI * (c + 1) * (m + .5) / NMEL) * (1 + 11 * Math.sin(Math.PI * (c + 1) / 22)) / 12));
const COS = Float32Array.from({ length:NFFT / 2 }, (_, i) => Math.cos(2 * Math.PI * i / NFFT));
const SIN = Float32Array.from({ length:NFFT / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / NFFT));
const REV = Uint16Array.from({ length:NFFT }, (_, i) => { let r = 0; for (let b = 0; b < 9; b++) if (i >> b & 1) r |= 1 << (8 - b); return r; });
const re = new Float32Array(NFFT), im = new Float32Array(NFFT);

/* Une trame de 25 ms -> { e: niveau en dB dans la bande de la voix, c: 12 cepstres }.
   Mesuré hors des graves, où se concentre le vent. */
function trame(x, o){
  let moy = 0;
  for (let i = 0; i < FEN; i++) moy += x[o + i];
  moy /= FEN;
  re.fill(0); im.fill(0);
  let p = x[o] - moy;
  for (let i = 0; i < FEN; i++){
    const v = x[o + i] - moy, w = v - .97 * p; p = v;
    re[REV[i]] = w * HAM[i];
  }
  for (let n = 2; n <= NFFT; n <<= 1){
    const h = n >> 1, k = NFFT / n;
    for (let i = 0; i < NFFT; i += n) for (let j = 0; j < h; j++){
      const c = COS[j * k], d = SIN[j * k], a = i + j, b = a + h;
      const tr = re[b] * c - im[b] * d, ti = re[b] * d + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
  const lm = new Float32Array(NMEL); let voix = 0;
  for (let m = 0; m < NMEL; m++){
    const a = BORNES[m], b = BORNES[m + 1], c = BORNES[m + 2]; let t = 0;
    for (let k = Math.ceil(a); k <= c; k++) t += (re[k] * re[k] + im[k] * im[k]) * (k < b ? (k - a) / (b - a) : (c - k) / (c - b));
    lm[m] = Math.log(t + 1e-5);
    if (m >= 2 && m < 20) voix += t;
  }
  const cep = new Float32Array(NCEP);
  for (let c = 0; c < NCEP; c++){ let t = 0; for (let m = 0; m < NMEL; m++) t += DCT[c][m] * lm[m]; cep[c] = t; }
  return { e:10 * Math.log10(voix / FEN + 1e-9), c:cep, h:vibre(x, o, moy) };
}
/* La trame vient-elle d'une voix ? Les cordes vocales répètent le même motif
   (70 à 400 fois par seconde) ; un choc, un frottement ou le vent, non. */
const blanc = new Float32Array(FEN);
function vibre(x, o, moy){
  let p = x[o] - moy;
  for (let i = 0; i < FEN; i++){ const v = x[o + i] - moy; blanc[i] = v - .9 * p; p = v; }
  let avant = 1, mieux = 0;
  for (let d = 36; d <= 220; d += 1){
    let s = 0, a = 0, b = 0;
    for (let i = 0; i + d < FEN; i++){ const u = blanc[i], w = blanc[i + d]; s += u * w; a += u * u; b += w * w; }
    const r = s / Math.sqrt(a * b + 1e-20);
    /* Un vrai motif forme une bosse, pas le simple début d'une pente. */
    if (r > mieux && r > avant) mieux = r;
    avant = r;
  }
  return mieux;
}
function trames(x){ const t = []; for (let o = 0; o + FEN <= x.length; o += PAS) t.push(trame(x, o)); return t; }

/* Moyenne et amplitude ramenées à la même échelle (micro, distance, vent),
   puis ajout des variations et du niveau relatif. */
function traits(t, a, b){
  const n = b - a, v = new Float32Array(n * DIM);
  let max = -1e9;
  for (let i = a; i < b; i++) max = Math.max(max, t[i].e);
  for (let c = 0; c < NCEP; c++){
    let m = 0, q = 0;
    for (let i = a; i < b; i++) m += t[i].c[c] / n;
    for (let i = a; i < b; i++) q += (t[i].c[c] - m) ** 2 / n;
    const k = 1 / Math.sqrt(q + .05);
    for (let i = 0; i < n; i++){
      v[i * DIM + c] = (t[a + i].c[c] - m) * k;
      v[i * DIM + NCEP + c] = (t[a + Math.min(n - 1, i + 2)].c[c] - t[a + Math.max(0, i - 2)].c[c]) * k * .6;
    }
  }
  for (let i = 0; i < n; i++) v[i * DIM + 2 * NCEP] = Math.max(-30, t[a + i].e - max) * .08;
  return { n, v };
}
/* Alignement temporel, normalisé par la longueur du chemin. */
function ecart(A, B, plafond){
  const n = A.n, m = B.n, bande = Math.max(8, Math.abs(n - m) + Math.round(.18 * Math.max(n, m)));
  let prev = new Float32Array(m + 1).fill(1e9), cur = new Float32Array(m + 1);
  prev[0] = 0;
  for (let i = 1; i <= n; i++){
    cur.fill(1e9);
    const cen = i * m / n, j0 = Math.max(1, Math.floor(cen - bande)), j1 = Math.min(m, Math.ceil(cen + bande));
    let mini = 1e9;
    for (let j = j0; j <= j1; j++){
      let d = 0; const a = (i - 1) * DIM, b = (j - 1) * DIM;
      for (let k = 0; k < DIM; k++){ const z = A.v[a + k] - B.v[b + k]; d += z * z; }
      d = Math.sqrt(d);
      cur[j] = Math.min(prev[j - 1] + 2 * d, prev[j] + d, cur[j - 1] + d);
      if (cur[j] < mini) mini = cur[j];
    }
    if (plafond && mini > plafond * (n + m)) return 1e9;
    const x = prev; prev = cur; cur = x;
  }
  return prev[m] / (n + m);
}
/* Repère les mots un par un dans un son continu. Le bruit de fond est suivi en
   permanence : il suffit que la voix dépasse nettement ce fond, pas un niveau fixe. */
class Decoupeur {
  constructor(){ this.x = new Float32Array(0); this.t = []; this.audio = []; this.niv = -90; this.fond = null; this.hist = []; this.a = -1; this.b = -1; this.n = 0; }
  /* Rend { son, trames } quand un mot vient de se terminer, { court } ou { long } s'il est inutilisable. */
  ajouter(bloc){
    const y = new Float32Array(this.x.length + bloc.length); y.set(this.x); y.set(bloc, this.x.length);
    let o = 0, sortie = null;
    for (; o + FEN <= y.length; o += PAS){
      const f = trame(y, o); this.t.push(f); this.audio.push(y.slice(o, o + PAS)); this.n++;
      this.niv = this.t.length < 2 ? f.e : this.niv + (f.e - this.niv) * .35;
      this.hist.push(this.niv); if (this.hist.length > 300) this.hist.shift();
      if (this.n % 10 === 0 || this.fond === null){ const h = this.hist.slice().sort((p, q) => p - q); this.fond = h[Math.floor(h.length * .25)]; }
      const i = this.t.length - 1, haut = this.niv > this.fond + (this.a < 0 ? 6.5 : 4.5);
      if (this.n < 30) continue;
      if (haut){ if (this.a < 0) this.a = Math.max(0, i - 4); this.b = i; }
      else if (this.a >= 0 && i - this.b > 28){
        let pic = -1e9; for (let k = this.a; k <= this.b; k++) pic = Math.max(pic, this.t[k].e);
        const min = Math.max(this.fond + 4, pic - 24);
        while (this.a < this.b && this.t[this.a].e < min) this.a++;
        while (this.b > this.a && this.t[this.b].e < min) this.b--;
        this.a = Math.max(0, this.a - 1);
        const L = this.b - this.a;
        if (L < 17) sortie = L < 9 ? null : { court:true };
        else if (L > 150) sortie = { long:true };
        else {
          const son = new Float32Array((L + 1) * PAS + FEN); for (let k = 0; k < L + 3 && this.a + k < this.audio.length; k++) if ((k + 1) * PAS <= son.length) son.set(this.audio[this.a + k], k * PAS);
          sortie = { son, n:L, fond:this.fond };
        }
        this.a = -1;
      }
      if (this.a < 0 && this.t.length > 400){ this.t.splice(0, 200); this.audio.splice(0, 200); }
    }
    this.x = y.slice(o);
    return sortie;
  }
  get force(){ return Math.max(0, Math.min(1, (this.niv - (this.fond == null ? this.niv : this.fond)) / 25)); }
}
function gabarit(x){
  const t = trames(x), f = traits(t, 0, t.length);
  return { n:f.n, v:Array.from(f.v, z => Math.round(z * 100) / 100) };
}
const rang = (l, q) => { const h = l.slice().sort((a, b) => a - b); return h[Math.min(h.length - 1, Math.floor(h.length * q))]; };
const fort = t => rang(t.map(f => f.e), .7);
/* Souffle grave, comme du vent dans le micro. */
function souffle(n){
  let g = 1234567, l = 0; const b = new Float32Array(n), h = () => { g = (g * 16807) % 2147483647; return g / 2147483647 - .5; };
  for (let i = 0; i < n; i++){ l = .93 * l + h() + h() + h(); b[i] = l; }
  return b;
}
/* Ajoute du souffle jusqu'à ce que la voix ne le dépasse plus que de « db ». */
function venteux(x, niveau, db){
  const b = souffle(x.length), k = Math.pow(10, (niveau - db - rang(trames(b).map(f => f.e), .5)) / 20);
  return x.map((v, i) => v + b[i] * k);
}
const flot = m => ({ n:m.n, v:m.v instanceof Float32Array ? m.v : Float32Array.from(m.v) });
/* mots : [{ son, fond }] ; phrase : le joueur qui parle normalement.
   On fabrique un jeu par ambiance (calme, brise, vent), chacun avec son seuil,
   placé entre les « SwingUp » du joueur et sa parole ordinaire. */
function apprendre(mots, phrase){
  let L = mots.map(o => ({ x:o.son, f:o.fond, h:fort(trames(o.son)), g:flot(gabarit(o.son)) }));
  const moyenne = (o, l) => { let s = 0; for (const p of l) if (p !== o) s += ecart(o.g, p.g); return s / (l.length - 1); };
  /* Une prise ratée ne doit pas fausser le reste. */
  while (L.length > 4){
    const m = L.map(o => moyenne(o, L)), tri = m.slice().sort((a, b) => a - b), pire = m.indexOf(tri[tri.length - 1]);
    if (tri[tri.length - 1] < tri[Math.floor(tri.length / 2)] * 1.2) break;
    L.splice(pire, 1);
  }
  const naturel = rang(L.map(o => o.h - o.f), .5), voix = rang(L.map(o => o.h), .5), jeux = [];
  for (const db of [naturel, 19, 13, 8]){
    if (db !== naturel && db > naturel - 3) continue;
    const l = db === naturel ? L : L.map(o => ({ g:flot(gabarit(venteux(o.x, o.h, db))) }));
    const intra = l.map(o => moyenne(o, l)).reduce((a, b) => a + b, 0) / l.length;
    let autre = null, seuil = intra * Eveil.K;
    if (phrase){
      const e = new Eveil({ jeux:[{ db, seuil:99, modeles:l.map(o => o.g) }] }); e.mesure = true;
      const y = db === naturel ? phrase : venteux(phrase, voix, db);
      for (let i = 0; i < y.length; i += 1600) e.ecouter(y.subarray(i, i + 1600));
      if (e.meilleur < 1e8){ autre = e.meilleur; seuil = Math.min(Math.max(intra * 1.1, intra + (autre - intra) * Eveil.P), intra * 1.5); }
    }
    /* Des prises presque identiques donneraient un seuil impossible à atteindre en jeu. */
    seuil = Math.max(seuil, Eveil.MIN);
    jeux.push({ db, seuil, intra, autre, modeles:l.map(o => ({ n:o.g.n, v:Array.from(o.g.v, z => Math.round(z * 100) / 100) })) });
  }
  return { jeux, niveau:voix };
}

/* Contrôle d'une prise avant de l'accepter : un bruit ne doit jamais être appris.
   Rend "" si la prise est bonne, sinon la raison du refus. */
function juger(o, autres){
  const t = trames(o.son), h = fort(t), utiles = t.filter(f => f.e > h - 14);
  if (utiles.filter(f => f.h > Eveil.VIBRE).length < Math.max(8, utiles.length * .3)) return "bruit";
  if (h - o.fond < 9) return "faible";
  if (o.n < 30) return "court";
  if (o.n > 130) return "long";
  if (autres.length >= 2){
    const g = flot(gabarit(o.son)), d = autres.map(a => ecart(g, flot(gabarit(a.son))));
    if (Math.min(...d) > Eveil.PAREIL) return "different";
  }
  return "";
}
const ranger = m => ({ n:m.n, v:Array.from(m.v, z => Math.round(z * 100) / 100) });
class Eveil {
  constructor(appris, sensibilite){
    this.J = appris.jeux.map(j => ({ db:j.db, base:j.seuil, M:j.modeles.map(flot), plus:(j.plus || []).map(flot) })); this.regler(sensibilite || 0); this.niveau = appris.niveau == null ? null : appris.niveau;
    this.x = new Float32Array(0); this.t = []; this.k = 0; this.fond = null; this.hist = []; this.repos = 0; this.dernier = 1e9; this.meilleur = 1e9; this.mesure = false;
  }
  regler(s){ for (const j of this.J) j.seuil = j.base * (1 + (s > 0 ? .03 : .04) * s); }
  vider(){ this.x = new Float32Array(0); this.t = []; this.repos = 0; }
  /* Renvoie true dès que le mot vient d'être prononcé. */
  ecouter(bloc){
    const y = new Float32Array(this.x.length + bloc.length); y.set(this.x); y.set(bloc, this.x.length);
    let o = 0, oui = false;
    for (; o + FEN <= y.length; o += PAS){
      const f = trame(y, o);
      this.hist.push(f.e); if (this.hist.length > 400) this.hist.shift();
      if (this.fond === null || this.k % 20 === 0){ const h = this.hist.slice().sort((p, q) => p - q); this.fond = h[Math.floor(h.length * .25)]; }
      this.t.push(f); if (this.t.length > 200) this.t.shift();
      if (this.repos > 0){ this.repos--; continue; }
      if (++this.k % 6 === 0 && this.tester()){ oui = true; this.repos = 80; }
    }
    this.x = y.slice(o);
    return oui;
  }
  tester(){
    const N = this.t.length; this.dernier = 1e9;
    /* Rien de plus fort que le bruit de fond : inutile de calculer. */
    let nf = 0; for (let i = Math.max(0, N - 50); i < N; i++) if (this.t[i].e > this.fond + 4) nf++;
    if (nf < 12) return false;
    /* Jeu enregistré dans l'ambiance la plus proche de celle du moment. */
    const ecartBruit = rang(this.t.slice(-60).map(f => f.e), .7) - this.fond;
    let J = this.J[0]; for (const j of this.J) if (Math.abs(j.db - ecartBruit) < Math.abs(J.db - ecartBruit)) J = j;
    let nb = 0, best = 1e9, LB = 0, motif = 0, somme = 0;
    for (const m of J.M.concat(J.plus || [])){
      let b = 1e9;
      for (const r of [.75, .88, 1, 1.15, 1.32]){
        const L = Math.round(m.n * r); if (L > N) continue;
        const d = ecart(traits(this.t, N - L, N), m, this.mesure ? 0 : J.seuil * 1.25);
        if (d < b) b = d;
        if (d < best){ best = d; LB = L; }
      }
      if (b < J.seuil * 1.12) nb++;
      if (somme !== null) somme += b;
      if (m === J.M[J.M.length - 1]){ var moyen = somme / J.M.length; somme = null; }
    }
    /* Ressembler ne suffit pas : il faut aussi que ce soit une voix, nette,
       qui sort du bruit et qui vient après un court silence. */
    if (LB && best < J.seuil * 1.3) motif = this.refus(N - LB, N);
    if (motif){ this.motif = motif; return false; }
    this.jeu = J; this.dernier = best / (this.mesure ? 1 : J.seuil); this.meilleur = Math.min(this.meilleur, this.dernier);
    /* En moyenne, le son doit aussi ressembler aux prises du joueur, pas seulement à la plus proche :
       c'est ce qui écarte la plupart des bruits et des mots voisins. */
    if (!this.mesure) this.dernier = Math.max(this.dernier, moyen / J.seuil);
    const oui = !this.mesure && best < J.seuil && moyen < J.seuil && nb >= 2;
    if (oui) this.dernierOk = this.dernier;
    if (oui) this.vu = { jeu:J, trait:traits(this.t, N - LB, N) };
    return oui;
  }
  refus(a, b){
    const w = this.t.slice(a, b), fort = rang(w.map(f => f.e), .7);
    const utiles = w.filter(f => f.e > fort - 14);
    if (utiles.filter(f => f.h > Eveil.VIBRE).length < Math.max(8, utiles.length * Eveil.PART)) return "pas une voix";
    if (fort < this.fond + 8) return "trop faible";
    if (this.niveau != null && fort < this.niveau - 28) return "trop loin";
    const av = this.t.slice(Math.max(0, a - 35), Math.max(0, a - 4));
    if (av.length > 10 && rang(av.map(f => f.e), .3) > fort - 5) return "pas de silence avant";
    return 0;
  }
  /* Une commande a bien suivi : on retient cette façon de dire le mot, en conditions réelles. */
  retenir(){
    if (!this.vu || this.dernierOk > .97) return null;
    const p = this.vu.jeu.plus = (this.vu.jeu.plus || []).concat([this.vu.trait]).slice(-3); this.vu = null;
    return p;
  }
}
Eveil.K = 1.3; Eveil.P = .6; Eveil.VIBRE = .35; Eveil.PART = .2; Eveil.PAREIL = 4.4; Eveil.MIN = 3.2;
const api = { Eveil, Decoupeur, apprendre, juger, ranger, FE };
if (typeof module === "object" && module.exports) module.exports = api; else racine.SwingEveil = api;
})(typeof window === "undefined" ? globalThis : window);
