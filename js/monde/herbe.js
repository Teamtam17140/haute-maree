/**
 * herbe.js — Touffes d'herbe et fleurs des prés, qui
 * ondulent doucement au vent.
 *
 * Il y en a plusieurs milliers : elles sont dessinées par instanciation
 * (une seule fois pour toutes), et leur balancement est calculé par la
 * carte graphique (petit programme « shader »). Seules celles proches du
 * joueur sont dessinées (60 m en qualité Haute, 35 m en Légère).
 * Purement décoratives : elles ne gênent pas les déplacements.
 */

import * as THREE from 'three';
import { creerAleatoire, bruit } from '../outils.js';
import { presDUneMaison } from './plan-ile.js';
import { fusionner, materiauLisse } from './geometrie.js';
import { QUALITES } from '../qualite.js';

/** Horloge du vent, partagée avec la carte graphique. */
const tempsVent = { value: 0 };

/**
 * Ajoute au matériau le balancement dû au vent : plus un point est haut
 * dans la touffe, plus il bouge ; chaque touffe a son propre rythme selon
 * sa position (des « vagues » de vent parcourent le pré).
 * @param {THREE.Material} materiau
 * @param {number} amplitude - déplacement maximal en haut de la touffe (m)
 */
function ajouterVent(materiau, amplitude) {
  materiau.onBeforeCompile = (shader) => {
    shader.uniforms.uTempsVent = tempsVent;
    shader.vertexShader = 'uniform float uTempsVent;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec2 lieu = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
      float vent = sin(uTempsVent * 1.7 + lieu.x * 0.35 + lieu.y * 0.2) * 0.6
                 + sin(uTempsVent * 2.9 + lieu.y * 0.5) * 0.4;
      transformed.x += vent * ${amplitude.toFixed(3)} * position.y;
      transformed.z += vent * ${(amplitude * 0.5).toFixed(3)} * position.y;`,
    );
  };
  materiau.customProgramCacheKey = () => `vent-${amplitude}`;
}

/** Une touffe : 5 brins effilés et penchés, plus clairs au bout (15 triangles). */
function formeTouffe() {
  const morceaux = [];
  for (let k = 0; k < 5; k++) {
    const brin = new THREE.ConeGeometry(0.04, 1, 3, 1, true).translate(0, 0.5, 0);
    const angle = (k / 5) * Math.PI * 2;
    morceaux.push({
      forme: brin,
      couleur: '#3f8f36', couleurHaut: '#a6dd6e',
      position: [Math.cos(angle) * 0.06, 0, Math.sin(angle) * 0.06],
      rotation: [Math.sin(angle) * 0.35, 0, -Math.cos(angle) * 0.35],
      echelle: [1, 0.8 + (k % 3) * 0.15, 1],
    });
  }
  return fusionner(morceaux);
}

/**
 * Une fleur : tige, corolle plate à cinq pétales arrondis (une seule forme
 * découpée, 28 triangles), cœur jaune. Légère (~55 triangles en tout) : il
 * y en a des centaines.
 */
function formeFleur() {
  const corolle = new THREE.Shape();
  for (let k = 0; k < 30; k++) {
    const a = (k / 30) * Math.PI * 2;
    const r = 0.06 + 0.04 * Math.abs(Math.cos(a * 2.5)); // cinq lobes
    if (k === 0) corolle.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else corolle.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  return fusionner([
    { forme: new THREE.CylinderGeometry(0.012, 0.015, 0.3, 4, 1, true).translate(0, 0.15, 0), couleur: '#4f9a3a' },
    { forme: new THREE.ShapeGeometry(corolle).rotateX(-Math.PI / 2), couleur: '#ffffff', position: [0, 0.3, 0] },
    { forme: new THREE.SphereGeometry(0.03, 5, 3), couleur: '#ffd23f', position: [0, 0.31, 0] },
  ]);
}

/** Couleurs des fleurs (la tige et le cœur sont teintés aussi, mais peu visibles). */
const COULEURS_FLEURS = ['#ffffff', '#ffb3c7', '#b9c8ff', '#ffe08a', '#ffffff', '#f7a8ff'];

/**
 * Sème l'herbe et les fleurs sur les prés de l'île.
 * @param {import('./ile.js').Terrain} terrain
 * @param {{x:number, z:number, rayon:number}[]} occupes - troncs, rochers… à éviter
 * @returns {{objet: THREE.Group, animer: (temps:number, pieds?:{x:number,z:number}) => void, reglerPortee: (m:number) => void}}
 */
export function creerHerbe(terrain, occupes) {
  const aleatoire = creerAleatoire(17);
  const touffes = [];
  const fleurs = [];

  /** Vrai si l'endroit est un pré (ni plage, ni roche, ni village, ni obstacle). */
  function pre(x, z) {
    const h = terrain.hauteur(x, z);
    if (h < 2.0 || h > 16) return false;
    if (terrain.normale(x, z).y < 0.82) return false;
    if (presDUneMaison(x, z, 1)) return false;
    return !occupes.some((o) => Math.abs(x - o.x) < o.rayon + 0.3 && Math.abs(z - o.z) < o.rayon + 0.3);
  }

  for (let essai = 0; essai < 20000 && touffes.length < 6000; essai++) {
    const x = (aleatoire() * 2 - 1) * 80;
    const z = (aleatoire() * 2 - 1) * 80;
    // Les touffes forment des massifs : plus denses là où le bruit est fort.
    if (bruit(x * 0.08, z * 0.08, 5) < 0.35) continue;
    if (!pre(x, z)) continue;
    touffes.push({ x, z, y: terrain.hauteur(x, z) - 0.03, taille: 0.3 + aleatoire() * 0.35, angle: aleatoire() * 6.28 });
  }
  for (let essai = 0; essai < 8000 && fleurs.length < 900; essai++) {
    const x = (aleatoire() * 2 - 1) * 80;
    const z = (aleatoire() * 2 - 1) * 80;
    if (bruit(x * 0.05 + 9, z * 0.05) < 0.55 || !pre(x, z)) continue; // en taches fleuries
    fleurs.push({ x, z, y: terrain.hauteur(x, z) - 0.02, taille: 0.8 + aleatoire() * 0.6, angle: aleatoire() * 6.28, couleur: COULEURS_FLEURS[fleurs.length % COULEURS_FLEURS.length] });
  }

  const groupe = new THREE.Group();
  const materiauTouffes = materiauLisse({ side: THREE.DoubleSide });
  ajouterVent(materiauTouffes, 0.18);
  const herbe = new InstancesProches(formeTouffe(), materiauTouffes, touffes, (t, c) =>
    // Variation de vert d'une touffe à l'autre.
    c.setRGB(0.85 + bruit(t.x * 0.1, t.z * 0.1) * 0.2, 0.92 + bruit(t.x * 0.2, t.z * 0.2, 2) * 0.1, 0.85));

  const materiauFleurs = materiauLisse({ side: THREE.DoubleSide }); // corolle plate : visible des deux côtés
  ajouterVent(materiauFleurs, 0.25);
  const bouquet = new InstancesProches(formeFleur(), materiauFleurs, fleurs, (f, c) => c.set(f.couleur));

  groupe.add(herbe.maillage, bouquet.maillage);
  let portee = QUALITES.haute.porteeHerbe;
  return {
    objet: groupe,
    /**
     * @param {number} temps - secondes depuis le lancement
     * @param {{x:number, z:number}} [pieds] - position du joueur
     */
    animer(temps, pieds) {
      tempsVent.value = temps;
      if (pieds) {
        herbe.suivre(pieds.x, pieds.z, portee);
        // Les fleurs, plus petites, s'arrêtent plus tôt que l'herbe.
        bouquet.suivre(pieds.x, pieds.z, portee * 0.7);
      }
    },
    /** Change la distance d'affichage (qualité « Haute » ou « Légère »). */
    reglerPortee(metres) {
      portee = metres;
      herbe.oublier();
      bouquet.oublier();
    },
  };
}

/**
 * Indices des éléments situés à moins de « portee » mètres du point (x, z).
 * Fonction pure, vérifiée par les tests.
 * @param {{x:number, z:number}[]} liste
 * @returns {number[]}
 */
export function indicesProches(liste, x, z, portee) {
  const p2 = portee * portee;
  const resultat = [];
  for (let i = 0; i < liste.length; i++) {
    const dx = liste[i].x - x, dz = liste[i].z - z;
    if (dx * dx + dz * dz < p2) resultat.push(i);
  }
  return resultat;
}

/**
 * Un groupe de touffes (ou de fleurs) dont seules les plus proches du joueur
 * sont dessinées.
 *
 * Pourquoi : une touffe de 40 cm à 80 m fait moins d'un pixel, mais la
 * carte graphique la calcule quand même (avec son balancement). On ne
 * dessine donc que celles à portée. Pour ne pas refaire ce tri à chaque
 * image, on le refait seulement quand le joueur s'est déplacé de plus de
 * 8 m. Près de la limite, les touffes rapetissent jusqu'à disparaître dans
 * le sol : pas de brusque apparition à l'écran.
 */
class InstancesProches {
  /**
   * @param {THREE.BufferGeometry} forme
   * @param {THREE.Material} materiau
   * @param {{x:number, y:number, z:number, taille:number, angle:number}[]} elements
   * @param {(e:object, c:THREE.Color) => void} teinte - couleur de chaque élément
   */
  constructor(forme, materiau, elements, teinte) {
    this.elements = elements;
    this.maillage = new THREE.InstancedMesh(forme, materiau, elements.length);
    this.maillage.count = 0;
    // Les couleurs sont calculées une fois pour toutes, puis recopiées.
    const c = new THREE.Color();
    this.couleurs = new Float32Array(elements.length * 3);
    elements.forEach((e, i) => { teinte(e, c); c.toArray(this.couleurs, i * 3); });
    this.maillage.setColorAt(0, c); // crée le tampon de couleurs des instances
    this.centre = null; // point autour duquel le dernier tri a été fait
  }

  /** Force un nouveau tri à la prochaine image (portée changée). */
  oublier() {
    this.centre = null;
  }

  /** Refait le tri si le joueur s'est assez éloigné du dernier centre. */
  suivre(x, z, portee) {
    if (this.centre && Math.hypot(x - this.centre.x, z - this.centre.z) < 8) return;
    this.centre = { x, z };
    const m = this.maillage;
    const couleurs = m.instanceColor.array;
    let n = 0;
    for (const i of indicesProches(this.elements, x, z, portee)) {
      const e = this.elements[i];
      // Rapetissement dans les 12 derniers mètres avant la limite.
      const bord = Math.min(1, (portee - Math.hypot(e.x - x, e.z - z)) / 12);
      const t = e.taille * bord;
      _m.compose(_p.set(e.x, e.y, e.z), _q.setFromAxisAngle(_axe, e.angle), _e.set(t, t, t));
      m.setMatrixAt(n, _m);
      couleurs[n * 3] = this.couleurs[i * 3];
      couleurs[n * 3 + 1] = this.couleurs[i * 3 + 1];
      couleurs[n * 3 + 2] = this.couleurs[i * 3 + 2];
      n++;
    }
    m.count = n;
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
    // Le volume englobant change : three.js le recalculera (pour ne rien
    // dessiner quand l'herbe est hors du champ de la caméra).
    m.boundingSphere = null;
  }
}

// Objets de calcul réutilisés (pas de création à chaque tri).
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _e = new THREE.Vector3();
const _axe = new THREE.Vector3(0, 1, 0);
