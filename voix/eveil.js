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

/* Une trame de 25 ms -> { e: niveau en dB, c: 12 cepstres }. */
function trame(x, o){
  let s = 0, moy = 0;
  for (let i = 0; i < FEN; i++) moy += x[o + i];
  moy /= FEN;
  re.fill(0); im.fill(0);
  let p = x[o] - moy;
  for (let i = 0; i < FEN; i++){
    const v = x[o + i] - moy, w = v - .97 * p; p = v;
    s += w * w; re[REV[i]] = w * HAM[i];
  }
  for (let n = 2; n <= NFFT; n <<= 1){
    const h = n >> 1, k = NFFT / n;
    for (let i = 0; i < NFFT; i += n) for (let j = 0; j < h; j++){
      const c = COS[j * k], d = SIN[j * k], a = i + j, b = a + h;
      const tr = re[b] * c - im[b] * d, ti = re[b] * d + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
  const lm = new Float32Array(NMEL);
  for (let m = 0; m < NMEL; m++){
    const a = BORNES[m], b = BORNES[m + 1], c = BORNES[m + 2]; let t = 0;
    for (let k = Math.ceil(a); k <= c; k++) t += (re[k] * re[k] + im[k] * im[k]) * (k < b ? (k - a) / (b - a) : (c - k) / (c - b));
    lm[m] = Math.log(t + 1e-5);
  }
  const cep = new Float32Array(NCEP);
  for (let c = 0; c < NCEP; c++){ let t = 0; for (let m = 0; m < NMEL; m++) t += DCT[c][m] * lm[m]; cep[c] = t; }
  return { e:10 * Math.log10(s / FEN + 1e-10), c:cep };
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
/* Garde la partie parlée d'un enregistrement ; null si rien d'exploitable. */
function decoupe(t){
  if (t.length < 20) return null;
  const tri = t.map(f => f.e).sort((a, b) => a - b), bas = tri[Math.floor(t.length * .15)], haut = tri[Math.floor(t.length * .97)];
  if (haut - bas < 12) return null;
  const s = bas + Math.max(8, (haut - bas) * .35);
  let a = -1, b = -1, ba = -1, bb = -1, trou = 0;
  for (let i = 0; i < t.length; i++){
    if (t[i].e > s){ if (a < 0) a = i; b = i + 1; trou = 0; }
    else if (a >= 0 && ++trou > 25){ if (b - a > bb - ba){ ba = a; bb = b; } a = -1; }
  }
  if (a >= 0 && b - a > bb - ba){ ba = a; bb = b; }
  if (bb - ba < 25 || bb - ba > 130) return null;
  return [Math.max(0, ba - 2), Math.min(t.length, bb + 2)];
}
function apprendre(x){
  const t = trames(x), d = decoupe(t);
  if (!d) return null;
  const f = traits(t, d[0], d[1]);
  return { n:f.n, v:Array.from(f.v, z => Math.round(z * 100) / 100) };
}
/* Écart entre les enregistrements du joueur : sert à régler le seuil. */
function homogeneite(L){
  let s = 0, k = 0, max = 0;
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++){ const e = ecart(L[i], L[j]); s += e; k++; max = Math.max(max, e); }
  return { moy:k ? s / k : 0, max };
}

class Eveil {
  constructor(modeles, sensibilite){
    this.M = modeles.map(m => ({ n:m.n, v:Float32Array.from(m.v) }));
    this.regler(sensibilite || 0);
    this.x = new Float32Array(0); this.t = []; this.k = 0; this.fond = -50; this.repos = 0; this.dernier = 1e9; this.meilleur = 1e9;
  }
  regler(s){
    const h = homogeneite(this.M);
    this.seuil = Math.min(Eveil.HAUT, Math.max(Eveil.BAS, h.moy * Eveil.K)) * (1 + .1 * s);
  }
  vider(){ this.x = new Float32Array(0); this.t = []; this.repos = 0; }
  /* Renvoie true dès que le mot vient d'être prononcé. */
  ecouter(bloc){
    const y = new Float32Array(this.x.length + bloc.length); y.set(this.x); y.set(bloc, this.x.length);
    let o = 0, oui = false;
    for (; o + FEN <= y.length; o += PAS){
      const f = trame(y, o);
      this.fond = f.e < this.fond ? this.fond + (f.e - this.fond) * .1 : this.fond + Math.min(.02, f.e - this.fond);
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
    let fort = 0; for (let i = Math.max(0, N - 50); i < N; i++) if (this.t[i].e > this.fond + 6) fort++;
    if (fort < 15) return false;
    let nb = 0, best = 1e9;
    for (const m of this.M){
      let b = 1e9;
      for (const r of [.75, .88, 1, 1.15, 1.32]){
        const L = Math.round(m.n * r); if (L > N) continue;
        b = Math.min(b, ecart(traits(this.t, N - L, N), m, this.seuil * 1.25));
      }
      if (b < this.seuil * 1.12) nb++;
      best = Math.min(best, b);
    }
    this.dernier = best; this.meilleur = Math.min(this.meilleur, best);
    return best < this.seuil && nb >= Math.min(2, this.M.length);
  }
}
/* Réglé sur voix de synthèse : volontairement large, car une vraie commande
   doit suivre le mot pour que l'app réponde. */
Eveil.K = 1.3; Eveil.BAS = 2.6; Eveil.HAUT = 4.6;
const api = { Eveil, apprendre, homogeneite, ecart, FE };
if (typeof module === "object" && module.exports) module.exports = api; else racine.SwingEveil = api;
})(typeof window === "undefined" ? globalThis : window);
