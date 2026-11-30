/**
 * epaves.js — Les sources de métal : tonneaux rouillés, ancres et coques de
 * bateaux échouées sur les plages, plus quelques tonneaux dans les
 * villages. Elles se récoltent à la pioche (métal).
 *
 * Collisions : tonneaux et ancres sont des cylindres ; les coques, longues
 * et étroites, sont des boîtes tournées.
 */

import * as THREE from 'three';
import { creerAleatoire } from '../outils.js';
import { MAISONS, presDUneMaison } from './plan-ile.js';
import { fusionner, InstancesAnimees } from './geometrie.js';
import { creerBoite } from '../collisions.js';
import { creerRessource } from '../recolte.js';

/**
 * Forme du tonneau (1 m de haut) : fût bombé « tourné » (plus large au
 * milieu), deux cerclages sombres, couvercle.
 */
function formeTonneau() {
  const profil = [[0, 0], [0.37, 0], [0.42, 0.25], [0.44, 0.5], [0.42, 0.75], [0.37, 1], [0, 1]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  return fusionner([
    { forme: new THREE.LatheGeometry(profil, 20), couleur: '#ffffff', variation: 0.08 },
    { forme: new THREE.TorusGeometry(0.43, 0.025, 6, 24).rotateX(Math.PI / 2), couleur: '#5e5e5e', position: [0, 0.22, 0] },
    { forme: new THREE.TorusGeometry(0.43, 0.025, 6, 24).rotateX(Math.PI / 2), couleur: '#5e5e5e', position: [0, 0.78, 0] },
    { forme: new THREE.CylinderGeometry(0.3, 0.3, 0.03, 20), couleur: '#bdbdbd', position: [0, 1.0, 0] },
  ]);
}

/** Forme de l'ancre (1,9 m) : verge, jas, anneau, bras courbes et pattes, tout en rondeurs. */
function formeAncre() {
  const metal = '#ffffff';
  const bras = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(-0.62, 0.5, 0), new THREE.Vector3(0, -0.25, 0), new THREE.Vector3(0.62, 0.5, 0),
  ), 16, 0.07, 8, false);
  return fusionner([
    { forme: new THREE.CylinderGeometry(0.08, 0.08, 1.7, 12), couleur: metal, position: [0, 0.85, 0] },
    { forme: new THREE.CapsuleGeometry(0.06, 0.9, 4, 10).rotateZ(Math.PI / 2), couleur: metal, position: [0, 1.55, 0] },
    { forme: new THREE.TorusGeometry(0.16, 0.045, 8, 16), couleur: metal, position: [0, 1.82, 0] },
    { forme: bras, couleur: metal },
    { forme: new THREE.ConeGeometry(0.17, 0.35, 10), couleur: metal, position: [0.66, 0.55, 0], rotation: [0, 0, -0.3] },
    { forme: new THREE.ConeGeometry(0.17, 0.35, 10), couleur: metal, position: [-0.66, 0.55, 0], rotation: [0, 0, 0.3] },
  ]);
}

/** Forme de la coque rouillée (4,4 m de long, pointe vers -z). */
function formeCoque() {
  const rouille = '#b5562f';
  const sombre = '#7a3b22';
  return fusionner([
    { forme: new THREE.BoxGeometry(1.2, 0.15, 3.4), couleur: sombre, position: [0, 0.08, 0.2] },
    { forme: new THREE.BoxGeometry(0.12, 0.8, 3.5), couleur: rouille, position: [0.74, 0.45, 0.25], rotation: [0, 0, -0.25] },
    { forme: new THREE.BoxGeometry(0.12, 0.8, 3.5), couleur: rouille, position: [-0.74, 0.45, 0.25], rotation: [0, 0, 0.25] },
    { forme: new THREE.BoxGeometry(0.12, 0.8, 1.35), couleur: rouille, position: [0.38, 0.45, -1.95], rotation: [0, 0.6, 0] },
    { forme: new THREE.BoxGeometry(0.12, 0.8, 1.35), couleur: rouille, position: [-0.38, 0.45, -1.95], rotation: [0, -0.6, 0] },
    { forme: new THREE.BoxGeometry(1.6, 0.8, 0.12), couleur: rouille, position: [0, 0.45, 2.0] },
    { forme: new THREE.BoxGeometry(1.4, 0.08, 0.45), couleur: sombre, position: [0, 0.55, 0.4] },
  ]);
}

/** Teintes des tonneaux (le fût est blanc : la teinte donne sa couleur). */
const COULEURS_TONNEAUX = ['#c0392b', '#2e6fb5', '#d08a2e', '#3f8f5a'];
/** Teintes des ancres : fer plus ou moins rouillé. */
const COULEURS_ANCRES = ['#5b6470', '#7b5a48', '#6a5f58'];

