/**
 * textures.js — Textures fabriquées par le code (aucune image téléchargée).
 *
 * Une « texture » est une image collée sur une surface 3D. Ici, on dessine
 * dans une petite image invisible (un « canvas ») un grain irrégulier, gris
 * clair et gris moyen, qui se répète sur le sol : il casse l'aspect
 * « couleur unie en plastique » sans détourner l'attention.
 */

import * as THREE from 'three';
import { bruit } from '../outils.js';

/**
 * Grain de sol : taches douces et petits points, répétables sans raccord
 * visible (le motif se referme sur lui-même).
 * @param {number} [taille] - côté de l'image en pixels
 * @returns {THREE.CanvasTexture}
 */
export function creerTextureGrain(taille = 256) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = taille;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(taille, taille);
  const periode = 8; // nombre de « taches » par côté : doit être entier pour boucler
  for (let y = 0; y < taille; y++) {
    for (let x = 0; x < taille; x++) {
      const u = (x / taille) * periode;
      const v = (y / taille) * periode;
      // Bruit « bouclé » : on mélange les quatre recopies du motif pour que
      // le bord droit raccorde avec le bord gauche (et le haut avec le bas).
      const a = x / taille, b = y / taille;
      const n = (bruit(u, v) * (1 - a) * (1 - b) + bruit(u - periode, v) * a * (1 - b)
        + bruit(u, v - periode) * (1 - a) * b + bruit(u - periode, v - periode) * a * b);
      const fin = bruit(u * 6, v * 6, 3); // petits points
      const valeur = 205 + n * 40 + (fin - 0.5) * 26; // reste clair : la texture assombrit à peine
      const i = (y * taille + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.min(255, valeur);
      image.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4; // reste nette quand on la regarde de biais
  return texture;
}
