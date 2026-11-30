/**
 * maisons.js — Les maisons des deux hameaux : on peut y entrer et en sortir
 * par une porte (sans battant), elles ont des fenêtres, un plafond et un
 * toit à deux pentes.
 *
 * Collisions : chaque maison est faite de boîtes tournées (plancher, murs,
 * linteau au-dessus de la porte, plafond).
 *
 * Dessin : le corps (plancher, murs, fenêtres, cadre de porte) est une
 * seule forme fusionnée ; le toit et le plafond en forment une seconde,
 * avec son propre matériau, pour pouvoir devenir transparents quand le
 * joueur est à l'intérieur (sinon on ne verrait que le toit).
 */

import * as THREE from 'three';
import { MAISONS } from './plan-ile.js';
import { fusionner, materiauLisse } from './geometrie.js';
import { creerBoite } from '../collisions.js';
import { melanger } from '../outils.js';

/** Dimensions communes (m). */
export const DIMENSIONS_MAISON = {
  epaisseurMur: 0.22,
  hauteurInterieure: 2.9,  // du plancher au plafond
  largeurPorte: 1.6,       // le personnage fait 0,8 m de large : passage facile
  hauteurPorte: 2.25,      // le personnage fait 1,8 m de haut
  hauteurPlancher: 0.15,   // marche à l'entrée (franchie sans sauter)
  hauteurToit: 1.7,        // du plafond au faîte
};

const COULEURS = {
  plancher: '#b98a5a',
  cadre: '#7a5136',
  vitre: '#9fd3f0',
  bordVitre: '#ffffff',
  soubassement: '#c9b79a',
  seuil: '#a89f94',
  plafond: '#e8d9bf',
  cheminee: '#8d6e63',
};

/**
 * Liste des boîtes d'une maison, dans son repère local (centre de la
 * maison, porte vers +z). Chaque entrée : [x, z, largeur, profondeur, base, sommet, surface].
 * @param {import('./plan-ile.js').PlanMaison} m
 * @param {number} sol - altitude du terrain aplani
 */
export function boitesLocales(m, sol) {
  const { epaisseurMur: e, hauteurInterieure: H, largeurPorte: P, hauteurPorte: hp, hauteurPlancher } = DIMENSIONS_MAISON;
  const W = m.largeur;
  const D = m.profondeur;
  const plancher = sol + hauteurPlancher;
  const basMur = sol - 0.2;
  const hautMur = plancher + H;
  const facade = D / 2 - e / 2;
  const largeurPan = W / 2 - P / 2; // largeur de façade de chaque côté de la porte
  return [
    [0, 0, W, D, sol - 0.8, plancher, 'bois'],                              // plancher
    [0, D / 2 + 0.3, P + 0.4, 0.6, sol - 0.5, plancher, 'rocher'],           // seuil de pierre
    [0, -D / 2 + e / 2, W, e, basMur, hautMur],                              // mur du fond
    [-W / 2 + e / 2, 0, e, D, basMur, hautMur],                              // mur gauche
    [W / 2 - e / 2, 0, e, D, basMur, hautMur],                               // mur droit
    [-(W / 2 + P / 2) / 2, facade, largeurPan, e, basMur, hautMur],          // façade, à gauche de la porte
    [(W / 2 + P / 2) / 2, facade, largeurPan, e, basMur, hautMur],           // façade, à droite de la porte
    [0, facade, P, e, plancher + hp, hautMur],                               // linteau au-dessus de la porte
    [0, 0, W, D, hautMur, hautMur + 0.2, 'bois'],                            // plafond (et dessus du toit)
  ];
}

/** Convertit un point du repère d'une maison vers le monde. */
function versMonde(m, lx, lz) {
  const c = Math.cos(m.angle), s = Math.sin(m.angle);
  return { x: m.x + lx * c + lz * s, z: m.z - lx * s + lz * c };
}

/**
 * Boîtes de collision d'une maison, placées dans le monde.
 * @param {import('./plan-ile.js').PlanMaison} m
 * @param {number} sol - altitude du terrain aplani
 * @returns {import('../collisions.js').Boite[]}
 */
export function boitesMaison(m, sol) {
  return boitesLocales(m, sol).map(([lx, lz, largeur, profondeur, base, sommet, surface]) => creerBoite({
    ...versMonde(m, lx, lz), largeur, profondeur, angle: m.angle, base, sommet, surface: surface || 'bois',
  }));
}

