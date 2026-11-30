/**
 * maree.js — Le calendrier de la marée et les dégâts de l'eau.
 *
 * Déroulé (valeurs dans reglages.js → maree) :
 *   phase calme (90 s) → montée vers le palier 1 (20 s)
 *   → attente (45 s) → montée vers le palier 2 (20 s) → … → palier 5
 *   → répit (30 s) → MARÉE FINALE : l'eau monte sans fin, de plus en plus
 *   vite (la partie se termine toujours).
 * Pendant chaque attente, un compte à rebours est affiché ; pendant une
 * montée, l'eau s'élève en douceur (courbe en « S »).
 *
 * Ce fichier ne dessine rien : il dit, à chaque instant, quelle est la
 * hauteur de l'eau et où l'on en est. Tests : tests/maree.test.js.
 */

import { REGLAGES } from './reglages.js';
import { transitionDouce } from './outils.js';

/**
 * @typedef {object} EtatMaree
 * @property {'attente'|'montee'|'fin'} phase
 * @property {number} palier - numéro du palier visé (1 à 5) ; en « fin », le dernier
 * @property {number} nombrePaliers
 * @property {number} restant - secondes avant la fin de la phase en cours
 * @property {number} niveau - hauteur de l'eau (m)
 * @property {null|'repit'|'montee'} finale - en phase « fin » : répit avant la
 *           marée finale, ou marée finale en cours
 */

export class Maree {
  /** @param {object} [reglages] - REGLAGES.maree (les tests en fournissent d'autres) */
  constructor(reglages = REGLAGES.maree) {
    this.r = reglages;
    this.temps = 0; // secondes de partie écoulées (accélération comprise)
  }

  /**
   * Fait avancer le temps de la marée.
   * @param {number} dt - secondes réelles
   * @returns {object[]} événements : {type:'alerte', palier}, {type:'montee', palier},
   *          {type:'palier', palier} (montée terminée)
   */
  avancer(dt) {
    const avant = this.etat();
    this.temps += dt * this.r.acceleration;
    const apres = this.etat();
    const evenements = [];
    if (apres.palier !== avant.palier || apres.phase !== avant.phase) {
      if (avant.phase === 'montee') evenements.push({ type: 'palier', palier: avant.palier });
      if (apres.phase === 'montee') evenements.push({ type: 'montee', palier: apres.palier });
    }
    // Un compte à rebours (avant une montée, ou avant la marée finale) passe sous le seuil d'alerte.
    const decompte = (e) => e.phase === 'attente' || e.finale === 'repit';
    if (decompte(avant) && decompte(apres) && avant.restant > this.r.alerte && apres.restant <= this.r.alerte) {
      evenements.push({ type: 'alerte', palier: apres.palier });
    }
    if (avant.finale !== 'montee' && apres.finale === 'montee') evenements.push({ type: 'finale' });
    return evenements;
  }

  /**
   * Où en est la marée à un instant donné (par défaut, maintenant).
   * @param {number} [temps]
   * @returns {EtatMaree}
   */
  etat(temps = this.temps) {
    const { calme, attente, montee, niveaux } = this.r;
    let debut = 0;
    let niveauPrecedent = 0;
    for (let i = 0; i < niveaux.length; i++) {
      const duree = i === 0 ? calme : attente;
      if (temps < debut + duree) {
        return { phase: 'attente', palier: i + 1, nombrePaliers: niveaux.length, restant: debut + duree - temps, niveau: niveauPrecedent, finale: null };
      }
      debut += duree;
      if (temps < debut + montee) {
        const t = transitionDouce(0, 1, (temps - debut) / montee);
        return {
          phase: 'montee', palier: i + 1, nombrePaliers: niveaux.length, restant: debut + montee - temps,
          niveau: niveauPrecedent + (niveaux[i] - niveauPrecedent) * t, finale: null,
        };
      }
      debut += montee;
      niveauPrecedent = niveaux[i];
    }
    // Dernier palier atteint : répit, puis marée finale (montée sans fin,
    // de plus en plus rapide : hauteur = vitesse × t + ½ × hausse × t²).
    const { repit, vitesse, hausse } = this.r.finale;
    const depuis = temps - debut;
    const commun = { phase: 'fin', palier: niveaux.length, nombrePaliers: niveaux.length };
    if (depuis < repit) return { ...commun, restant: repit - depuis, niveau: niveauPrecedent, finale: 'repit' };
    const t = depuis - repit;
    return { ...commun, restant: 0, niveau: niveauPrecedent + vitesse * t + 0.5 * hausse * t * t, finale: 'montee' };
  }

  /** Hauteur de l'eau maintenant (m). */
  get niveau() {
    return this.etat().niveau;
  }
}

/**
 * Compte les dégâts de l'eau : quelques points par seconde, appliqués par
 * petits paquets entiers (pour afficher des chiffres ronds).
 */
export class ExpositionEau {
  constructor(degatsParSeconde = REGLAGES.eau.degatsParSeconde) {
    this.degatsParSeconde = degatsParSeconde;
    this.cumul = 0;
  }

  /**
   * @param {number} dt
   * @param {boolean} dansLEau
   * @returns {number} dégâts entiers à appliquer maintenant (souvent 0)
   */
  mettreAJour(dt, dansLEau) {
    if (!dansLEau) { this.cumul = 0; return 0; }
    this.cumul += this.degatsParSeconde * dt;
    // Par paquets d'au moins 2 points, toutes les ~0,4 s : lisible sans inonder l'écran.
    if (this.cumul < 2) return 0;
    const degats = Math.floor(this.cumul);
    this.cumul -= degats;
    return degats;
  }
}

/**
 * Écrit un temps en minutes et secondes (« 1:05 »).
 * @param {number} secondes
 */
export function formaterDuree(secondes) {
  const s = Math.max(0, Math.ceil(secondes));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
