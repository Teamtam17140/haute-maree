/**
 * geometrie.js — Deux outils de dessin partagés par le décor.
 *
 * 1. fusionner() : assemble plusieurs formes simples (boîtes, cônes…) de
 *    couleurs différentes en UNE seule forme. La carte graphique dessine
 *    alors une maison entière en un seul « appel », au lieu de quinze :
 *    c'est l'une des clés pour tenir 60 images par seconde.
 *
 * 2. InstancesAnimees : dessine de nombreux objets identiques (arbres,
 *    rochers, tonneaux…) en une fois (instanciation), tout en permettant
 *    d'en faire TREMBLER un quand on le frappe, de le faire RÉTRÉCIR un peu
 *    à mesure qu'il s'abîme, ou de le faire DISPARAÎTRE.
 */

import * as THREE from 'three';
import { bruit } from '../outils.js';

/**
 * @typedef {object} Morceau
 * @property {THREE.BufferGeometry} forme
 * @property {string|THREE.Color} couleur
 * @property {[number, number, number]} [position]
 * @property {[number, number, number]} [rotation] - angles x, y, z (radians)
 * @property {[number, number, number]} [echelle]
 * @property {string|THREE.Color} [couleurHaut] - si présent, dégradé de
 *           « couleur » (en bas du morceau) vers « couleurHaut » (en haut)
 * @property {number} [variation] - taches de couleur (0 = aucune, 0.15 = nettes)
 */

/**
 * Assemble des morceaux en une seule forme colorée (couleur par sommet),
 * à l'éclairage lissé.
 *
 * @param {Morceau[]} morceaux
 * @returns {THREE.BufferGeometry}
 */
export function fusionner(morceaux) {
  const positions = [];
  const normales = [];
  const couleurs = [];
  const matrice = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const couleur = new THREE.Color();

  const haut = new THREE.Color();
  for (const m of morceaux) {
    // Chaque morceau est d'abord placé, tourné et étiré…
    let g = m.forme.clone();
    euler.set(...(m.rotation || [0, 0, 0]));
    matrice.compose(
      new THREE.Vector3(...(m.position || [0, 0, 0])),
      quaternion.setFromEuler(euler),
      new THREE.Vector3(...(m.echelle || [1, 1, 1])),
    );
    // Éclairage lissé : les normales (direction « perpendiculaire à la
    // surface » en chaque sommet) sont prises AVANT de séparer les
    // triangles, quand les sommets sont encore partagés : elles sont alors
    // moyennées, et la surface paraît lisse.
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    g.applyMatrix4(matrice);
    if (g.index) g = g.toNonIndexed();
    // … puis ses sommets sont ajoutés à la forme commune, avec sa couleur
    // (unie, ou en dégradé du bas vers le haut du morceau, avec des taches).
    couleur.set(m.couleur);
    if (m.couleurHaut) haut.set(m.couleurHaut);
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      positions.push(x, y, z);
      normales.push(n.getX(i), n.getY(i), n.getZ(i));
      c.copy(couleur);
      if (m.couleurHaut) c.lerp(haut, (y - min.y) / Math.max(1e-6, max.y - min.y));
      if (m.variation) c.multiplyScalar(1 + (bruit(x * 2.3, y * 2.3, z * 2.3) - 0.5) * 2 * m.variation);
      couleurs.push(c.r, c.g, c.b);
    }
    g.dispose();
  }
  const resultat = new THREE.BufferGeometry();
  resultat.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  resultat.setAttribute('normal', new THREE.Float32BufferAttribute(normales, 3));
  resultat.setAttribute('color', new THREE.Float32BufferAttribute(couleurs, 3));
  return resultat;
}

/** Matériau commun aux formes fusionnées : couleurs par sommet, éclairage lissé. */
export function materiauLisse(options = {}) {
  return new THREE.MeshLambertMaterial({ vertexColors: true, ...options });
}

