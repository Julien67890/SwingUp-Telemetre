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
  /* c : { trou, coups, joueur, efface, total, resume, quel, setPar, lire } */
  const noms = () => partie() ? S.players.map(p => p.name) : [];
  function agir(c){
    if (!pret()) return { erreur:"attente" };
    if (c.nouvelle) return nouvelle(c);
    if (!partie()) return { erreur:"aucune" };
    const j = c.joueur ? c.joueur - 1 : 0;
    if (j >= S.players.length) return { erreur:"joueur", nb:S.players.length };
    const affiche = c.courant && c.courant <= S.holes ? c.courant - 1 : S.cur;
    /* Où on en est : le trou après le dernier rempli, ou celui du télémètre s'il est plus loin. */
    let dernier = 0;
    for (let k = 0; k < S.holes; k++) if (S.players.some(p => p.scores[k] !== null)) dernier = k + 1;
    const encours = Math.min(S.holes, Math.max(dernier + 1, c.courant && c.courant <= S.holes ? c.courant : 1));
    if (c.resume){
      const trous = [];
      for (let k = 0; k < S.holes; k++) if (S.players.some(p => p.scores[k] !== null)) trous.push([k + 1, S.pars[k]].concat(S.players.map(p => p.scores[k] === null ? "–" : p.scores[k])));
      return { fait:"resume", trou:encours, plusieurs:S.players.length > 1, trous, bilans:S.players.map((p, i) => bilan(i)) };
    }
    if (c.quel) return { fait:"quel", trou:encours, par:S.pars[encours - 1] };
    if (c.total){
      /* Le trou demandé, sinon celui affiché s'il a un score, sinon le dernier rempli. */
      const sc = S.players[j].scores;
      let k = c.trou ? c.trou - 1 : affiche;
      if (sc[k] == null) for (k = S.holes - 1; k >= 0 && sc[k] == null; k--);
      return Object.assign({ fait:"total", joueur:j, trou:k + 1, par:S.pars[k], coups:sc[k] }, bilan(j));
    }
    let h = c.trou ? c.trou - 1 : -1;
    if (h >= S.holes) return { erreur:"trou", nb:S.holes };
    /* Par et coups au fil du trou : sur le trou affiché au télémètre, sinon celui de la carte. */
    if (c.setPar || c.lire){
      /* Poser une question ou changer un par ne déplace pas la carte : le prochain score irait au mauvais trou. */
      if (h < 0) h = affiche;
      if (c.setPar){ S.pars[h] = c.setPar; S.parsEdited = true; }
      if (!c.lire) rafraichir();
      return Object.assign({ fait:c.setPar ? "par" : "lire", trou:h + 1, par:S.pars[h], coups:S.players[j].scores[h], joueur:j, plusieurs:S.players.length > 1 }, bilan(j));
    }
    const noteCoups = c.coups != null;
    if (h < 0){
      /* Sans numéro : le prochain trou vide. */
      h = S.cur;
      if (noteCoups) for (let k = 0; k < S.holes; k++){ const t = (S.cur + k) % S.holes; if (S.players[j].scores[t] === null){ h = t; break; } }
      if (c.efface) h = S.cur;
    }
    /* Le trou précédent est incomplet : on demande confirmation avant d'écrire. */
    if (noteCoups && !c.efface && !c.confirme && h > 0 && S.players.some(p => p.scores[h - 1] === null))
      return { fait:"alerte", trou:h + 1, manquant:h };
    const par = S.pars[h], ancien = S.players[j].scores[h];
    let coups = c.coups != null ? c.coups : null;
    S.cur = h; S.active = j;
    if (c.efface){
      /* Effacer un trou le vide pour tous les joueurs. */
      S.players.forEach((p, i) => { p.scores[h] = null; if (S.x) delete S.x[i + ":" + h]; });
    }else{
      if (coups != null){
        coups = Math.min(20, Math.max(1, coups));
        setScore(j, coups);
      }
    }
    /* Ce score vient de remplir la dernière case du trou : on passe au prochain trou incomplet. */
    let suivant = 0;
    if (!c.efface && coups != null && ancien === null && S.players.every(p => p.scores[h] !== null)){
      for (let k = 1; k < S.holes && !suivant; k++){ const t = (h + k) % S.holes; if (S.players.some(p => p.scores[t] === null)) suivant = t + 1; }
      if (suivant){ S.cur = suivant - 1; S.active = 0; }
    }
    rafraichir();
    return Object.assign({ fait:c.efface ? "efface" : "note", trou:h + 1, par, coups, ancien, suivant, parSuivant:suivant ? S.pars[suivant - 1] : 0, joueur:j, plusieurs:S.players.length > 1 }, bilan(j));
  }
  /* Démarre une partie avec les réglages de la page « Nouvelle partie » (golf, noms).
     Une partie déjà ouverte n'est jamais remplacée sans confirmation. */
  function nouvelle(c){
    if (partie() && !c.confirme){
      let dernier = 0;
      for (let k = 0; k < S.holes; k++) if (S.players.some(p => p.scores[k] !== null)) dernier = k + 1;
      return { fait:"remplacer", trou:Math.min(S.holes, dernier + 1) };
    }
    const remplis = [...document.querySelectorAll("#names input")].slice(1).filter(i => i.value.trim()).length;
    if (c.nb){ nHoles = c.nb; if (layoutSel && layoutSel.holes !== c.nb) layoutSel = null; }
    setPlayers(c.joueurs || 1 + remplis);
    document.querySelector("#btnStart").click();
    return { fait:"nouvelle", trous:S.holes, nb:S.players.length, par:S.pars[0] };
  }
  function rafraichir(){
    save();
    try{ renderAll(); slide(false); }catch(e){}
    try{ if (typeof refreshResume === "function") refreshResume(); }catch(e){}
  }
  return { pret, agir, noms };
})();
