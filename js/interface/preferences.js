/**
 * preferences.js — Mémorise les choix du joueur (compteur d'images,
 * sensibilité de la souris, inversion verticale, volume, qualité,
 * difficulté) dans le
 * navigateur, grâce à « localStorage ».
 *
 * localStorage : un petit carnet que chaque site peut tenir dans le
 * navigateur de l'utilisateur ; il reste là quand on ferme la page. Rien
 * n'est envoyé sur Internet. Il peut être indisponible (navigation privée,
 * réglages stricts) : on retombe alors sur les valeurs par défaut, sans
 * erreur.
 */

import { borner } from '../outils.js';

const CLE = 'hauteMaree.preferences';

/** Limites de la sensibilité : un multiplicateur de la valeur de reglages.js. */
export const SENSIBILITE_MIN = 0.3;
export const SENSIBILITE_MAX = 3;

/** Valeurs utilisées tant que le joueur n'a rien changé. */
export const PREFERENCES_PAR_DEFAUT = Object.freeze({
  fpsVisible: true,  // compteur d'images affiché
  sensibilite: 1,    // 1 = valeur de reglages.js ; 2 = deux fois plus rapide
  inverserY: false,  // vrai : pousser la souris vers le haut fait baisser les yeux
  volume: 0.7,       // de 0 (muet) à 1 (maximum)
  musique: 0.5,      // volume de la musique, de 0 (muette) à 1
  qualite: 'haute',  // 'haute' ou 'legere' (voir qualite.js)
  difficulte: 'normal', // 'facile', 'normal' ou 'difficile' (adversaires)
});

/**
 * Remet une préférence lue dans les clous : bon type et bonnes limites.
 * Une valeur abîmée est remplacée par la valeur par défaut.
 */
function nettoyer(lu) {
  const d = PREFERENCES_PAR_DEFAUT;
  const nombre = (v, defaut, min, max) => (typeof v === 'number' && Number.isFinite(v) ? borner(v, min, max) : defaut);
  return {
    fpsVisible: typeof lu.fpsVisible === 'boolean' ? lu.fpsVisible : d.fpsVisible,
    sensibilite: nombre(lu.sensibilite, d.sensibilite, SENSIBILITE_MIN, SENSIBILITE_MAX),
    inverserY: typeof lu.inverserY === 'boolean' ? lu.inverserY : d.inverserY,
    volume: nombre(lu.volume, d.volume, 0, 1),
    musique: nombre(lu.musique, d.musique, 0, 1),
    qualite: lu.qualite === 'legere' || lu.qualite === 'haute' ? lu.qualite : d.qualite,
    difficulte: ['facile', 'normal', 'difficile'].includes(lu.difficulte) ? lu.difficulte : d.difficulte,
  };
}

/**
 * Lit les préférences enregistrées.
 * @param {Storage} [stockage] - localStorage (les tests en fournissent un faux)
 * @returns {{fpsVisible:boolean, sensibilite:number, inverserY:boolean, volume:number, qualite:'haute'|'legere', difficulte:'facile'|'normal'|'difficile'}}
 */
export function lirePreferences(stockage = globalThis.localStorage) {
  try {
    const lu = JSON.parse(stockage.getItem(CLE) || '{}');
    return nettoyer(lu && typeof lu === 'object' ? lu : {});
  } catch {
    // Données abîmées ou stockage interdit : valeurs par défaut.
    return { ...PREFERENCES_PAR_DEFAUT };
  }
}

/**
 * Enregistre les préférences. Échoue en silence si c'est impossible : ce
 * n'est qu'un confort, le jeu reste jouable.
 * @param {object} preferences
 * @param {Storage} [stockage]
 */
export function enregistrerPreferences(preferences, stockage = globalThis.localStorage) {
  try {
    stockage.setItem(CLE, JSON.stringify(preferences));
  } catch {
    /* stockage indisponible : on n'insiste pas */
  }
}
