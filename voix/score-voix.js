/* SwingUp — saisie vocale de la carte de score.
   Chargé par le mode vocal DANS la page de la carte de score (même origine) :
   il réutilise ses fonctions (partie en cours, setScore, sauvegarde), sans la modifier. */
window.__voixScore = (function(){
  "use strict";
  const pret = () => !!(currentUser || isGuest);
  function partie(){
    if (!S){ const g = load(); if (g) S = g; }
    return S && S.players && S.players.length ? S : null;
  }
  const bilan = i => ({ total:played(S.players[i]), ecart:vsPar(S.players[i]), joues:S.players[i].scores.filter(x => x !== null).length, nom:S.players[i].name });
  /* c : { trou, coups, terme (écart au par), putts, joueur, efface, total } */
  const noms = () => partie() ? S.players.map(p => p.name) : [];
  function agir(c){
    if (!pret()) return { erreur:"attente" };
    if (!partie()) return { erreur:"aucune" };
    const j = c.joueur ? c.joueur - 1 : 0;
    if (j >= S.players.length) return { erreur:"joueur", nb:S.players.length };
    if (c.total) return Object.assign({ fait:"total", joueur:j }, bilan(j));
    let h = c.trou ? c.trou - 1 : -1;
    if (h >= S.holes) return { erreur:"trou", nb:S.holes };
    /* Par et coups au fil du trou : sur le trou affiché au télémètre, sinon celui de la carte. */
    if (c.delta || c.setPar || c.lire){
      if (h < 0) h = c.courant && c.courant <= S.holes ? c.courant - 1 : S.cur;
      S.cur = h; S.active = j;
      if (c.setPar){ S.pars[h] = c.setPar; S.parsEdited = true; }
      /* Écrit directement : un coup en cours de trou ne doit pas proposer d'enregistrer la partie. */
      if (c.delta){ const n = Math.min(20, (S.players[j].scores[h] || 0) + c.delta); S.players[j].scores[h] = n > 0 ? n : null; }
      if (!c.lire) rafraichir();
      return Object.assign({ fait:c.setPar ? "par" : c.delta ? "delta" : "lire", trou:h + 1, par:S.pars[h], coups:S.players[j].scores[h], joueur:j, plusieurs:S.players.length > 1 }, bilan(j));
    }
    const noteCoups = c.coups != null || c.terme != null;
    if (h < 0){
      /* Sans numéro : le prochain trou vide ; pour des putts seuls, le dernier trou saisi. */
      h = S.cur;
      if (noteCoups) for (let k = 0; k < S.holes; k++){ const t = (S.cur + k) % S.holes; if (S.players[j].scores[t] === null){ h = t; break; } }
      if (c.efface) h = S.cur;
    }
    const par = S.pars[h], ancien = S.players[j].scores[h], cle = j + ":" + h;
    let coups = c.coups != null ? c.coups : c.terme != null ? par + c.terme : null;
    S.cur = h; S.active = j;
    if (c.efface){
      S.players[j].scores[h] = null;
      if (S.x) delete S.x[cle];
    }else{
      if (c.putts != null){ S.x = S.x || {}; (S.x[cle] = S.x[cle] || {}).putts = c.putts; }
      if (coups != null){
        coups = Math.min(20, Math.max(1, coups));
        setScore(j, coups);
      }
    }
    rafraichir();
    return Object.assign({ fait:c.efface ? "efface" : "note", trou:h + 1, par, coups, putts:c.putts, ancien, joueur:j, plusieurs:S.players.length > 1 }, bilan(j));
  }
  function rafraichir(){
    save();
    try{ renderAll(); slide(false); }catch(e){}
    try{ if (typeof refreshResume === "function") refreshResume(); }catch(e){}
  }
  return { pret, agir, noms };
})();
