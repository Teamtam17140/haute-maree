/**
 * arbres.js — Les arbres de l'île : palmiers sur les plages, feuillus en
 * forêt, sapins sur les hauteurs. Ils se récoltent à la pioche (bois).
 *
 * Pour les collisions, seul le tronc compte (un cylindre) : on passe sous
 * les feuillages. Pour le dessin, chaque essence est une forme lisse
 * fusionnée (tronc + feuillage), dessinée en un seul appel pour tous ses
 * arbres, qui projettent leur ombre au sol.
 */

import * as THREE from 'three';
import { creerAleatoire } from '../outils.js';
import { FORETS, presDUneMaison } from './plan-ile.js';
import { fusionner, InstancesAnimees, materiauLisse, bosseler, parZones } from './geometrie.js';
import { creerRessource } from '../recolte.js';
import { QUALITES } from '../qualite.js';

/**
 * Caractéristiques de chaque essence, pour une taille « 1 ».
 * hauteur : hauteur totale ; tronc : rayon du cylindre de collision.
 */
const ESSENCES = {
  palmier: { hauteur: 5.6, tronc: 0.28 },
  feuillu: { hauteur: 6.2, tronc: 0.36 },
  sapin: { hauteur: 7.8, tronc: 0.32 },
};

/**
 * Une palme lisse : longue feuille effilée, pliée en V et qui retombe.
 * @param {boolean} [simple] - version allégée (5 tronçons au lieu de 10)
 */
function palme(simple = false) {
  const g = new THREE.PlaneGeometry(0.75, 2.8, 2, simple ? 5 : 10).rotateX(-Math.PI / 2).translate(0, 0, 1.4);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const x = p.getX(i) * (1 - (z / 2.8) * 0.75);           // effilée au bout
    const y = Math.abs(x) * 0.45 - 0.5 * (z * z) / 2.8;      // pliée en V, retombante
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

/*
 * Chaque essence existe en deux versions (lot 11, fluidité) :
 *  - détaillée (simple = false) : celle qu'on voit de près ;
 *  - simplifiée (simple = true) : mêmes volumes, mêmes couleurs, mais
 *    environ trois fois moins de triangles. Elle projette l'ombre de
 *    l'arbre (floue de toute façon) et remplace la version détaillée à
 *    l'écran quand l'arbre est loin, là où la différence ne se voit pas.
 */

/**
 * Palmier : tronc courbe et lisse, palmes souples, noix de coco.
 * @param {boolean} [simple] - version allégée (voir plus haut)
 */
function formePalmier(simple = false) {
  const courbe = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.2, 0), new THREE.Vector3(0.08, 1.6, 0),
    new THREE.Vector3(0.35, 3.2, 0), new THREE.Vector3(0.8, 5.0, 0),
  ]);
  const morceaux = [
    { forme: new THREE.TubeGeometry(courbe, simple ? 7 : 14, 0.17, simple ? 6 : 10), couleur: '#8a6040', couleurHaut: '#b98f62', variation: 0.1 },
  ];
  const couronne = [0.82, 5.05, 0];
  for (let k = 0; k < 8; k++) {
    morceaux.push({
      forme: palme(simple).rotateX(-0.25).rotateY((k / 8) * Math.PI * 2 + 0.2),
      couleur: '#2f8a3e', couleurHaut: '#6cc463', position: couronne,
    });
  }
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    morceaux.push({
      forme: simple ? new THREE.SphereGeometry(0.16, 6, 4) : new THREE.SphereGeometry(0.16, 12, 10), couleur: '#6b4a2b',
      position: [couronne[0] + Math.cos(a) * 0.2, couronne[1] - 0.22, Math.sin(a) * 0.2],
    });
  }
  return fusionner(morceaux);
}

/**
 * Feuillu : tronc lisse, gros feuillage en boules bosselées.
 * @param {boolean} [simple] - version allégée (mêmes bosses, moins de facettes)
 */