/** Une fenêtre (cadre blanc + vitre) posée contre un mur, des deux côtés. */
function fenetre(morceaux, x, y, z, rotationY, epaisseurMur) {
  for (const cote of [1, -1]) {
    const decalage = cote * (epaisseurMur / 2 + 0.02);
    const dx = Math.sin(rotationY) * decalage;
    const dz = Math.cos(rotationY) * decalage;
    morceaux.push({ forme: new THREE.BoxGeometry(1.15, 0.95, 0.04), couleur: COULEURS.bordVitre, position: [x + dx, y, z + dz], rotation: [0, rotationY, 0] });
    morceaux.push({ forme: new THREE.BoxGeometry(0.95, 0.75, 0.06), couleur: COULEURS.vitre, position: [x + dx * 1.3, y, z + dz * 1.3], rotation: [0, rotationY, 0] });
  }
}

/**
 * Forme du corps d'une maison (repère local, sol de la maison à y = 0).
 * @param {import('./plan-ile.js').PlanMaison} m
 */
function formeCorps(m) {
  const { epaisseurMur: e, hauteurPlancher, hauteurPorte: hp, largeurPorte: P } = DIMENSIONS_MAISON;
  const morceaux = [];
  // Murs, plancher et seuil : les mêmes boîtes que les collisions.
  for (const [x, z, larg, prof, base, sommet, surface] of boitesLocales(m, 0)) {
    if (surface === 'bois' && base > 0) continue; // le plafond est dessiné avec le toit
    const couleur = surface === 'bois' ? COULEURS.plancher : surface === 'rocher' ? COULEURS.seuil : m.murs;
    morceaux.push({ forme: new THREE.BoxGeometry(larg, sommet - base, prof), couleur, position: [x, (base + sommet) / 2, z] });
  }
  // Soubassement plus foncé au bas des murs, à l'extérieur (interrompu devant la porte).
  const W = m.largeur, D = m.profondeur;
  const bande = (larg, prof, x, z) => morceaux.push({ forme: new THREE.BoxGeometry(larg, 0.5, prof), couleur: COULEURS.soubassement, position: [x, 0, z] });
  bande(W + 0.16, 0.08, 0, -D / 2 - 0.04);
  bande(0.08, D + 0.16, -W / 2 - 0.04, 0);
  bande(0.08, D + 0.16, W / 2 + 0.04, 0);
  const pan = W / 2 - P / 2 - 0.2; // s'arrête avant le seuil
  bande(pan, 0.08, -(W / 2 + 0.08 - pan / 2), D / 2 + 0.04);
  bande(pan, 0.08, W / 2 + 0.08 - pan / 2, D / 2 + 0.04);
  // Cadre de la porte.
  const yPorte = hauteurPlancher + hp / 2;
  for (const cote of [-1, 1]) {
    morceaux.push({ forme: new THREE.BoxGeometry(0.12, hp, e + 0.08), couleur: COULEURS.cadre, position: [cote * (P / 2 + 0.06), yPorte, D / 2 - e / 2] });
  }
  morceaux.push({ forme: new THREE.BoxGeometry(P + 0.36, 0.14, e + 0.08), couleur: COULEURS.cadre, position: [0, hauteurPlancher + hp + 0.07, D / 2 - e / 2] });
  // Fenêtres : une sur chaque côté, deux au fond, une de chaque côté de la porte.
  const yFenetre = hauteurPlancher + 1.45;
  fenetre(morceaux, -W / 2 + e / 2, yFenetre, 0, Math.PI / 2, e);
  fenetre(morceaux, W / 2 - e / 2, yFenetre, 0, Math.PI / 2, e);
  fenetre(morceaux, -W / 4, yFenetre, -D / 2 + e / 2, 0, e);
  fenetre(morceaux, W / 4, yFenetre, -D / 2 + e / 2, 0, e);
  if (W / 2 - P / 2 > 1.6) {
    fenetre(morceaux, -(W / 2 + P / 2) / 2, yFenetre, D / 2 - e / 2, 0, e);
    fenetre(morceaux, (W / 2 + P / 2) / 2, yFenetre, D / 2 - e / 2, 0, e);
  }
  return fusionner(morceaux);
}

/**
 * Forme du toit d'une maison (plafond + deux pans + pignons + cheminée).
 * @param {import('./plan-ile.js').PlanMaison} m
 */
