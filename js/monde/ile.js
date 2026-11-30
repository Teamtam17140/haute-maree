/**
 * ile.js — Le relief de l'île : sa forme, sa hauteur en tout point, et son
 * dessin en 3D.
 *
 * Principe : on mesure l'altitude du terrain sur une grille régulière (un
 * point tous les 2 m). Entre ces points, le sol est fait de triangles ;
 * l'éclairage est « lissé » pour qu'on ne voie pas leurs arêtes.
 *
 * Point important : le dessin et les collisions utilisent EXACTEMENT les
 * mêmes triangles. Le personnage ne peut donc ni flotter au-dessus du sol
 * qu'on voit, ni s'y enfoncer.
 */

import * as THREE from 'three';
import { REGLAGES } from '../reglages.js';
import { transitionDouce, bruit } from '../outils.js';
import { creerTextureGrain } from './textures.js';
import { MAISONS, rayonPlat, RACCORD_PLAT } from './plan-ile.js';

/**
 * Altitude « naturelle » de l'île en un point, calculée par une formule,
 * avant l'aplanissement des terrains des maisons.
 * C'est elle qui dessine les plages, les collines et le fond marin.
 *
 * @param {number} x - position est-ouest (m)
 * @param {number} z - position nord-sud (m)
 * @returns {number} altitude (m) ; 0 = niveau de la mer
 */
export function altitudeNaturelle(x, z) {
  const { rayon } = REGLAGES.ile;

  // Le contour de l'île n'est pas un cercle parfait : il ondule selon
  // l'angle, ce qui crée des caps et des criques.
  const angle = Math.atan2(z, x);
  const rayonLocal = rayon * (1 + 0.09 * Math.sin(3 * angle) + 0.05 * Math.sin(5 * angle + 1.3));
  const d = Math.hypot(x, z) / rayonLocal; // 0 au centre, 1 au bord

  // Socle : une grande galette dont le bord descend doucement sous l'eau
  // (les plages), puis plonge vers le fond marin au large.
  let h = -0.8 + 3.2 * transitionDouce(0, 0.4, 1 - d) - 8 * transitionDouce(1, 1.4, d);

  // Les reliefs ne s'élèvent qu'à l'intérieur, pour laisser les plages plates.
  const interieur = 1 - transitionDouce(0.6, 0.95, d);

  // Collines : des « bosses » arrondies (courbes en cloche).
  // [position x, position z, hauteur, largeur]
  const collines = [
    [6, -10, 20, 21],   // le sommet de l'île (refuge final de la marée)
    [-34, 16, 10, 15],
    [30, 30, 7, 13],
    [-8, 42, 5, 11],
    [40, -30, 6, 12],
  ];
  for (const [cx, cz, hauteur, largeur] of collines) {
    const dist2 = (x - cx) ** 2 + (z - cz) ** 2;
    h += interieur * hauteur * Math.exp(-dist2 / (largeur * largeur));
  }

  // Petites ondulations pour que le sol ne soit jamais parfaitement lisse.
  h += interieur * (0.6 * Math.sin(x * 0.15) * Math.cos(z * 0.13) + 0.3 * Math.sin(x * 0.31 + z * 0.27));
  return h;
}

/**
 * Altitude des terrains de maisons : toutes les maisons d'un même village
 * sont aplanies à la même altitude (la moyenne de leurs sols naturels).
 * Ainsi, quand deux terrains voisins se chevauchent, ils se raccordent
 * sans marche.
 */
const ALTITUDE_VILLAGE = [0, 1].map((v) => {
  const maisons = MAISONS.filter((m) => m.village === v);
  return maisons.reduce((somme, m) => somme + altitudeNaturelle(m.x, m.z), 0) / maisons.length;
});
const TERRAINS_MAISONS = MAISONS.map((m) => ({
  x: m.x, z: m.z, rayon: rayonPlat(m), altitude: ALTITUDE_VILLAGE[m.village],
}));

/**
 * Altitude finale de l'île : le relief naturel, aplani sous les maisons
 * (comme un terrassement) avec un raccord en pente douce tout autour.
 * Le jeu ne l'utilise que pour remplir la grille (voir classe Terrain).
 *
 * @param {number} x
 * @param {number} z
 * @returns {number} altitude (m)
 */
export function altitudeIle(x, z) {
  const h = altitudeNaturelle(x, z);
  // On cherche le terrain de maison qui « tire » le plus fort sur ce point
  // (deux raccords voisins peuvent se chevaucher : seul le plus proche compte,
  // sinon il déformerait le terrain plat de l'autre maison).
  let meilleur = null;
  let poidsMax = 0;
  for (const t of TERRAINS_MAISONS) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d > t.rayon + RACCORD_PLAT) continue;
    // 1 sur le terrain de la maison, 0 au-delà du raccord, en douceur entre les deux.
    const poids = 1 - transitionDouce(t.rayon, t.rayon + RACCORD_PLAT, d);
    if (poids > poidsMax) { poidsMax = poids; meilleur = t; }
  }
  return meilleur ? h + (meilleur.altitude - h) * poidsMax : h;
}