/**
 * Boîte aux arêtes arrondies, centrée sur l'origine : un rectangle aux
 * coins arrondis, « extrudé » (épaissi) avec un léger biseau sur ses bords.
 * Ses dimensions finales sont exactement celles demandées.
 *
 * @param {number} largeur - selon x (m)
 * @param {number} hauteur - selon y (m)
 * @param {number} profondeur - selon z (m)
 * @param {number} arrondi - rayon des coins (m)
 * @param {number} [finesse] - nombre de segments des arrondis (2 = léger, 6 = très rond)
 * @returns {THREE.BufferGeometry}
 */
export function boiteArrondie(largeur, hauteur, profondeur, arrondi, finesse = 4) {
  const biseau = Math.min(arrondi, profondeur / 3);
  const marge = biseau * 0.8; // le biseau élargit la forme : on la rétrécit d'autant
  const r = Math.min(arrondi, largeur / 2 - marge - 0.001, hauteur / 2 - marge - 0.001);
  const l = largeur / 2 - marge - r;
  const h = hauteur / 2 - marge - r;
  const forme = new THREE.Shape();
  forme.absarc(l, h, r, 0, Math.PI / 2);
  forme.absarc(-l, h, r, Math.PI / 2, Math.PI);
  forme.absarc(-l, -h, r, Math.PI, Math.PI * 1.5);
  forme.absarc(l, -h, r, Math.PI * 1.5, Math.PI * 2);
  const g = new THREE.ExtrudeGeometry(forme, {
    depth: profondeur - 2 * biseau, bevelEnabled: true, bevelThickness: biseau, bevelSize: marge,
    bevelSegments: Math.max(1, finesse - 2), curveSegments: finesse,
  });
  g.translate(0, 0, -(profondeur - 2 * biseau) / 2);
  return g;
}

/**
 * Déforme une sphère avec du « bruit » pour en faire une forme naturelle
 * (boule de feuillage bosselée, rocher). Les sommets sont poussés vers
 * l'extérieur ou l'intérieur selon le bruit à leur position.
 *
 * @param {THREE.BufferGeometry} forme - une sphère (indexée)
 * @param {number} force - 0,15 = bosses légères, 0,35 = très irrégulier
 * @param {number} echelleBruit - taille des bosses (petit = grosses bosses)
 * @param {number} graine - pour varier les formes
 */
export function bosseler(forme, force, echelleBruit, graine) {
  const p = forme.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = bruit(v.x * echelleBruit + graine, v.y * echelleBruit, v.z * echelleBruit - graine);
    v.multiplyScalar(1 + (n - 0.5) * 2 * force);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  forme.computeVertexNormals();
  return forme;
}

/** Côté des zones utilisées pour répartir les objets nombreux (m). */
export const TAILLE_ZONE = 24;

/**
 * Répartit des objets par zones carrées de TAILLE_ZONE mètres.
 *
 * Pourquoi : un paquet instancié est dessiné en entier dès qu'un seul de
 * ses objets est visible. Avec un paquet par zone, la carte graphique
 * saute les zones hors de l'écran (derrière le joueur) et hors du carré
 * des ombres : moitié moins de triangles environ.
 *
 * @param {{x:number, z:number}[]} liste
 * @returns {number[][]} pour chaque zone, les rangs (dans liste) de ses objets
 */
export function parZones(liste, taille = TAILLE_ZONE) {
  const zones = new Map();
  liste.forEach((o, rang) => {
    const cle = `${Math.floor(o.x / taille)}:${Math.floor(o.z / taille)}`;
    if (!zones.has(cle)) zones.set(cle, []);
    zones.get(cle).push(rang);
  });
  return [...zones.values()];
}

/** Durée d'un tremblement après un coup (s). */
const DUREE_TREMBLEMENT = 0.35;

export class InstancesAnimees {
  /**
   * @param {THREE.BufferGeometry} forme - forme commune (souvent fusionnée)
   * @param {number} nombre - nombre d'objets
   * @param {THREE.Material} [materiau]
   * @param {boolean} [ombres] - vrai : projette et reçoit des ombres
   */
  constructor(forme, nombre, materiau = materiauLisse(), ombres = true) {
    this.objet = new THREE.InstancedMesh(forme, materiau, Math.max(1, nombre));
    this.objet.castShadow = ombres;
    this.objet.receiveShadow = ombres;
    this.objet.count = nombre;
    this.objet.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bases = [];               // position, rotation, taille de départ de chaque objet
    this.tremblements = new Map(); // objets en train de trembler : index → état
    this._m = new THREE.Matrix4();
    this._q = new THREE.Quaternion();
    this._qPenche = new THREE.Quaternion();
    this._p = new THREE.Vector3();
    this._e = new THREE.Vector3();
    this._axe = new THREE.Vector3();
  }

