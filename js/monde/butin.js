/**
 * butin.js — Les objets posés au sol, à ramasser avec F : des armes
 * (avec un halo et un rai de lumière de la couleur de leur rareté), des
 * caisses de munitions et des potions de bouclier (bues aussitôt).
 *
 * Répartition :
 *  - près des mannequins d'entraînement : une arme de chaque sorte
 *    (communes) et une caisse de chaque munition, pour s'essayer tout de suite ;
 *  - une arme au milieu de chaque maison ;
 *  - une caisse sur chaque place de village ;
 *  - le reste au hasard dans l'île (toujours au même endroit : graine fixe).
 *
 * Pour rester fluide, un objet n'est dessiné que s'il est à moins de 40 m
 * du joueur.
 */

import * as THREE from 'three';
import { REGLAGES } from '../reglages.js';
import { creerAleatoire } from '../outils.js';
import { MAISONS, VILLAGES, presDUneMaison } from './plan-ile.js';
import { TYPES_ARMES, creerArme, rareteAuHasard } from '../armes.js';
import { creerModeleArme } from './modeles-armes.js';
import { fusionner, boiteArrondie, materiauLisse } from './geometrie.js';
import { DIMENSIONS_MAISON } from './maisons.js';

/** Genres de munitions et couleur de leur caisse. */
const CAISSES = { billes: '#4fa3d9', grenaille: '#e0a43a', harpons: '#7d8d9c' };
const DISTANCE_AFFICHAGE = 40;

/**
 * @typedef {object} Objet - un objet au sol
 * @property {'arme'|'munitions'|'potion'} genre
 * @property {import('../armes.js').Arme} [arme]
 * @property {'billes'|'grenaille'|'harpons'} [munition]
 * @property {number} [quantite]
 * @property {number} x
 * @property {number} y - altitude du sol sous l'objet
 * @property {number} z
 */

/**
 * Décide où poser le butin.
 * @param {import('../collisions.js').Monde} monde - pour éviter troncs et rochers
 * @param {{x:number, z:number}} depart
 * @returns {Objet[]}
 */
export function placerButin(monde, depart) {
  const aleatoire = creerAleatoire(404);
  const terrain = monde.terrain;
  const objets = [];
  const arme = (type, rarete, x, z, y = terrain.hauteur(x, z)) => objets.push({ genre: 'arme', arme: creerArme(type, rarete), x, y, z });
  const caisse = (munition, x, z, y = terrain.hauteur(x, z)) => objets.push({ genre: 'munitions', munition, quantite: REGLAGES.combat.caisse[munition], x, y, z });

  // Coin d'entraînement : entre le départ et les mannequins.
  TYPES_ARMES.forEach((type, n) => arme(type, 'commun', depart.x - 3 + n * 3, depart.z - 6));
  Object.keys(CAISSES).forEach((munition, n) => caisse(munition, depart.x - 3 + n * 3, depart.z - 8));

  // Une arme au milieu de chaque maison (posée sur le plancher).
  for (const m of MAISONS) {
    const sol = terrain.hauteur(m.x, m.z) + DIMENSIONS_MAISON.hauteurPlancher;
    arme(TYPES_ARMES[Math.floor(aleatoire() * 3)], rareteAuHasard(aleatoire), m.x, m.z, sol);
  }
  // Une caisse sur chaque place de village.
  for (const v of VILLAGES) caisse(Object.keys(CAISSES)[Math.floor(aleatoire() * 3)], v.x, v.z);

  /** Vrai si l'endroit est libre (terre ferme, ni tronc, ni rocher, ni maison). */
  const libre = (x, z) => {
    const h = terrain.hauteur(x, z);
    if (h < 0.8 || h > 19 || presDUneMaison(x, z, 1.5)) return false;
    if (Math.hypot(x - depart.x, z - depart.z) < 16) return false;
    if (monde.cylindres.some((c) => Math.hypot(x - c.x, z - c.z) < c.rayon + 0.8)) return false;
    return !objets.some((o) => Math.hypot(x - o.x, z - o.z) < 6);
  };
  let armes = 0, caisses = 0, potions = 0;
  const nombrePotions = REGLAGES.potions.nombre;
  for (let essai = 0; essai < 4000 && (armes < 14 || caisses < 12 || potions < nombrePotions); essai++) {
    const x = (aleatoire() * 2 - 1) * 75, z = (aleatoire() * 2 - 1) * 75;
    if (!libre(x, z)) continue;
    if (armes < 14) { arme(TYPES_ARMES[Math.floor(aleatoire() * 3)], rareteAuHasard(aleatoire), x, z); armes++; }
    else if (caisses < 12) { caisse(Object.keys(CAISSES)[Math.floor(aleatoire() * 3)], x, z); caisses++; }
    else { objets.push({ genre: 'potion', quantite: REGLAGES.potions.bouclier, x, y: terrain.hauteur(x, z), z }); potions++; }
  }
  return objets;
}

/** Forme d'une caisse de munitions : coffre arrondi et goutte blanche dessus. */
function formeCaisse(couleur) {
  return fusionner([
    { forme: boiteArrondie(0.5, 0.32, 0.36, 0.06, 3), couleur, position: [0, 0.16, 0] },
    { forme: boiteArrondie(0.52, 0.06, 0.38, 0.03, 2), couleur: '#2f3640', position: [0, 0.3, 0] },
    { forme: new THREE.SphereGeometry(0.06, 10, 8), couleur: '#ffffff', position: [0, 0.38, 0] },
    { forme: new THREE.ConeGeometry(0.045, 0.08, 10), couleur: '#ffffff', position: [0, 0.45, 0] },
  ]);
}

