/**
 * ciel.js — Le ciel en dégradé et les nuages qui dérivent lentement.
 *
 * Les nuages sont faits de « bouffées » (boules lisses et bosselées)
 * regroupées par 3 à 5. Toutes les bouffées sont dessinées en une seule
 * fois (instanciation), puis déplacées d'un poil à chaque image.
 */

import * as THREE from 'three';
import { creerAleatoire } from '../outils.js';
import { bosseler } from './geometrie.js';

/**
 * Fabrique le ciel : une immense sphère vue de l'intérieur, bleu soutenu en
 * haut et presque blanc à l'horizon (dégradé calculé une seule fois).
 * @returns {THREE.Mesh}
 */
export function creerCiel() {
  const geometrie = new THREE.SphereGeometry(900, 24, 12);
  const haut = new THREE.Color('#3a8fe0');
  const horizon = new THREE.Color('#d6f1ff');
  const couleurs = [];
  const position = geometrie.getAttribute('position');
  const c = new THREE.Color();
  for (let n = 0; n < position.count; n++) {
    // t = 0 à l'horizon, 1 tout en haut (et l'horizon prolongé en dessous).
    const t = Math.max(0, position.getY(n) / 900);
    c.copy(horizon).lerp(haut, Math.pow(t, 0.6));
    couleurs.push(c.r, c.g, c.b);
  }
  geometrie.setAttribute('color', new THREE.Float32BufferAttribute(couleurs, 3));
  const materiau = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
  return new THREE.Mesh(geometrie, materiau);
}

/** Les nuages vont de -LIMITE à +LIMITE (m) puis réapparaissent de l'autre côté. */
const LIMITE = 330;
const VITESSE_VENT = 1.6; // m/s, vers l'est

/**
 * Fabrique les nuages.
 * @returns {{objet: THREE.InstancedMesh, animer: (dt:number) => void}}
 */
export function creerNuages() {
  const aleatoire = creerAleatoire(2026);
  const bouffees = []; // { x, y, z, taille } pour chaque boule
  for (let n = 0; n < 16; n++) {
    const angle = aleatoire() * Math.PI * 2;
    const distance = 70 + aleatoire() * 230;
    const cx = Math.cos(angle) * distance;
    const cz = Math.sin(angle) * distance;
    const cy = 55 + aleatoire() * 35;
    const nombre = 3 + Math.floor(aleatoire() * 3);
    for (let b = 0; b < nombre; b++) {
      bouffees.push({
        x: cx + (b - nombre / 2) * 7 + aleatoire() * 3,
        y: cy + aleatoire() * 3 - (b === 0 || b === nombre - 1 ? 2 : 0), // bords plus bas
        z: cz + aleatoire() * 5,
        taille: (b === 0 || b === nombre - 1 ? 5 : 7.5) + aleatoire() * 3,
      });
    }
  }

  // Bouffée : boule lisse et un peu bosselée, au dessous aplati (comme les
  // cumulus), éclairée doucement (« emissive » : elle ne devient jamais grise).
  const forme = bosseler(new THREE.SphereGeometry(1, 16, 10), 0.1, 1.5, 3);
  const p = forme.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.25) p.setY(i, -0.25 + (p.getY(i) + 0.25) * 0.2);
  forme.scale(1, 0.7, 1);
  forme.computeVertexNormals();
  const materiau = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#b6d4ea', emissiveIntensity: 0.45 });
  const nuages = new THREE.InstancedMesh(forme, materiau, bouffees.length);
  nuages.instanceMatrix.setUsage(THREE.DynamicDrawUsage); // mis à jour à chaque image
  nuages.frustumCulled = false; // ils couvrent tout le ciel

  const matrice = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const echelle = new THREE.Vector3();

  /** Recalcule la place de chaque bouffée. */
  function placer() {
    bouffees.forEach((b, n) => {
      position.set(b.x, b.y, b.z);
      echelle.setScalar(b.taille);
      nuages.setMatrixAt(n, matrice.compose(position, rotation, echelle));
    });
    nuages.instanceMatrix.needsUpdate = true;
  }
  placer();

  return {
    objet: nuages,
    /** Fait dériver les nuages avec le vent. @param {number} dt - secondes */
    animer(dt) {
      for (const b of bouffees) {
        b.x += VITESSE_VENT * dt;
        if (b.x > LIMITE) b.x -= 2 * LIMITE;
      }
      placer();
    },
  };
}
