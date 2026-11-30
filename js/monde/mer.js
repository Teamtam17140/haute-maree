/**
 * mer.js — La mer qui entoure l'île et l'écume le long du rivage.
 *
 * La mer : une grande surface légèrement transparente (on devine le sable
 * sous l'eau près du bord) et brillante, qui ondule. Le calcul
 * des vagues est fait directement par la carte graphique (petit programme
 * « shader » ajouté au matériau), ce qui ne coûte presque rien.
 *
 * L'écume : une bande blanche, posée sur l'eau là où le terrain affleure,
 * qui « respire » doucement au rythme des vagues.
 *
 * Les vagues sont seulement visuelles (quelques centimètres) : pour le jeu,
 * le niveau de la mer reste REGLAGES.ile.niveauMer. Il montera au lot 5.
 */

import * as THREE from 'three';
import { REGLAGES } from '../reglages.js';
import { transitionDouce } from '../outils.js';

/** Horloge partagée avec la carte graphique, mise à jour à chaque image. */
const tempsVagues = { value: 0 };

/**
 * Fabrique une grande surface ronde découpée en anneaux : fine près de
 * l'île (où l'on voit les vagues), grossière au large (où personne ne
 * regarde de près). On économise ainsi beaucoup de facettes.
 * @returns {THREE.BufferGeometry}
 */
function creerSurfaceRonde() {
  const rayons = [];
  for (let r = 0; r <= 200; r += 3) rayons.push(r);
  rayons.push(240, 300, 380, 480, 600, 720);
  const secteurs = 128;
  const positions = [];
  for (const r of rayons) {
    for (let s = 0; s < secteurs; s++) {
      const angle = (s / secteurs) * Math.PI * 2;
      positions.push(Math.cos(angle) * r, 0, Math.sin(angle) * r);
    }
  }
  const indices = [];
  for (let i = 0; i < rayons.length - 1; i++) {
    for (let s = 0; s < secteurs; s++) {
      const a = i * secteurs + s;
      const b = i * secteurs + ((s + 1) % secteurs);
      const c = a + secteurs;
      const d = b + secteurs;
      indices.push(a, b, c, b, d, c); // ordre choisi pour que la face regarde le ciel
    }
  }
  const geometrie = new THREE.BufferGeometry();
  geometrie.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometrie.setIndex(indices);
  geometrie.computeVertexNormals();
  return geometrie;
}

/**
 * Fabrique la surface de la mer : lisse, légèrement transparente, et
 * brillante (les reflets du soleil scintillent). Chaque sommet monte et
 * descend selon trois ondulations qui se croisent, et la pente des vagues
 * oriente les reflets ; tout est calculé par la carte graphique.
 * La mer n'écrit pas sa profondeur : l'écume, dessinée juste après, reste
 * visible même quand une vague passe un peu au-dessus d'elle.
 * @returns {THREE.Mesh}
 */
export function creerMer() {
  const materiau = new THREE.MeshPhongMaterial({
    color: '#23aed6', specular: '#ffffff', shininess: 90,
    transparent: true, opacity: 0.82, depthWrite: false,
  });
  materiau.onBeforeCompile = (shader) => {
    shader.uniforms.uTemps = tempsVagues;
    // Les vagues s'apaisent au large (atténuation au-delà de 150 m).
    const vague = `
      float attenuation = 1.0 - smoothstep(150.0, 230.0, length(position.xz));
      float px = position.x, pz = position.z, t = uTemps;`;
    shader.vertexShader = 'uniform float uTemps;\n' + shader.vertexShader
      .replace('#include <beginnormal_vertex>', `${vague}
      // Pente des vagues (dérivées de la hauteur), exagérée pour les reflets.
      float penteX = (cos(px * 0.09 + t * 1.1) * 0.045 + cos((px + pz) * 0.21 + t * 1.7) * 0.042) * 0.14 * attenuation * 6.0;
      float penteZ = (cos(pz * 0.12 - t * 0.8) * 0.042 + cos((px + pz) * 0.21 + t * 1.7) * 0.042) * 0.14 * attenuation * 6.0;
      vec3 objectNormal = normalize(vec3(-penteX, 1.0, -penteZ));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.y += (sin(px * 0.09 + t * 1.1) * 0.5 + sin(pz * 0.12 - t * 0.8) * 0.35
                      + sin((px + pz) * 0.21 + t * 1.7) * 0.2) * 0.14 * attenuation;`);
  };
  materiau.customProgramCacheKey = () => 'mer';
  const mer = new THREE.Mesh(creerSurfaceRonde(), materiau);
  mer.position.y = REGLAGES.ile.niveauMer;
  mer.renderOrder = 1; // dessinée après le terrain, pour la transparence
  mer.receiveShadow = true;
  return mer;
}

