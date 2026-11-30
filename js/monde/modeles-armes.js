/**
 * modeles-armes.js — L'apparence des trois lanceurs d'eau (créations
 * originales), en style cartoon arrondi : corps en plastique crème,
 * réservoir d'eau bleu, buse orange, et un anneau de la couleur de la
 * rareté (gris, vert, bleu, violet).
 *
 * Repère : la buse pointe vers -y (dans le prolongement du bras du
 * personnage), le dessus de l'arme est vers -z. Un point « bout » marque
 * la sortie du jet (pour l'éclair d'eau et la traînée).
 */

import * as THREE from 'three';
import { REGLAGES } from '../reglages.js';
import { fusionner, materiauLisse } from './geometrie.js';

const CREME = '#f5f0e6';
const EAU = '#4fc3f7';
const BUSE = '#ffb347';
const SOMBRE = '#3a3f4a';
const METAL = '#b8c2cc';

/** Morceaux de chaque arme ; « bout » = position de la sortie du jet. */
const PLANS = {
  clapotis: (rarete) => ({
    bout: -0.42,
    morceaux: [
      { forme: new THREE.CapsuleGeometry(0.06, 0.24, 4, 12), couleur: CREME, position: [0, -0.14, 0] },
      { forme: new THREE.CylinderGeometry(0.026, 0.032, 0.1, 10), couleur: BUSE, position: [0, -0.37, 0] },
      { forme: new THREE.SphereGeometry(0.075, 14, 10), couleur: EAU, position: [0, -0.1, -0.085] },
      { forme: new THREE.CapsuleGeometry(0.03, 0.08, 4, 8).rotateX(0.35), couleur: SOMBRE, position: [0, -0.02, 0.08] },
      { forme: new THREE.TorusGeometry(0.064, 0.016, 6, 16).rotateX(Math.PI / 2), couleur: rarete, position: [0, -0.24, 0] },
    ],
  }),
  bourrasque: (rarete) => ({
    bout: -0.62,
    morceaux: [
      { forme: new THREE.CapsuleGeometry(0.085, 0.36, 4, 14), couleur: CREME, position: [0, -0.2, 0] },
      { forme: new THREE.CylinderGeometry(0.13, 0.07, 0.16, 16, 1, true), couleur: BUSE, position: [0, -0.54, 0] },
      { forme: new THREE.SphereGeometry(0.07, 12, 10), couleur: EAU, position: [0.1, -0.12, -0.06] },
      { forme: new THREE.SphereGeometry(0.07, 12, 10), couleur: EAU, position: [-0.1, -0.12, -0.06] },
      { forme: new THREE.CylinderGeometry(0.1, 0.1, 0.1, 14), couleur: SOMBRE, position: [0, -0.36, 0] },
      { forme: new THREE.CapsuleGeometry(0.032, 0.09, 4, 8).rotateX(0.35), couleur: SOMBRE, position: [0, 0, 0.1] },
      { forme: new THREE.TorusGeometry(0.088, 0.018, 6, 18).rotateX(Math.PI / 2), couleur: rarete, position: [0, -0.06, 0] },
    ],
  }),
  harpon: (rarete) => ({
    bout: -0.98,
    morceaux: [
      { forme: new THREE.CylinderGeometry(0.045, 0.05, 0.95, 14), couleur: CREME, position: [0, -0.32, 0] },
      { forme: new THREE.ConeGeometry(0.045, 0.18, 10).rotateX(Math.PI), couleur: METAL, position: [0, -0.89, 0] },
      { forme: new THREE.CylinderGeometry(0.03, 0.03, 0.26, 10), couleur: SOMBRE, position: [0, -0.3, -0.08] },
      { forme: new THREE.SphereGeometry(0.06, 12, 10), couleur: EAU, position: [0, -0.05, -0.06] },
      { forme: new THREE.CapsuleGeometry(0.05, 0.16, 4, 10), couleur: SOMBRE, position: [0, 0.18, 0.02] },
      { forme: new THREE.TorusGeometry(0.052, 0.016, 6, 16).rotateX(Math.PI / 2), couleur: rarete, position: [0, -0.55, 0] },
      { forme: new THREE.TorusGeometry(0.052, 0.016, 6, 16).rotateX(Math.PI / 2), couleur: rarete, position: [0, -0.62, 0] },
    ],
  }),
};

/** Formes déjà fabriquées (une par arme et par rareté), réutilisées. */
const formes = new Map();
const materiau = materiauLisse();

/**
 * Fabrique le modèle d'une arme.
 * @param {'clapotis'|'bourrasque'|'harpon'} type
 * @param {'commun'|'peuCommun'|'rare'|'epique'} rarete
 * @returns {THREE.Group} avec une propriété userData.bout (Object3D à la sortie du jet)
 */
export function creerModeleArme(type, rarete) {
  const cle = `${type}:${rarete}`;
  if (!formes.has(cle)) {
    const plan = PLANS[type](REGLAGES.raretes[rarete].couleur);
    formes.set(cle, { forme: fusionner(plan.morceaux), bout: plan.bout });
  }
  const { forme, bout: positionBout } = formes.get(cle);
  const groupe = new THREE.Group();
  const maillage = new THREE.Mesh(forme, materiau);
  // Pas d'ombre : l'arme est petite, son ombre se confond avec celle du
  // personnage, et elle coûterait un dessin de plus à chaque image.
  groupe.add(maillage);
  const bout = new THREE.Object3D();
  bout.position.set(0, positionBout, 0);
  groupe.add(bout);
  groupe.userData.bout = bout;
  return groupe;
}