function formeToit(m) {
  const { hauteurInterieure: H, hauteurPlancher, hauteurToit: R, epaisseurMur: e } = DIMENSIONS_MAISON;
  const W = m.largeur, D = m.profondeur;
  const debord = 0.35;
  const bas = hauteurPlancher + H + 0.2; // dessus du plafond
  const morceaux = [];
  morceaux.push({ forme: new THREE.BoxGeometry(W, 0.2, D), couleur: COULEURS.plafond, position: [0, bas - 0.1, 0] });
  // Deux pans inclinés, du bord jusqu'au faîte.
  const demi = D / 2 + debord;
  const longueur = Math.hypot(demi, R);
  const pente = Math.atan2(R, demi);
  for (const cote of [1, -1]) {
    morceaux.push({
      forme: new THREE.BoxGeometry(W + 2 * debord, 0.16, longueur),
      couleur: m.toit,
      position: [0, bas + R / 2, (cote * demi) / 2],
      rotation: [cote * pente, 0, 0],
    });
  }
  // Pignons : les triangles de mur sous le toit, aux deux bouts.
  const triangle = new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, R)]);
  const pignon = new THREE.ExtrudeGeometry(triangle, { depth: e, bevelEnabled: false });
  pignon.translate(0, 0, -e / 2).rotateY(Math.PI / 2);
  for (const cote of [1, -1]) {
    morceaux.push({ forme: pignon, couleur: m.murs, position: [cote * (W / 2 - e / 2), bas, 0] });
  }
  // Faîtage arrondi (un demi-rondin le long du sommet) : adoucit l'arête du toit.
  morceaux.push({
    forme: new THREE.CylinderGeometry(0.14, 0.14, W + 2 * debord + 0.04, 12).rotateZ(Math.PI / 2),
    couleur: m.toit, position: [0, bas + R + 0.04, 0],
  });
  morceaux.push({ forme: new THREE.BoxGeometry(0.5, 1.3, 0.5), couleur: COULEURS.cheminee, position: [W / 4, bas + R * 0.75, -D / 5] });
  morceaux.push({ forme: new THREE.BoxGeometry(0.62, 0.1, 0.62), couleur: '#6d5248', position: [W / 4, bas + R * 0.75 + 0.67, -D / 5] });
  return fusionner(morceaux);
}

/**
 * Crée toutes les maisons : boîtes de collision et dessin.
 * @param {import('./ile.js').Terrain} terrain
 * @returns {{boites: import('../collisions.js').Boite[], objet: THREE.Group, animer: (pieds:{x:number,y:number,z:number}, dt:number) => void}}
 */
export function creerMaisons(terrain) {
  const groupe = new THREE.Group();
  const materiauCorps = materiauLisse();
  const boites = [];
  const maisons = [];

  for (const m of MAISONS) {
    const sol = terrain.hauteur(m.x, m.z);
    boites.push(...boitesMaison(m, sol));

    const corps = new THREE.Mesh(formeCorps(m), materiauCorps);
    const toit = new THREE.Mesh(formeToit(m), materiauLisse()); // matériau propre : il s'efface seul
    for (const objet of [corps, toit]) {
      objet.position.set(m.x, sol, m.z);
      objet.rotation.y = m.angle;
      objet.castShadow = true;     // la maison projette son ombre…
      objet.receiveShadow = true;  // … et reçoit celle des arbres
      groupe.add(objet);
    }
    maisons.push({ plan: m, sol, toit, opacite: 1 });
  }

  return {
    boites,
    objet: groupe,
    /**
     * Efface en douceur le toit de la maison où se trouve le joueur.
     * @param {{x:number,y:number,z:number}} pieds
     * @param {number} dt
     */
    animer(pieds, dt) {
      for (const maison of maisons) {
        const m = maison.plan;
        const dx = pieds.x - m.x, dz = pieds.z - m.z;
        const lx = dx * Math.cos(m.angle) - dz * Math.sin(m.angle);
        const lz = dx * Math.sin(m.angle) + dz * Math.cos(m.angle);
        const dedans = Math.abs(lx) < m.largeur / 2 && Math.abs(lz) < m.profondeur / 2
          && pieds.y < maison.sol + DIMENSIONS_MAISON.hauteurInterieure;
        const voulue = dedans ? 0.12 : 1;
        if (maison.opacite === voulue) continue;
        maison.opacite = Math.abs(voulue - maison.opacite) < 0.02 ? voulue : melanger(maison.opacite, voulue, 1 - Math.exp(-dt * 10));
        const materiau = maison.toit.material;
        const transparent = maison.opacite < 1;
        // Toit effacé : il ne doit plus plonger l'intérieur dans l'ombre.
        maison.toit.castShadow = maison.opacite > 0.5;
        if (materiau.transparent !== transparent) {
          materiau.transparent = transparent;
          materiau.depthWrite = !transparent;
          materiau.needsUpdate = true;
        }
        materiau.opacity = maison.opacite;
      }
    },
  };
}
