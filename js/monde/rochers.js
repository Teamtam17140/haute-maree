/**
 * rochers.js — Les rochers posés sur l'île : leur placement, leur forme de
 * collision, leur dessin. Ils se récoltent à la pioche (pierre).
 *
 * Pour les collisions, chaque rocher est vu comme un cylindre invisible
 * (une « boîte ronde ») : simple à calculer et très proche de sa forme.
 * Pour le dessin, on utilise « l'instanciation » : la carte graphique
 * dessine des dizaines de rochers en une seule fois, ce qui économise
 * beaucoup de calcul.
 */

import * as THREE from 'three';
import { REGLAGES } from '../reglages.js';
import { creerAleatoire, bruit } from '../outils.js';
import { presDUneMaison } from './plan-ile.js';
import { InstancesAnimees, bosseler, parZones } from './geometrie.js';
import { QUALITES } from '../qualite.js';
import { creerRessource } from '../recolte.js';

/**
 * @typedef {object} Rocher
 * @property {number} x - centre est-ouest (m)
 * @property {number} z - centre nord-sud (m)
 * @property {number} rayon - rayon du cylindre de collision (m)
 * @property {number} base - altitude du bas (enfoncé dans le sol)
 * @property {number} sommet - altitude du dessus (on peut s'y tenir)
 * @property {number} forme - laquelle des 3 formes dessiner
 * @property {number} rotation - orientation (radians), pour varier l'aspect
 */

/**
 * Place les rochers sur l'île, toujours aux mêmes endroits (graine fixe).
 * Règles : sur la terre ferme, pas trop près du point de départ, pas
 * empilés les uns sur les autres.
 *
 * @param {import('./ile.js').Terrain} terrain
 * @param {{x:number, z:number}} depart - point de départ du joueur à dégager
 * @param {{x:number, z:number, rayon:number}[]} [occupes] - épaves… à éviter
 * @returns {Rocher[]}
 */
export function placerRochers(terrain, depart, occupes = []) {
  const { nombreRochers, graineRochers, rayon: rayonIle } = REGLAGES.ile;
  const aleatoire = creerAleatoire(graineRochers);
  const rochers = [];

  // On essaie des positions au hasard jusqu'à en avoir assez de bonnes.
  for (let essai = 0; essai < 2000 && rochers.length < nombreRochers; essai++) {
    const x = (aleatoire() * 2 - 1) * rayonIle;
    const z = (aleatoire() * 2 - 1) * rayonIle;
    const taille = aleatoire();
    const rayon = 0.7 + taille * taille * 2.3;       // beaucoup de petits, peu de gros
    const hauteur = rayon * (0.9 + aleatoire() * 0.8);
    const forme = Math.floor(aleatoire() * 3);
    const rotation = aleatoire() * Math.PI * 2;

    const sol = terrain.hauteur(x, z);
    if (sol < 0.8) continue;                                       // pas dans l'eau
    if (Math.hypot(x - depart.x, z - depart.z) < 8) continue;      // départ dégagé
    if (presDUneMaison(x, z, rayon + 2)) continue;                 // villages dégagés
    if (occupes.some((o) => Math.hypot(x - o.x, z - o.z) < o.rayon + rayon + 1.5)) continue;
    if (rochers.some((r) => Math.hypot(x - r.x, z - r.z) < r.rayon + rayon + 2)) continue;

    // Le rocher est un peu enfoncé : on prend le point le plus bas du sol
    // sous lui, pour qu'il ne flotte jamais sur une pente.
    let solMin = sol;
    for (let a = 0; a < 8; a++) {
      const angle = (a / 8) * Math.PI * 2;
      solMin = Math.min(solMin, terrain.hauteur(x + Math.cos(angle) * rayon, z + Math.sin(angle) * rayon));
    }
    const base = solMin - 0.3;
    rochers.push({ x, z, rayon, base, sommet: sol + hauteur, forme, rotation });
  }
  return rochers;
}

/**
 * Forme de rocher : une boule bosselée par du « bruit »,
 * aplatie en dessous, plus étroite au sommet, avec de la mousse verte sur
 * le dessus et des teintes variées. Taille « 1 » (rayon 1, hauteur 1).
 *
 * @param {number} graine - pour obtenir une forme différente
 * @returns {THREE.BufferGeometry}
 */