/** Forme d'une potion de bouclier : fiole ronde bleue, col, bouchon de liège, reflet. */
function formePotion() {
  return fusionner([
    { forme: new THREE.SphereGeometry(0.17, 16, 12), couleur: '#3f8fe0', couleurHaut: '#8fd3ff', position: [0, 0.18, 0] },
    { forme: new THREE.CylinderGeometry(0.055, 0.07, 0.14, 12), couleur: '#bfe6ff', position: [0, 0.38, 0] },
    { forme: new THREE.CylinderGeometry(0.06, 0.055, 0.07, 10), couleur: '#a8784a', position: [0, 0.48, 0] },
    { forme: new THREE.SphereGeometry(0.04, 8, 6), couleur: '#ffffff', position: [-0.08, 0.25, 0.12] },
  ]);
}

/**
 * Crée le dessin du butin et les fonctions pour le ramasser.
 * @param {Objet[]} objetsDepart
 */
export function creerButin(objetsDepart) {
  const groupe = new THREE.Group();
  const objets = [];
  const formesCaisses = {};
  let formeFiole = null; // forme des potions (créée à la première)
  const materiau = materiauLisse();
  const halos = {}; // un matériau lumineux par couleur
  let temps = 0;

  // Halo au sol + rai de lumière, réunis en une seule forme (un seul dessin).
  const formeHalo = fusionner([
    { forme: new THREE.CircleGeometry(0.55, 20).rotateX(-Math.PI / 2), couleur: '#ffffff', position: [0, 0.03, 0] },
    { forme: new THREE.CylinderGeometry(0.16, 0.26, 1.4, 10, 1, true), couleur: '#ffffff', position: [0, 0.73, 0] },
  ]);

  /** Halo de couleur au sol et rai de lumière (visibles de loin). */
  function halo(couleur) {
    if (!halos[couleur]) {
      halos[couleur] = new THREE.MeshBasicMaterial({
        color: couleur, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      });
    }
    return new THREE.Mesh(formeHalo, halos[couleur]);
  }

  /** Ajoute un objet au sol (au départ, ou arme lâchée par le joueur). */
  function ajouter(objet) {
    const visuel = new THREE.Group();
    visuel.position.set(objet.x, objet.y, objet.z);
    let modele;
    if (objet.genre === 'arme') {
      modele = creerModeleArme(objet.arme.type, objet.arme.rarete);
      modele.rotation.z = Math.PI / 2; // couchée à l'horizontale
      // Au sol, pas d'ombre projetée : le halo suffit et c'est plus léger.
      modele.traverse((o) => { o.castShadow = false; });
      visuel.add(halo(REGLAGES.raretes[objet.arme.rarete].couleur));
    } else if (objet.genre === 'potion') {
      formeFiole ||= formePotion();
      modele = new THREE.Mesh(formeFiole, materiau);
      visuel.add(halo('#58b8ff'));
    } else {
      if (!formesCaisses[objet.munition]) formesCaisses[objet.munition] = formeCaisse(CAISSES[objet.munition]);
      modele = new THREE.Mesh(formesCaisses[objet.munition], materiau);
      visuel.add(halo('#bfe9ff'));
    }
    const support = new THREE.Group(); // tourne et flotte
    support.add(modele);
    visuel.add(support);
    objet.visuel = visuel;
    objet.support = support;
    objet.phase = objets.length * 1.7;
    groupe.add(visuel);
    objets.push(objet);
  }

  objetsDepart.forEach(ajouter);

  return {
    objet: groupe,
    objets,
    ajouter,

    /** Retire un objet ramassé. */
    retirer(objet) {
      const i = objets.indexOf(objet);
      if (i >= 0) objets.splice(i, 1);
      groupe.remove(objet.visuel);
    },

    /**
     * Objet ramassable le plus proche (à portée de main), ou null.
     * @param {{x:number,y:number,z:number}} pieds
     */
    plusProche(pieds) {
      let meilleur = null;
      let distanceMin = REGLAGES.combat.porteeRamassage;
      for (const o of objets) {
        if (Math.abs(o.y - pieds.y) > 2) continue;
        const d = Math.hypot(o.x - pieds.x, o.z - pieds.z);
        if (d < distanceMin) { distanceMin = d; meilleur = o; }
      }
      return meilleur;
    },

    /**
     * Fait tourner et flotter les objets ; cache ceux qui sont loin.
     * @param {number} dt
     * @param {{x:number,y:number,z:number}} pieds
     */
    animer(dt, pieds) {
      temps += dt;
      for (const o of objets) {
        const proche = Math.hypot(o.x - pieds.x, o.z - pieds.z) < DISTANCE_AFFICHAGE;
        o.visuel.visible = proche;
        if (!proche) continue;
        o.support.rotation.y = temps * 1.2 + o.phase;
        o.support.position.y = (o.genre === 'arme' ? 0.55 : 0.1) + Math.sin(temps * 2 + o.phase) * 0.07;
      }
    },
  };
}