/**
 * Le terrain tel que le jeu le connaît : une grille d'altitudes, découpée
 * en triangles. Sert aux collisions (hauteur du sol, pente) et au dessin.
 */
export class Terrain {
  /**
   * @param {object} [options]
   * @param {number} [options.etendue] - la grille couvre de -etendue à +etendue (m)
   * @param {number} [options.pas] - écart entre deux points de la grille (m)
   * @param {(x:number, z:number) => number} [options.altitude] - formule du relief
   *        (les tests en fournissent d'autres : sol plat, pente raide…)
   */
  constructor({ etendue = REGLAGES.ile.etendue, pas = REGLAGES.ile.pasGrille, altitude = altitudeIle } = {}) {
    this.etendue = etendue;
    this.pas = pas;
    this.cases = Math.round((2 * etendue) / pas); // nombre de cases par côté
    this.points = this.cases + 1;                  // nombre de points par côté
    this.fondMarin = -12;                          // altitude hors de la grille

    // On mesure une fois pour toutes l'altitude de chaque point de la grille.
    this.altitudes = new Float32Array(this.points * this.points);
    for (let j = 0; j < this.points; j++) {
      for (let i = 0; i < this.points; i++) {
        this.altitudes[j * this.points + i] = altitude(-etendue + i * pas, -etendue + j * pas);
      }
    }
  }

  /** Altitude d'un point de la grille (i = colonne, j = ligne). */
  altitudePoint(i, j) {
    return this.altitudes[j * this.points + i];
  }

  /**
   * Trouve le triangle sous la position (x, z) et renvoie de quoi calculer
   * la hauteur et la pente. Chaque case carrée est coupée en deux triangles
   * par sa diagonale ; on regarde de quel côté de la diagonale on se trouve.
   *
   * @returns {null | {h00:number,h10:number,h01:number,h11:number,fu:number,fv:number,hautDroite:boolean}}
   *          null si on est hors de la grille
   */
  _triangle(x, z) {
    const u = (x + this.etendue) / this.pas;
    const v = (z + this.etendue) / this.pas;
    if (u < 0 || v < 0 || u >= this.cases || v >= this.cases) return null;
    const i = Math.floor(u);
    const j = Math.floor(v);
    return {
      h00: this.altitudePoint(i, j),
      h10: this.altitudePoint(i + 1, j),
      h01: this.altitudePoint(i, j + 1),
      h11: this.altitudePoint(i + 1, j + 1),
      fu: u - i, // position dans la case, de 0 à 1
      fv: v - j,
      hautDroite: u - i >= v - j, // de quel côté de la diagonale
    };
  }

  /**
   * Hauteur exacte du sol en (x, z), sur le triangle dessiné à l'écran.
   * @returns {number} altitude (m)
   */
  hauteur(x, z) {
    const t = this._triangle(x, z);
    if (!t) return this.fondMarin;
    if (t.hautDroite) return t.h00 + t.fu * (t.h10 - t.h00) + t.fv * (t.h11 - t.h10);
    return t.h00 + t.fv * (t.h01 - t.h00) + t.fu * (t.h11 - t.h01);
  }

  /**
   * Direction « perpendiculaire au sol » en (x, z), de longueur 1.
   * Sur un sol plat elle vaut (0, 1, 0) ; plus elle penche, plus la pente
   * est raide. Sa composante y est le cosinus de l'angle de la pente.
   * @returns {{x:number, y:number, z:number}}
   */
  normale(x, z) {
    const t = this._triangle(x, z);
    if (!t) return { x: 0, y: 1, z: 0 };
    // Pente selon x et selon z sur le triangle concerné.
    const penteX = t.hautDroite ? (t.h10 - t.h00) / this.pas : (t.h11 - t.h01) / this.pas;
    const penteZ = t.hautDroite ? (t.h11 - t.h10) / this.pas : (t.h01 - t.h00) / this.pas;
    const longueur = Math.hypot(penteX, 1, penteZ);
    return { x: -penteX / longueur, y: 1 / longueur, z: -penteZ / longueur };
  }
}

/**
 * Cherche un bon point de départ : sur la plage sud, au-dessus de l'eau,
 * le personnage tourné vers le centre de l'île.
 *
 * @param {Terrain} terrain
 * @returns {{x:number, z:number}}
 */
export function trouverPointDepart(terrain) {
  // On part du large vers le centre et on s'arrête dès que le sable est
  // assez haut (1,2 m au-dessus de l'eau) : on est sur la plage.
  for (let z = terrain.etendue - 1; z > 0; z -= 0.5) {
    if (terrain.hauteur(0, z) > REGLAGES.ile.niveauMer + 1.2) return { x: 0, z };
  }
  return { x: 0, z: 0 };
}