function formeFeuillu(simple = false) {
  const [cotes, etages] = simple ? [9, 7] : [14, 10];
  const boule = (rayon, graine) => bosseler(new THREE.SphereGeometry(rayon, cotes, etages), 0.12, 1.1, graine);
  const vert = { couleur: '#3c8a3a', couleurHaut: '#86d063', variation: 0.07 };
  return fusionner([
    { forme: new THREE.CylinderGeometry(0.2, 0.34, 3.0, simple ? 6 : 10, 1), couleur: '#6e4730', couleurHaut: '#9a6a44', position: [0, 1.45, 0], variation: 0.08 },
    { forme: boule(1.7, 1), position: [0, 4.1, 0], ...vert },
    { forme: boule(1.25, 2), position: [1.05, 4.75, 0.35], ...vert },
    { forme: boule(1.2, 3), position: [-0.95, 4.6, -0.45], ...vert },
    { forme: boule(1.1, 4), position: [0.15, 5.45, -0.25], ...vert },
    { forme: boule(1.05, 5), position: [-0.35, 3.95, 0.95], ...vert },
  ]);
}

/**
 * Sapin : tronc lisse et quatre étages de cônes à 16 côtés (8 en version
 * allégée).
 * @param {boolean} [simple]
 */
function formeSapin(simple = false) {
  const vert = { couleur: '#235f3b', couleurHaut: '#4f9a5a', variation: 0.06 };
  const [cotes, etages] = simple ? [8, 1] : [16, 2];
  return fusionner([
    { forme: new THREE.CylinderGeometry(0.18, 0.27, 2.4, simple ? 6 : 10), couleur: '#6a432c', position: [0, 1.2, 0] },
    { forme: new THREE.ConeGeometry(1.95, 2.6, cotes, etages), position: [0, 3.2, 0], ...vert },
    { forme: new THREE.ConeGeometry(1.55, 2.4, cotes, etages), position: [0, 4.6, 0], ...vert },
    { forme: new THREE.ConeGeometry(1.12, 2.1, cotes, etages), position: [0, 5.9, 0], ...vert },
    { forme: new THREE.ConeGeometry(0.62, 1.4, cotes, etages), position: [0, 7.0, 0], ...vert },
  ]);
}

/**
 * @typedef {object} Arbre
 * @property {'palmier'|'feuillu'|'sapin'} espece
 * @property {number} x
 * @property {number} z
 * @property {number} base - altitude du pied (un peu enfoncé)
 * @property {number} echelle - taille (1 = normale)
 * @property {number} angle - rotation autour de la verticale
 */

/**
 * Place les arbres, toujours aux mêmes endroits (graine fixe).
 *
 * @param {import('./ile.js').Terrain} terrain
 * @param {{x:number, z:number}} depart - point de départ à dégager
 * @param {{x:number, z:number, rayon:number}[]} occupes - rochers, épaves… à éviter
 * @returns {Arbre[]}
 */
export function placerArbres(terrain, depart, occupes) {
  const aleatoire = creerAleatoire(31);
  const arbres = [];

  /** Essaie de planter un arbre ; renvoie vrai s'il a trouvé sa place. */
  function planter(espece, x, z, altMin, altMax) {
    const h = terrain.hauteur(x, z);
    if (h < altMin || h > altMax) return false;
    if (terrain.normale(x, z).y < 0.8) return false;               // pas sur une pente raide
    if (Math.hypot(x - depart.x, z - depart.z) < 7) return false;  // départ dégagé
    if (presDUneMaison(x, z, 2.5)) return false;                    // villages dégagés
    const ecart = espece === 'palmier' ? 4 : 3.2;
    if (arbres.some((a) => Math.hypot(x - a.x, z - a.z) < ecart)) return false;
    if (occupes.some((o) => Math.hypot(x - o.x, z - o.z) < o.rayon + 1.6)) return false;
    arbres.push({ espece, x, z, base: h - 0.25, echelle: 0.85 + aleatoire() * 0.35, angle: aleatoire() * Math.PI * 2 });
    return true;
  }

  /** Plante jusqu'à « nombre » arbres en essayant des positions au hasard. */
  function remplir(nombre, espece, tirerPosition, altMin, altMax) {
    let plantes = 0;
    for (let essai = 0; essai < nombre * 40 && plantes < nombre; essai++) {
      const [x, z] = tirerPosition();
      if (planter(espece, x, z, altMin, altMax)) plantes++;
    }
  }

  // Forêts : les feuillus se regroupent (tirage dans un disque).
  for (const [cx, cz, rayon, nombre] of FORETS) {
    remplir(nombre, 'feuillu', () => {
      const a = aleatoire() * Math.PI * 2;
      const d = Math.sqrt(aleatoire()) * rayon;
      return [cx + Math.cos(a) * d, cz + Math.sin(a) * d];
    }, 1.9, 14);
  }
  const partout = () => [(aleatoire() * 2 - 1) * 80, (aleatoire() * 2 - 1) * 80];
  remplir(20, 'feuillu', partout, 2.2, 10);   // quelques arbres isolés dans les prés
  remplir(30, 'sapin', partout, 10, 19);      // sapins sur les hauteurs
  remplir(26, 'palmier', partout, 0.9, 2.1);  // palmiers sur le haut des plages
  return arbres;
}