/**
 * Place les épaves, toujours aux mêmes endroits (graine fixe).
 *
 * @param {import('./ile.js').Terrain} terrain
 * @param {{x:number, z:number}} depart
 * @returns {{type:'tonneau'|'ancre'|'coque', x:number, z:number, base:number, angle:number}[]}
 */
export function placerEpaves(terrain, depart) {
  const aleatoire = creerAleatoire(99);
  const epaves = [];
  const rayons = { tonneau: 0.45, ancre: 0.55, coque: 2.3 };

  /** Ajoute une épave si l'endroit convient. */
  function poser(type, x, z, altMin, altMax) {
    const h = terrain.hauteur(x, z);
    if (h < altMin || h > altMax) return false;
    if (Math.hypot(x - depart.x, z - depart.z) < 8) return false;
    if (presDUneMaison(x, z, rayons[type] + 1)) return false;
    if (epaves.some((e) => Math.hypot(x - e.x, z - e.z) < rayons[type] + rayons[e.type] + 2)) return false;
    epaves.push({ type, x, z, base: h, angle: aleatoire() * Math.PI * 2 });
    return true;
  }

  /** Essaie des positions au hasard jusqu'à en placer « nombre ». */
  function remplir(nombre, type, altMin, altMax) {
    let poses = 0;
    for (let essai = 0; essai < 3000 && poses < nombre; essai++) {
      if (poser(type, (aleatoire() * 2 - 1) * 85, (aleatoire() * 2 - 1) * 85, altMin, altMax)) poses++;
    }
  }

  remplir(3, 'coque', 0.2, 1.1);    // échouées au bord de l'eau
  remplir(4, 'ancre', 0.4, 1.8);
  remplir(8, 'tonneau', 0.6, 2.2);

  // Deux tonneaux par maison de pêcheur, collés contre le mur droit, près
  // de la porte (collés : aucun interstice où le personnage se coincerait).
  MAISONS.slice(0, 4).forEach((m) => {
    const lx = m.largeur / 2 + 0.46;
    for (const lz of [m.profondeur / 2 - 0.6, m.profondeur / 2 - 1.6]) {
      const x = m.x + lx * Math.cos(m.angle) + lz * Math.sin(m.angle);
      const z = m.z - lx * Math.sin(m.angle) + lz * Math.cos(m.angle);
      epaves.push({ type: 'tonneau', x, z, base: terrain.hauteur(x, z), angle: aleatoire() * Math.PI * 2 });
    }
  });
  return epaves;
}

/**
 * Crée les épaves : formes de collision (récoltables) et dessin.
 * @param {ReturnType<typeof placerEpaves>} epaves
 */
export function creerEpaves(epaves) {
  const groupe = new THREE.Group();
  const cylindres = [];
  const boites = [];
  const paquets = [];
  const formes = { tonneau: formeTonneau(), ancre: formeAncre(), coque: formeCoque() };

  for (const type of ['tonneau', 'ancre', 'coque']) {
    const liste = epaves.filter((e) => e.type === type);
    if (liste.length === 0) continue;
    const paquet = new InstancesAnimees(formes[type], liste.length);
    liste.forEach((e, n) => {
      const visuel = { groupe: paquet, index: n };
      const ressource = creerRessource(type, { visuel });
      if (type === 'tonneau') {
        paquet.placer(n, { x: e.x, y: e.base - 0.05, z: e.z }, e.angle, { x: 1, y: 1, z: 1 });
        paquet.teinter(n, COULEURS_TONNEAUX[n % COULEURS_TONNEAUX.length]);
        cylindres.push({ x: e.x, z: e.z, rayon: 0.44, base: e.base - 0.05, sommet: e.base + 0.95, surface: 'metal', ressource });
      } else if (type === 'ancre') {
        // À moitié plantée dans le sable, un peu penchée.
        paquet.placer(n, { x: e.x, y: e.base - 0.35, z: e.z }, e.angle, { x: 1, y: 1, z: 1 }, new THREE.Euler(0, 0, 0.3));
        paquet.teinter(n, COULEURS_ANCRES[n % COULEURS_ANCRES.length]);
        cylindres.push({ x: e.x, z: e.z, rayon: 0.55, base: e.base - 0.35, sommet: e.base + 1.4, surface: 'metal', ressource });
      } else {
        // Enfoncée dans le sable et couchée sur le flanc.
        paquet.placer(n, { x: e.x, y: e.base - 0.35, z: e.z }, e.angle, { x: 1, y: 1, z: 1 }, new THREE.Euler(0, 0, 0.22));
        boites.push(creerBoite({
          x: e.x, z: e.z, largeur: 1.8, profondeur: 4.4, angle: e.angle,
          base: e.base - 0.4, sommet: e.base + 0.5, surface: 'metal', ressource,
        }));
      }
    });
    paquets.push(paquet);
    groupe.add(paquet.objet);
  }
  return { cylindres, boites, objet: groupe, animer: (dt) => paquets.forEach((p) => p.animer(dt)) };
}
