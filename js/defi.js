/**
 * defi.js — Le « défi du jour » : jouer « ensemble » sans serveur.
 *
 * Un défi est un simple numéro, écrit « MAREE-334 ». Ce numéro sert de
 * graine (point de départ) au hasard de la partie : pour un même défi,
 * tout le monde a exactement le même départ — même île (elle l'est
 * toujours), mêmes bots aux mêmes places et avec les mêmes caractères,
 * même point d'atterrissage, difficulté Normal. Ensuite, les bots
 * réagissent à ce que fait chacun : les parties divergent, et l'on
 * compare les résultats.
 *
 * Chaque jour a son défi (numéroté depuis le 1er janvier 2026) ; on peut
 * aussi taper le code d'un défi reçu d'un ami.
 *
 * Fonctions pures, vérifiées par tests/defi.test.js.
 */

import { creerAleatoire } from './outils.js';
import { validerAtterrissage } from './interface/carte-atterrissage.js';
import { formaterDuree } from './maree.js';
import { texteRang } from './interface/records.js';

const PREFIXE = 'MAREE';
/** Premier jour des défis (défi n° 1). */
const ORIGINE = { annee: 2026, mois: 0, jour: 1 };

/**
 * Numéro du défi du jour (même numéro pour tout le monde le même jour,
 * selon la date du calendrier de l'ordinateur).
 * @param {Date} [date]
 */
export function numeroDuJour(date = new Date()) {
  const jour = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const debut = Date.UTC(ORIGINE.annee, ORIGINE.mois, ORIGINE.jour);
  return Math.max(1, Math.round((jour - debut) / 86_400_000) + 1);
}

/** Code affiché d'un défi : « MAREE-334 ». */
export function codeDefi(numero) {
  return `${PREFIXE}-${numero}`;
}

/**
 * Lit un code tapé par le joueur : « MAREE-334 », « maree 334 », « 334 »…
 * @param {string} texte
 * @returns {number|null} le numéro, ou null si le code n'est pas valable
 */
export function lireCode(texte) {
  const m = String(texte).trim().toUpperCase().match(/^(?:MAREE)?[\s-]*(\d{1,5})$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 ? n : null;
}

/** Graine du hasard d'un défi (différente pour chaque numéro). */
export function graineDuDefi(numero) {
  return (numero * 7919 + 104729) >>> 0;
}

/**
 * Point d'atterrissage d'un défi : un endroit au sec de l'île, toujours le
 * même pour ce défi.
 * @param {import('./monde/ile.js').Terrain} terrain
 * @param {number} numero
 */
export function pointDuDefi(terrain, numero) {
  const hasard = creerAleatoire(graineDuDefi(numero) + 1);
  for (let essai = 0; essai < 200; essai++) {
    const x = (hasard() * 2 - 1) * 70, z = (hasard() * 2 - 1) * 70;
    const h = terrain.hauteur(x, z);
    if (h < 1.5 || h > 15) continue; // ni sur la plage mouillée, ni tout en haut
    const point = validerAtterrissage(terrain, x, z);
    if (point) return point;
  }
  return { x: 0, z: 57 }; // (n'arrive pas en pratique)
}

/**
 * Compare deux résultats : le meilleur rang d'abord, puis le plus
 * d'éliminations, puis la plus longue survie.
 * @returns {boolean} vrai si a est meilleur que b
 */
export function meilleurQue(a, b) {
  if (!b) return true;
  if (a.rang !== b.rang) return a.rang < b.rang;
  if (a.eliminations !== b.eliminations) return a.eliminations > b.eliminations;
  return a.temps > b.temps;
}

/**
 * Le résultat en une phrase, prête à envoyer à un ami.
 * @param {number} numero
 * @param {{rang:number, total:number, eliminations:number, temps:number}} r
 * @param {string} adresse - adresse du jeu en ligne
 */
export function texteResultat(numero, r, adresse) {
  const elim = `${r.eliminations} élimination${r.eliminations > 1 ? 's' : ''}`;
  return `Haute Marée, défi ${codeDefi(numero)} : ${texteRang(r.rang)} sur ${r.total}, ${elim}, ${formaterDuree(r.temps)} de survie. À toi de faire mieux : ${adresse}`;
}