/**
 * Crée les arbres : cylindres de collision (récoltables) et dessin.
 * @param {Arbre[]} arbres - résultat de placerArbres()
 * @returns {{cylindres: import('../collisions.js').Cylindre[], objet: THREE.Group, animer: (dt:number, pieds?:{x:number,z:number}) => void, reglerDetail: (distance:number) => void}}
 */
export function creerArbres(arbres) {
  const formes = { palmier: formePalmier(), feuillu: formeFeuillu(), sapin: formeSapin() };
  const simples = { palmier: formePalmier(true), feuillu: formeFeuillu(true), sapin: formeSapin(true) };
  // Distance au-delà de laquelle un paquet d'arbres passe en version
  // allégée (dépend de la qualité : voir reglerDetail).
  let distanceDetail = QUALITES.haute.distanceDetail;
  const groupe = new THREE.Group();
  const paquets = [];
  const cylindres = [];
  const teinte = new THREE.Color();

  for (const espece of Object.keys(ESSENCES)) {
    const liste = arbres.filter((a) => a.espece === espece);
    if (liste.length === 0) continue;
    // Les palmes sont des feuilles fines : visibles des deux côtés.
    const materiau = materiauLisse(espece === 'palmier' ? { side: THREE.DoubleSide } : {});
    const { hauteur, tronc } = ESSENCES[espece];
    // Un paquet par zone de l'île (voir parZones) : les zones hors de
    // l'écran et hors des ombres ne sont pas dessinées.
    for (const rangs of parZones(liste)) {
      const paquet = new InstancesAnimees(formes[espece], rangs.length, materiau, true, simples[espece]);
      rangs.forEach((rang, n) => {
        const a = liste[rang];
        const e = a.echelle;
        paquet.placer(n, { x: a.x, y: a.base, z: a.z }, a.angle, { x: e, y: e, z: e });
        // Légère variation de luminosité d'un arbre à l'autre.
        paquet.teinter(n, teinte.setScalar(0.86 + ((rang * 53) % 15) / 100));
        cylindres.push({
          x: a.x, z: a.z, rayon: tronc * e, base: a.base, sommet: a.base + hauteur * e,
          surface: 'bois',
          ressource: creerRessource(espece, { visuel: { groupe: paquet, index: n } }),
        });
      });
      paquets.push(paquet);
      groupe.add(paquet.objet);
    }
  }
  return {
    cylindres,
    objet: groupe,
    /**
     * Avance les tremblements et choisit, zone par zone, la version
     * détaillée (près du joueur) ou allégée (loin) des arbres.
     * @param {number} dt
     * @param {{x:number, z:number}} [pieds] - position du joueur
     */
    animer(dt, pieds) {
      for (const p of paquets) {
        p.animer(dt);
        if (pieds) p.choisirDetail(pieds.x, pieds.z, distanceDetail);
      }
    },
    /** Change la distance de passage en version allégée (m). */
    reglerDetail(distance) { distanceDetail = distance; },
  };
}
