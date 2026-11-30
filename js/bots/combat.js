/**
 * combat.js — Les calculs du combat des bots : voir, choisir sa cible,
 * viser (avec une erreur volontaire), et savoir si un jet touche un
 * personnage.
 *
 * Ce fichier ne fait que des calculs (rien n'est dessiné) : chaque règle est
 * vérifiée dans tests/combat-bots.test.js.
 *
 * Un « personnage », ici, c'est le joueur ou un bot : un objet qui a un
 * corps (classe Joueur : position, vitesse…), un nom, et une méthode
 * recevoir(degats, auteur, tete) pour encaisser un jet.
 */

import { REGLAGES } from '../reglages.js';
import { lancerRayon, rayonTerrain, rayonCylindre } from '../collisions.js';
import { ecarter } from '../armes.js';

/** Volume d'un personnage pour les tirs (un peu plus large que pour les collisions). */
export const RAYON_CIBLE = 0.45;
export const HAUTEUR_CIBLE = 1.85;
/** Au-dessus de cette hauteur (depuis les pieds), c'est la tête : × 1,5. */
export const DEBUT_TETE = 1.42;

/** Les yeux d'un personnage (point de départ du regard et des tirs). */
export function yeux(corps) {
  return { x: corps.position.x, y: corps.position.y + 1.55, z: corps.position.z };
}

/**
 * Point visé sur un personnage : la poitrine, ou la tête.
 * @param {import('../joueur.js').Joueur} corps
 * @param {boolean} tete
 */
export function pointVise(corps, tete) {
  const p = corps.position;
  return { x: p.x, y: p.y + (tete ? 1.62 : 1.15), z: p.z };
}

/** Vrai si rien (décor, colline) ne se trouve entre a et b. */
export function vueDegagee(monde, a, b) {
  const v = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const d = Math.hypot(v.x, v.y, v.z);
  if (d < 0.1) return true;
  const sens = { x: v.x / d, y: v.y / d, z: v.z / d };
  if (lancerRayon(monde, a, sens, d - 0.3)) return false;
  return rayonTerrain(monde.terrain, a, sens, d - 0.3) === null;
}

/**
 * Vrai si « observateur » voit le personnage « cible » : assez près, devant
 * lui (pas dans son dos), et rien entre eux. Une cible déjà repérée est
 * suivie même si elle passe sur le côté (« sansChamp »).
 *
 * @param {import('../collisions.js').Monde} monde
 * @param {import('../joueur.js').Joueur} observateur - corps qui regarde
 * @param {number} lacet - direction de son regard
 * @param {import('../joueur.js').Joueur} cible - corps regardé
 * @param {number} vue - distance maximale (m)
 * @param {boolean} [sansChamp] - ignorer l'angle de vision
 */
export function voit(monde, observateur, lacet, cible, vue, sansChamp = false) {
  const o = yeux(observateur);
  const c = pointVise(cible, false);
  const dx = c.x - o.x, dz = c.z - o.z;
  const d = Math.hypot(dx, dz);
  if (d > vue) return false;
  if (!sansChamp && d > 2) {
    // Angle entre le regard (-sin, -cos) et la direction de la cible.
    const cosAngle = (-Math.sin(lacet) * dx - Math.cos(lacet) * dz) / d;
    if (cosAngle < Math.cos((REGLAGES.bots.combat.champVision / 2) * Math.PI / 180)) return false;
  }
  // La tête OU la poitrine visible suffit (quelqu'un caché derrière un muret).
  return vueDegagee(monde, o, c) || vueDegagee(monde, o, pointVise(cible, true));
}

/**
 * La cible la plus proche parmi les personnages visibles, ou null.
 * @param {object} moi - le bot (corps, lacet)
 * @param {object[]} personnages - tous les personnages encore en jeu
 * @param {import('../collisions.js').Monde} monde
 * @param {number} vue - distance de vue (m)
 */
export function choisirCible(moi, personnages, monde, vue) {
  let meilleure = null, distanceMin = Infinity;
  const p = moi.corps.position;
  for (const autre of personnages) {
    if (autre === moi || autre.elimine) continue;
    const q = autre.corps.position;
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    if (d >= distanceMin || d > vue) continue;
    if (voit(monde, moi.corps, moi.lacet, autre.corps, vue)) { distanceMin = d; meilleure = autre; }
  }
  return meilleure;
}

/**
 * Erreur de visée actuelle (degrés) : celle de la difficulté, réduite de
 * moitié après « concentration » secondes passées à viser la même cible,
 * et jusqu'au quart au bout d'un long moment.
 * @param {number} erreurDepart - degrés
 * @param {number} tempsVisee - secondes passées à viser cette cible
 */
export function erreurVisee(erreurDepart, tempsVisee) {
  const c = REGLAGES.bots.combat.concentration;
  return erreurDepart * (0.25 + 0.75 * Math.pow(0.5, (tempsVisee / c) * 1.58));
}

/**
 * Direction de tir d'un bot vers un point : la direction exacte, écartée
 * au hasard de « erreur » degrés au plus (comme une main qui tremble).
 * @returns {{x:number, y:number, z:number}} longueur 1
 */
export function directionVisee(depuis, vers, erreur, aleatoire) {
  const v = { x: vers.x - depuis.x, y: vers.y - depuis.y, z: vers.z - depuis.z };
  const d = Math.hypot(v.x, v.y, v.z) || 1;
  return ecarter({ x: v.x / d, y: v.y / d, z: v.z / d }, erreur, aleatoire);
}

/**
 * Premier personnage touché par un rayon (avant « distanceMax »), ou null.
 * @param {object[]} personnages
 * @param {object} tireur - exclu (on ne se tire pas dessus)
 * @returns {null | {personnage: object, distance: number, point: {x:number,y:number,z:number}, tete: boolean}}
 */
export function personnageTouche(personnages, tireur, origine, direction, distanceMax) {
  let meilleur = null, distanceMin = distanceMax;
  for (const p of personnages) {
    if (p === tireur || p.elimine) continue;
    const pos = p.corps.position;
    const t = rayonCylindre({ x: pos.x, z: pos.z, rayon: RAYON_CIBLE, base: pos.y, sommet: pos.y + HAUTEUR_CIBLE }, origine, direction);
    if (t !== null && t < distanceMin) { distanceMin = t; meilleur = p; }
  }
  if (!meilleur) return null;
  const point = { x: origine.x + direction.x * distanceMin, y: origine.y + direction.y * distanceMin, z: origine.z + direction.z * distanceMin };
  return { personnage: meilleur, distance: distanceMin, point, tete: point.y >= meilleur.corps.position.y + DEBUT_TETE };
}
