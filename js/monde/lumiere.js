/**
 * lumiere.js — L'éclairage de l'île : lumière du ciel et soleil.
 *
 * Le soleil projette de VRAIES ombres (arbres, rochers,
 * personnage, maisons). Technique : la carte graphique dessine la scène
 * vue depuis le soleil dans une image de profondeur (la « carte d'ombres »),
 * puis s'en sert pour savoir quels points sont cachés du soleil. Pour
 * rester rapide et net, cette carte ne couvre qu'un carré de 80 m autour du
 * joueur, et le suit dans ses déplacements.
 */

import * as THREE from 'three';
import { QUALITES } from '../qualite.js';
import { COUCHES } from './geometrie.js';

/** Direction d'où vient le soleil (en haut, à l'est-sud-est). */
const DIRECTION_SOLEIL = new THREE.Vector3(60, 110, 35).normalize();
/** Demi-côté du carré couvert par les ombres (m). */
const PORTEE_OMBRES = 40;

/**
 * Crée les lumières et les ajoute à la scène.
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} rendu
 * @returns {{suivre: (pieds:{x:number,y:number,z:number}) => void, reglerQualite: (qualite:'haute'|'legere') => void, lumieres: THREE.Object3D[]}}
 */
export function creerEclairage(scene, rendu) {
  rendu.shadowMap.enabled = true;
  // Bords d'ombre adoucis (plusieurs lectures de la carte par point).
  // NB : three.js 0.187 a supprimé l'ancien mode « PCFSoft » ; PCF est le bon.
  rendu.shadowMap.type = THREE.PCFShadowMap;

  // Lumière du ciel (bleutée) et reflet du sol (vert chaud) : ombres jamais noires.
  const ciel = new THREE.HemisphereLight('#d4ecff', '#7d9b5c', 1.35);
  // Soleil chaud de fin d'après-midi.
  const soleil = new THREE.DirectionalLight('#fff0cf', 2.7);
  soleil.castShadow = true;
  soleil.shadow.mapSize.set(2048, 2048);
  const c = soleil.shadow.camera;
  c.left = -PORTEE_OMBRES; c.right = PORTEE_OMBRES;
  c.top = PORTEE_OMBRES; c.bottom = -PORTEE_OMBRES;
  c.near = 1; c.far = 260;
  soleil.shadow.bias = -0.0005;     // évite les rayures (« acné » d'ombre)
  soleil.shadow.normalBias = 0.035;
  // Le soleil « voit » aussi la couche des formes simplifiées : ce sont
  // elles qui projettent l'ombre des arbres, rochers et constructions
  // (deux à quatre fois moins de triangles à dessiner, voir geometrie.js).
  c.layers.enable(COUCHES.ombre);
  scene.add(ciel, soleil, soleil.target);

  // Taille d'un pixel de la carte d'ombres, en mètres (dépend de la qualité).
  let pixel = (2 * PORTEE_OMBRES) / 2048;

  return {
    lumieres: [ciel, soleil],
    /**
     * Recentre les ombres sur le joueur. Le centre avance par sauts d'un
     * pixel de la carte d'ombres : sinon, les bords des ombres
     * « grésilleraient » quand le joueur se déplace.
     * @param {{x:number,y:number,z:number}} pieds
     */
    suivre(pieds) {
      const x = Math.round(pieds.x / pixel) * pixel;
      const z = Math.round(pieds.z / pixel) * pixel;
      soleil.target.position.set(x, pieds.y, z);
      soleil.position.set(x, pieds.y, z).addScaledVector(DIRECTION_SOLEIL, 130);
    },
    /**
     * Applique un niveau de qualité aux ombres.
     * « Haute » : carte de 2048 × 2048 pixels (4 cm par pixel).
     * « Légère » : 1024 × 1024 (8 cm par pixel), bords un peu plus flous :
     * quatre fois moins de pixels à remplir pour la carte graphique.
     * @param {'haute'|'legere'} qualite
     */
    reglerQualite(qualite) {
      const q = QUALITES[qualite];
      if (soleil.shadow.mapSize.x === q.ombres) return;
      soleil.shadow.mapSize.set(q.ombres, q.ombres);
      pixel = (2 * PORTEE_OMBRES) / q.ombres;
      // L'ancienne carte est jetée : three.js en recrée une à la bonne taille.
      if (soleil.shadow.map) {
        soleil.shadow.map.dispose();
        soleil.shadow.map = null;
      }
    },
  };
}