function creerFormeRocher(graine, simple = false) {
  // Version allégée (lot 11) : mêmes bosses (même graine), moins de facettes.
  const g = bosseler(simple ? new THREE.SphereGeometry(1, 10, 7) : new THREE.SphereGeometry(1, 20, 13), 0.2, 1.3, graine * 7.1);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // Dessous aplati (posé sur le sol), sommet légèrement resserré.
    if (v.y < -0.35) v.y = -0.35 + (v.y + 0.35) * 0.15;
    const resserre = 1 - Math.max(0, v.y) * 0.18;
    p.setXYZ(i, v.x * resserre, (v.y + 0.38) / 1.38, v.z * resserre); // y ramené entre ~0 et 1
  }
  g.computeVertexNormals();
  // Couleurs : gris chaud tacheté, mousse sur les parties tournées vers le ciel.
  const n = g.getAttribute('normal');
  const couleurs = [];
  const c = new THREE.Color();
  const gris = new THREE.Color('#b3ada3');
  const grisFonce = new THREE.Color('#8f897f');
  const mousse = new THREE.Color('#7fa356');
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    c.copy(gris).lerp(grisFonce, bruit(v.x * 3 + graine, v.y * 3, v.z * 3));
    c.lerp(mousse, Math.max(0, n.getY(i) - 0.55) * 2 * bruit(v.x * 4, v.z * 4, graine));
    couleurs.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(couleurs, 3));
  return g;
}

/**
 * Crée les rochers : leurs cylindres de collision (récoltables à la
 * pioche, pour la pierre) et leur dessin, en « paquets » instanciés
 * (un par forme et par zone de l'île).
 *
 * @param {Rocher[]} rochers - résultat de placerRochers()
 * @returns {{cylindres: import('../collisions.js').Cylindre[], objet: THREE.Group, animer: (dt:number) => void}}
 */
export function creerRochers(rochers) {
  const groupe = new THREE.Group();
  // Les couleurs sont dans la forme (gris tacheté, mousse) ; la teinte de
  // chaque rocher (teinter() plus bas) les éclaircit ou les assombrit un peu.
  const materiau = new THREE.MeshLambertMaterial({ vertexColors: true });
  const teinte = new THREE.Color();
  const paquets = [];
  const cylindres = [];

  for (let forme = 0; forme < 3; forme++) {
    const liste = rochers.filter((r) => r.forme === forme);
    if (liste.length === 0) continue;
    const forme3d = creerFormeRocher(100 + forme);
    // Version allégée : ombre portée, et dessin des rochers éloignés.
    const formeSimple = creerFormeRocher(100 + forme, true);
    // Un paquet par zone de l'île (voir parZones).
    for (const rangs of parZones(liste)) {
      const paquet = new InstancesAnimees(forme3d, rangs.length, materiau, true, formeSimple);
      rangs.forEach((rang, n) => {
        const r = liste[rang];
        // La forme bosselée déborde un peu de son rayon : on la réduit à 0,95×
        // pour que le personnage frôle la roche sans paraître y entrer.
        const largeur = r.rayon * 0.95;
        paquet.placer(n, { x: r.x, y: r.base, z: r.z }, r.rotation, { x: largeur, y: r.sommet - r.base, z: largeur });
        // Chaque rocher a une teinte de gris légèrement différente.
        paquet.teinter(n, teinte.setScalar(0.9 + ((rang * 37) % 10) / 100));
        // Les gros rochers demandent plus de coups (2 de plus par mètre de rayon).
        const ressource = creerRessource('rocher', { coupsEnPlus: Math.round(r.rayon * 2), visuel: { groupe: paquet, index: n } });
        cylindres.push({ x: r.x, z: r.z, rayon: r.rayon, base: r.base, sommet: r.sommet, surface: 'rocher', ressource });
      });
      paquets.push(paquet);
      groupe.add(paquet.objet);
    }
  }
  let distanceDetail = QUALITES.haute.distanceDetail;
  return {
    cylindres,
    objet: groupe,
    /**
     * Avance les tremblements et choisit, zone par zone, la version
     * détaillée (près du joueur) ou allégée (loin) des rochers.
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