/**
 * Forme de l'écume pour un niveau d'eau donné : des carrés blancs posés
 * sur l'eau, uniquement là où le fond est proche de la surface. Plus le
 * fond est loin de la surface, plus l'écume est transparente.
 *
 * @param {import('./ile.js').Terrain} terrain
 * @param {number} niveau - hauteur de l'eau
 * @returns {THREE.BufferGeometry}
 */
function formeEcume(terrain, niveau) {
  const { cases, pas, etendue } = terrain;
  const positions = [];
  const couleurs = []; // rouge, vert, bleu, opacité pour chaque sommet

  /** Opacité de l'écume selon l'altitude du fond à cet endroit. */
  const opacite = (h) => 1 - transitionDouce(0, 0.9, Math.abs(h - niveau));

  for (let j = 0; j < cases; j++) {
    for (let i = 0; i < cases; i++) {
      const h00 = terrain.altitudePoint(i, j), h10 = terrain.altitudePoint(i + 1, j);
      const h01 = terrain.altitudePoint(i, j + 1), h11 = terrain.altitudePoint(i + 1, j + 1);
      const min = Math.min(h00, h10, h01, h11), max = Math.max(h00, h10, h01, h11);
      if (min > niveau + 0.4 || max < niveau - 0.9) continue; // loin du rivage
      const x0 = -etendue + i * pas, z0 = -etendue + j * pas;
      const coins = [[x0, z0, h00], [x0 + pas, z0 + pas, h11], [x0 + pas, z0, h10],
                     [x0, z0, h00], [x0, z0 + pas, h01], [x0 + pas, z0 + pas, h11]];
      for (const [x, z, h] of coins) {
        positions.push(x, 0, z);
        couleurs.push(1, 1, 1, opacite(h));
      }
    }
  }
  const geometrie = new THREE.BufferGeometry();
  geometrie.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometrie.setAttribute('color', new THREE.Float32BufferAttribute(couleurs, 4));
  return geometrie;
}

/**
 * Fabrique l'écume le long du rivage.
 * @param {import('./ile.js').Terrain} terrain
 * @param {number} [niveau] - hauteur de l'eau
 * @returns {THREE.Mesh}
 */
export function creerEcume(terrain, niveau = REGLAGES.ile.niveauMer) {
  const materiau = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7, depthWrite: false });
  const ecume = new THREE.Mesh(formeEcume(terrain, niveau), materiau);
  ecume.userData = { terrain, niveau, visibilite: 1 };
  ecume.position.y = niveau + 0.06;
  ecume.renderOrder = 1.5; // après la mer
  return ecume;
}

/**
 * Redessine l'écume le long du nouveau rivage (après une montée de la marée).
 * @param {THREE.Mesh} ecume
 * @param {number} niveau
 */
export function deplacerEcume(ecume, niveau) {
  if (Math.abs(ecume.userData.niveau - niveau) < 0.01) return;
  ecume.geometry.dispose();
  ecume.geometry = formeEcume(ecume.userData.terrain, niveau);
  ecume.userData.niveau = niveau;
}

/**
 * Anime la mer et l'écume, à chaque image.
 * @param {THREE.Mesh} mer
 * @param {THREE.Mesh} ecume
 * @param {number} temps - secondes écoulées depuis le lancement
 * @param {number} niveau - hauteur actuelle de l'eau
 * @param {boolean} enMontee - vrai pendant une montée : l'écume s'efface
 *        (elle serait au mauvais endroit) puis revient au nouveau rivage
 * @param {number} dt
 */
export function animerMer(mer, ecume, temps, niveau, enMontee, dt) {
  tempsVagues.value = temps;
  mer.position.y = niveau;
  const d = ecume.userData;
  d.visibilite = Math.max(0, Math.min(1, d.visibilite + (enMontee ? -dt * 2 : dt)));
  ecume.visible = d.visibilite > 0;
  // L'écume monte et descend légèrement et s'éclaircit par moments :
  // le sable l'avale puis la découvre, comme une vague qui va et vient.
  ecume.position.y = d.niveau + 0.04 + Math.sin(temps * 0.9) * 0.07;
  ecume.material.opacity = (0.65 + Math.sin(temps * 0.9 + 0.6) * 0.22) * d.visibilite;
}