  /**
   * Place l'objet numéro « index ».
   * @param {number} index
   * @param {{x:number,y:number,z:number}} position - pied de l'objet
   * @param {number} angle - rotation autour de la verticale
   * @param {{x:number,y:number,z:number}} echelle
   * @param {THREE.Euler} [inclinaison] - inclinaison fixe (épave couchée…)
   */
  placer(index, position, angle, echelle, inclinaison = null) {
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    if (inclinaison) rotation.multiply(new THREE.Quaternion().setFromEuler(inclinaison));
    this.bases[index] = { position: { ...position }, rotation, echelle: { ...echelle }, usure: 1, cache: false };
    this._ecrire(index, null);
  }

  /** Donne une teinte propre à un objet (variété des feuillages, rouille…). */
  teinter(index, couleur) {
    this.objet.setColorAt(index, new THREE.Color(couleur));
    this.objet.instanceColor.needsUpdate = true;
  }

  /**
   * Fait trembler un objet frappé : il se penche brièvement dans le sens
   * du coup, puis revient en oscillant.
   * @param {number} index
   * @param {number} dirX - direction du coup (vue de dessus)
   * @param {number} dirZ
   */
  secouer(index, dirX, dirZ) {
    const longueur = Math.hypot(dirX, dirZ) || 1;
    this.tremblements.set(index, { temps: 0, dirX: dirX / longueur, dirZ: dirZ / longueur });
  }

  /**
   * L'objet rétrécit un peu à mesure qu'il s'abîme (100 % → 80 %).
   * @param {number} index
   * @param {number} reste - points de vie restants / points de vie de départ
   */
  user(index, reste) {
    this.bases[index].usure = 0.8 + 0.2 * reste;
    this._ecrire(index, null);
  }

  /**
   * Change la taille d'un objet (1 = normale) : sert à l'animation
   * d'apparition des pièces construites.
   * @param {number} index
   * @param {number} facteur
   */
  redimensionner(index, facteur) {
    this.bases[index].usure = facteur;
    this._ecrire(index, null);
  }

  /** Fait disparaître un objet (récolté jusqu'au bout). */
  cacher(index) {
    this.bases[index].cache = true;
    this.tremblements.delete(index);
    this._ecrire(index, null);
  }

  /**
   * Avance les tremblements en cours.
   * @param {number} dt - secondes
   */
  animer(dt) {
    for (const [index, t] of this.tremblements) {
      t.temps += dt;
      if (t.temps >= DUREE_TREMBLEMENT) {
        this.tremblements.delete(index);
        this._ecrire(index, null);
      } else {
        // Oscillation rapide qui s'amortit.
        const angle = 0.12 * Math.sin(t.temps * 42) * Math.exp(-t.temps * 9);
        this._ecrire(index, { angle, dirX: t.dirX, dirZ: t.dirZ });
      }
    }
  }

  /** Recalcule la matrice (position + rotation + taille) d'un objet. */
  _ecrire(index, penche) {
    const b = this.bases[index];
    this._p.set(b.position.x, b.position.y, b.position.z);
    if (b.cache) {
      this._e.set(0, 0, 0); // taille nulle : invisible
    } else {
      this._e.set(b.echelle.x * b.usure, b.echelle.y * b.usure, b.echelle.z * b.usure);
    }
    this._q.copy(b.rotation);
    if (penche) {
      // Axe de bascule perpendiculaire au coup : le haut part dans le sens du coup.
      this._axe.set(penche.dirZ, 0, -penche.dirX);
      this._qPenche.setFromAxisAngle(this._axe, penche.angle);
      this._q.premultiply(this._qPenche);
    }
    this.objet.setMatrixAt(index, this._m.compose(this._p, this._q, this._e));
    this.objet.instanceMatrix.needsUpdate = true;
  }
}
