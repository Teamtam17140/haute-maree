/**
 * qualite.js — Les réglages de qualité graphique et la finesse d'image qui
 * s'adapte toute seule.
 *
 * Deux niveaux, au choix dans l'écran de pause :
 *  - « Haute » : ombres fines, herbe jusqu'à 60 m, image fine, arbres et
 *    rochers toujours détaillés à l'écran ;
 *  - « Légère » : ombres moins fines, herbe jusqu'à 35 m, image un peu
 *    moins fine, arbres et rochers lointains (au-delà de 40 m) allégés —
 *    pour les ordinateurs modestes.
 *
 * En plus, la FINESSE D'IMAGE s'adapte : si l'ordinateur n'arrive plus à
 * suivre 60 images par seconde pendant plusieurs secondes, le jeu calcule
 * un peu moins de pixels ; dès qu'il y a de nouveau de la marge, il
 * remonte. Le joueur garde la fluidité ; l'image devient juste un peu
 * moins nette dans les moments les plus chargés.
 */

import { borner } from './outils.js';

/**
 * Les deux niveaux de qualité.
 * distanceDetail (m) : au-delà, arbres et rochers sont dessinés en version
 * allégée (comptée depuis le bord de leur zone de 24 m). En Haute :
 * jamais (Infinity) — Loïc trouvait les arbres lointains allégés moins
 * beaux. Leur ombre, elle, vient toujours de la version allégée (la
 * différence ne se voit pas).
 */
export const QUALITES = {
  haute: { nom: 'Haute', ombres: 2048, porteeHerbe: 60, finesseMax: 1.5, distanceDetail: Infinity },
  legere: { nom: 'Légère', ombres: 1024, porteeHerbe: 35, finesseMax: 1, distanceDetail: 40 },
};

/** Durée visée d'une image (60 images par seconde). */
const CIBLE_MS = 1000 / 60;

/**
 * Finesse d'image adaptative : surveille la durée des images et renvoie un
 * facteur (1 = finesse normale, 0,6 = 60 % des pixels en largeur et en
 * hauteur).
 */
export class FinesseAuto {
  /**
   * @param {object} [options]
   * @param {number} [options.minimum] - facteur le plus bas autorisé
   * @param {number} [options.periode] - secondes observées avant de décider
   */
  constructor({ minimum = 0.6, periode = 2 } = {}) {
    this.minimum = minimum;
    this.periode = periode;
    this.facteur = 1;
    this.cumul = 0;      // temps observé depuis la dernière décision (s)
    this.images = 0;     // images observées pendant ce temps
    this.lentes = 0;     // dont images trop lentes
    this.calme = 0;      // périodes de suite sans difficulté
  }

  /**
   * À appeler à chaque image, avec sa durée réelle.
   * @param {number} dureeMs - temps écoulé depuis l'image précédente (ms)
   * @returns {boolean} vrai si le facteur vient de changer
   */
  observer(dureeMs) {
    // Une très longue pause (onglet caché, fenêtre déplacée) ne compte pas.
    if (dureeMs > 250) return false;
    this.cumul += dureeMs / 1000;
    this.images += 1;
    // Une image « lente » a dépassé de plus de 10 % la durée visée.
    if (dureeMs > CIBLE_MS * 1.1) this.lentes += 1;
    if (this.cumul < this.periode) return false;

    const partLente = this.lentes / this.images;
    const avant = this.facteur;
    if (partLente > 0.25) {
      // Plus d'une image sur quatre en retard : on allège nettement.
      this.facteur = borner(this.facteur - 0.1, this.minimum, 1);
      this.calme = 0;
    } else if (partLente < 0.03) {
      // Presque aucune image en retard : après trois périodes calmes de
      // suite (6 s), on remonte doucement.
      this.calme += 1;
      if (this.calme >= 3) {
        this.facteur = borner(this.facteur + 0.05, this.minimum, 1);
        this.calme = 0;
      }
    } else {
      this.calme = 0;
    }
    this.cumul = 0;
    this.images = 0;
    this.lentes = 0;
    return this.facteur !== avant;
  }
}

/**
 * Finesse d'image (nombre de pixels calculés par pixel d'écran), selon la
 * fenêtre, l'écran, la qualité et le facteur adaptatif.
 * Plafond : ~2,1 millions de pixels calculés (un plein écran 1920×1080).
 *
 * @param {number} largeur - fenêtre (pixels)
 * @param {number} hauteur
 * @param {number} densiteEcran - window.devicePixelRatio
 * @param {'haute'|'legere'} qualite
 * @param {number} facteur - finesse adaptative (FinesseAuto)
 */
export function finesseImage(largeur, hauteur, densiteEcran, qualite, facteur) {
  const plafond = Math.sqrt(2_100_000 / (largeur * hauteur));
  const base = Math.min(densiteEcran || 1, QUALITES[qualite].finesseMax, plafond);
  return Math.max(0.5, base * facteur);
}
