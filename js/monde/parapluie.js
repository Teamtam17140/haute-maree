/**
 * parapluie.js — Le parapluie de la descente du début de partie (création
 * originale) : un dôme à huit rayures (couleur du personnage et blanc), un
 * petit bouton au sommet, un manche à poignée recourbée.
 *
 * Tout est fusionné en une seule forme (un seul dessin par parapluie).
 * Repère : les pieds du personnage sont en 0 ; ses mains, bras levés,
 * arrivent vers 2 m ; le dôme est au-dessus.
 */

import * as THREE from 'three';
import { fusionner, materiauLisse } from './geometrie.js';

const MATERIAU = materiauLisse({ side: THREE.DoubleSide }); // le dessous du dôme se voit aussi
const HAUT_MANCHE = 2.0;  // les mains
const BAS_DOME = 3.05;    // bord du dôme

/**
 * Forme d'un parapluie aux couleurs données.
 * @param {string} couleur - couleur des rayures
 */
export function formeParapluie(couleur) {
  const morceaux = [];
  // Dôme : huit quartiers alternés.
  for (let k = 0; k < 8; k++) {
    morceaux.push({
      forme: new THREE.SphereGeometry(1.35, 4, 6, (k / 8) * Math.PI * 2, Math.PI / 4, 0, 1.05),
      couleur: k % 2 ? '#ffffff' : couleur,
      echelle: [1, 0.62, 1],
      position: [0, BAS_DOME - 0.62 * 1.35 * Math.cos(1.05), 0],
    });
  }
  morceaux.push(
    { forme: new THREE.SphereGeometry(0.07, 8, 6), couleur: '#3b2a24', position: [0, BAS_DOME + 0.62 * 1.35 * (1 - Math.cos(1.05)) + 0.04, 0] },
    // Manche, du bouton du dôme jusqu'aux mains, puis la poignée recourbée.
    { forme: new THREE.CylinderGeometry(0.03, 0.03, 1.5, 8), couleur: '#3b2a24', position: [0, HAUT_MANCHE + 0.75, 0] },
    { forme: new THREE.TorusGeometry(0.09, 0.03, 6, 10, Math.PI), couleur: '#3b2a24', position: [0.09, HAUT_MANCHE, 0], rotation: [0, 0, Math.PI] },
  );
  return fusionner(morceaux);
}

/**
 * Crée un parapluie, caché tant qu'on ne s'en sert pas.
 * @param {string} couleur
 * @returns {THREE.Mesh}
 */
export function creerParapluie(couleur) {
  const parapluie = new THREE.Mesh(formeParapluie(couleur), MATERIAU);
  parapluie.castShadow = true;
  parapluie.visible = false;
  return parapluie;
}