/* ------------------------------------------------------------------------ */
/* Dessin en 3D                                                              */
/* ------------------------------------------------------------------------ */

/** Palette du sol : teintes douces qui se fondent les unes dans les autres. */
const COULEURS_SOL = {
  sableMouille: new THREE.Color('#d6b87c'),
  sable: new THREE.Color('#f4dc9a'),
  herbe: new THREE.Color('#79c95a'),
  herbeOmbre: new THREE.Color('#5cae4c'),
  herbeSeche: new THREE.Color('#a9c95e'),
  herbeHaute: new THREE.Color('#4f9a4a'),
  terre: new THREE.Color('#c9a46c'),
  roche: new THREE.Color('#a29b90'),
};

/**
 * Couleur du sol en un point : on mélange en douceur
 * sable, herbes de plusieurs verts, terre battue des villages et roche,
 * selon l'altitude, la pente et un « bruit » qui fait des taches naturelles.
 *
 * @param {number} x
 * @param {number} z
 * @param {number} h - altitude
 * @param {number} raideur - 0 = plat, 1 = très raide
 * @param {THREE.Color} cible - couleur à remplir
 */
function couleurSol(x, z, h, raideur, cible) {
  const c = COULEURS_SOL;
  // Herbe : deux verts en grandes taches, des plaques plus sèches, et plus
  // foncée en altitude.
  cible.copy(c.herbe).lerp(c.herbeOmbre, bruit(x * 0.07, z * 0.07) * 0.8);
  cible.lerp(c.herbeSeche, Math.max(0, bruit(x * 0.025 + 40, z * 0.025) - 0.55) * 1.6);
  cible.lerp(c.herbeHaute, transitionDouce(9, 18, h));
  // Terre battue autour des maisons (la place du village).
  for (const t of TERRAINS_MAISONS) {
    const d = Math.hypot(x - t.x, z - t.z);
    if (d < t.rayon + 2) cible.lerp(c.terre, (1 - transitionDouce(t.rayon - 2.5, t.rayon + 2, d)) * 0.85);
  }
  // Roche sur les pentes raides et tout en haut.
  cible.lerp(c.roche, Math.max(transitionDouce(0.45, 0.7, raideur), transitionDouce(18, 21, h)));
  // Plage : sable sec, puis sable mouillé au bord de l'eau.
  const sable = 1 - transitionDouce(1.3, 2.1, h + (bruit(x * 0.2, z * 0.2) - 0.5) * 0.5);
  if (sable > 0) cible.lerp(c.sable, sable);
  if (h < 0.5) cible.lerp(c.sableMouille, 1 - transitionDouce(-0.2, 0.5, h));
  return cible;
}

/**
 * Fabrique l'objet 3D du terrain : mêmes triangles que pour les collisions,
 * mais éclairage lissé (les sommets sont partagés : pas d'arêtes visibles),
 * couleurs fondues d'un point à l'autre, grain de texture, ombres reçues.
 *
 * @param {Terrain} terrain
 * @returns {THREE.Mesh}
 */
export function creerMaillageTerrain(terrain) {
  const { points, pas, etendue, cases } = terrain;
  const positions = new Float32Array(points * points * 3);
  const couleurs = new Float32Array(points * points * 3);
  const uvs = new Float32Array(points * points * 2);
  const couleur = new THREE.Color();
  for (let j = 0; j < points; j++) {
    for (let i = 0; i < points; i++) {
      const n = j * points + i;
      const x = -etendue + i * pas, z = -etendue + j * pas;
      const h = terrain.altitudePoint(i, j);
      positions.set([x, h, z], n * 3);
      uvs.set([x / 4, z / 4], n * 2); // le grain se répète tous les 4 m
      const raideur = 1 - terrain.normale(x + 0.01, z + 0.01).y * 1;
      couleurSol(x, z, h, Math.min(1, raideur * 2.2), couleur);
      couleurs.set([couleur.r, couleur.g, couleur.b], n * 3);
    }
  }
  const indices = [];
  for (let j = 0; j < cases; j++) {
    for (let i = 0; i < cases; i++) {
      const a = j * points + i, b = a + 1, c = a + points, d = c + 1;
      indices.push(a, d, b, a, c, d); // même découpage que Terrain.hauteur()
    }
  }
  const geometrie = new THREE.BufferGeometry();
  geometrie.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometrie.setAttribute('color', new THREE.BufferAttribute(couleurs, 3));
  geometrie.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometrie.setIndex(indices);
  geometrie.computeVertexNormals(); // sommets partagés → éclairage lissé
  const materiau = new THREE.MeshLambertMaterial({ vertexColors: true, map: creerTextureGrain() });
  const maillage = new THREE.Mesh(geometrie, materiau);
  maillage.receiveShadow = true;
  return maillage;
}
