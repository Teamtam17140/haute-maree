/**
 * cerveau.js — Comment un bot choisit ce qu'il fait : une « machine à
 * états ».
 *
 * Une machine à états, c'est un personnage qui a toujours UNE activité en
 * cours (son « état »), et des règles simples pour passer d'une activité à
 * l'autre. Les règles sont examinées dans l'ordre : la première qui
 * s'applique gagne (la survie passe avant la cueillette !).
 *
 *   1. FUIR      : la marée va monter là où il est → il part vers les hauteurs.
 *   2. TOUR      : il est dans l'eau au dernier palier et n'a plus de terre
 *                  où aller → il empile des rampes pour sortir des flots.
 *   3. ATTENDRE  : il est en haut de sa tour : il ne bouge plus.
 *   4. S'ABRITER : touché et affaibli, il pose un mur entre lui et le
 *                  tireur, et reste derrière un moment.
 *   5. COMBATTRE : il a repéré un adversaire et il est armé : il garde la
 *                  bonne distance et se décale de côté en tirant.
 *   6. RAMASSER  : il voit une arme (ou des munitions utiles) pas loin.
 *   7. RÉCOLTER  : c'est calme, il manque de matériaux, un arbre ou un
 *                  rocher est proche.
 *   8. EXPLORER  : sinon, il visite l'île (maisons, collines).
 *
 * Le TIR, lui, n'est pas une activité : un bot armé tire sur l'adversaire
 * qu'il voit, quelle que soit son activité (même en fuyant la marée).
 *
 * Ce fichier ne fait que décider : il ne bouge rien et ne dessine rien.
 * On peut donc vérifier chaque règle dans tests/bots.test.js.
 */

/** @typedef {'fuir'|'tour'|'attendre'|'abriter'|'combattre'|'ramasser'|'recolter'|'explorer'} Etat */

/**
 * @typedef {object} Perception - ce que le bot sait du monde à cet instant
 * @property {'attente'|'montee'|'fin'} phase - phase de la marée
 * @property {number} restant - secondes avant la prochaine montée (en attente)
 * @property {number} niveauMenace - hauteur que l'eau va atteindre (prochain palier)
 * @property {boolean} dernierPalier - la prochaine montée est la dernière (ou c'est fini)
 * @property {number} hauteurPieds
 * @property {boolean} dansLEau
 * @property {boolean} refugeAccessible - il existe une terre hors d'atteinte de l'eau
 *           et un chemin pour y aller
 * @property {number} materiaux - total bois + pierre + métal
 * @property {boolean} butinInteressant - une arme ou des munitions utiles, à portée
 * @property {boolean} ressourceProche - un objet à récolter, à portée
 * @property {boolean} [ennemi] - un adversaire repéré (vu, ou entendu tirer, récemment)
 * @property {boolean} [arme] - il a une arme utilisable (chargée, ou des munitions)
 * @property {boolean} [veutAbri] - touché et affaibli, il a décidé de s'abriter
 * @property {boolean} [abriEnCours] - il est derrière son mur et n'a pas fini d'attendre
 */

/**
 * @typedef {object} Personnalite - tirée au hasard pour chaque bot
 * @property {number} prudence - secondes d'avance avec lesquelles il fuit la marée
 * @property {number} objectifMateriaux - matériaux voulus avant d'arrêter de récolter
 * @property {number} curiosite - probabilité de choisir une maison comme but
 */

/** Matériaux minimum pour tenter une tour de rampes (3 rampes). */
export const MATERIAUX_TOUR = 30;

/**
 * Vrai si la marée menace le bot : une montée est en cours ou proche, et
 * il est trop bas pour y échapper.
 * @param {Perception} p
 * @param {Personnalite} perso
 * @param {number} marge - hauteur au-dessus de l'eau à viser (m)
 */
export function menaceParLaMaree(p, perso, marge) {
  const bientot = p.phase === 'montee' || p.phase === 'fin' || p.restant < perso.prudence;
  return p.dansLEau || (bientot && p.hauteurPieds < p.niveauMenace + marge);
}

/**
 * Choisit l'activité du bot.
 * @param {Etat} etat - activité en cours
 * @param {Perception} p
 * @param {Personnalite} perso
 * @param {number} [marge] - hauteur au-dessus de l'eau à viser (m)
 * @returns {Etat}
 */
export function decider(etat, p, perso, marge = 1.5) {
  // En haut de sa tour : il y reste, sauf si l'eau l'atteint encore.
  if (etat === 'attendre' && !p.dansLEau) return 'attendre';
  // Tour en cours : on continue jusqu'à être bien au-dessus de l'eau.
  if (etat === 'tour') {
    if (p.hauteurPieds >= p.niveauMenace + 3) return 'attendre';
    if (p.materiaux >= 10) return 'tour';
  }
  if (menaceParLaMaree(p, perso, marge)) {
    // Plus de terre hors d'atteinte : la seule issue est de construire.
    const sansIssue = !p.refugeAccessible && p.dernierPalier;
    if (sansIssue && p.materiaux >= MATERIAUX_TOUR && (p.dansLEau || p.phase !== 'attente')) return 'tour';
    return 'fuir';
  }
  if (etat === 'abriter' && p.abriEnCours) return 'abriter';
  if (p.veutAbri && p.materiaux >= 10 && p.ennemi) return 'abriter';
  if (p.ennemi && p.arme) return 'combattre';
  if (p.butinInteressant) return 'ramasser';
  const calme = p.phase === 'attente';
  if (calme && p.ressourceProche && p.materiaux < perso.objectifMateriaux) return 'recolter';
  // Il finit de récolter l'objet commencé (un peu au-delà de l'objectif).
  if (etat === 'recolter' && p.ressourceProche && p.materiaux < perso.objectifMateriaux * 1.2 && calme) return 'recolter';
  return 'explorer';
}
