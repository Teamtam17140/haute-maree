/**
 * carte-atterrissage.js — La carte de l'île vue de dessus, pour choisir où
 * atterrir en parapluie au début de la partie.
 *
 * La carte est DESSINÉE À PARTIR DU VRAI RELIEF (une fois pour toutes) :
 * mer plus ou moins profonde, sable, prés, roche, avec un léger ombrage du
 * relief, les maisons, le nom des villages, la grande forêt et le sommet.
 * On touche (ou clique) un endroit : une marque apparaît. Un point dans
 * l'eau est refusé ; un point sur un toit est décalé juste à côté de la
 * maison.
 *
 * Les fonctions de conversion et de validation sont « pures » (sans
 * dessin) et vérifiées par tests/atterrissage.test.js.
 */

import { MAISONS, VILLAGES, FORETS } from '../monde/plan-ile.js';

/** La carte couvre de -ETENDUE à +ETENDUE mètres, en x comme en z. */
export const ETENDUE_CARTE = 92;
/** Hauteur minimale du sol pour atterrir (au-dessus de la mer du départ). */
const SOL_MINIMUM = 0.8;

/**
 * Point de la carte (u, v entre 0 et 1, depuis le coin haut-gauche) → point
 * de l'île (m). Le haut de la carte est le nord (−z).
 */
export function versMonde(u, v, etendue = ETENDUE_CARTE) {
  return { x: (u * 2 - 1) * etendue, z: (v * 2 - 1) * etendue };
}

/** Point de l'île (m) → point de la carte (u, v entre 0 et 1). */
export function versCarte(x, z, etendue = ETENDUE_CARTE) {
  return { u: (x / etendue + 1) / 2, v: (z / etendue + 1) / 2 };
}

/** Vrai si (x, z) tombe sur une maison (son toit). */
function surUneMaison(x, z) {
  return MAISONS.some((m) => Math.hypot(x - m.x, z - m.z) < Math.max(m.largeur, m.profondeur) / 2 + 0.8);
}

/**
 * Vérifie un point d'atterrissage.
 * @param {import('../monde/ile.js').Terrain} terrain
 * @returns {{x:number, z:number} | null} le point (décalé hors d'une maison
 *          si besoin), ou null s'il est dans l'eau
 */
export function validerAtterrissage(terrain, x, z) {
  if (terrain.hauteur(x, z) < SOL_MINIMUM) return null;
  if (!surUneMaison(x, z)) return { x, z };
  // Sur un toit : on cherche, en cercles de plus en plus grands, le point
  // libre le plus proche.
  for (let r = 1; r <= 12; r++) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const px = x + Math.sin(a) * r, pz = z + Math.cos(a) * r;
      if (!surUneMaison(px, pz) && terrain.hauteur(px, pz) >= SOL_MINIMUM) return { x: px, z: pz };
    }
  }
  return null;
}

/**
 * Un point au hasard sur une plage (pour la toute première partie).
 * @param {import('../monde/ile.js').Terrain} terrain
 * @param {() => number} aleatoire
 */
export function plageAuHasard(terrain, aleatoire = Math.random) {
  for (let essai = 0; essai < 40; essai++) {
    const a = aleatoire() * Math.PI * 2;
    // On part du large et on avance vers le centre jusqu'au sable sec.
    for (let r = ETENDUE_CARTE; r > 5; r -= 1) {
      const x = Math.sin(a) * r, z = Math.cos(a) * r;
      const h = terrain.hauteur(x, z);
      if (h >= 1.2) {
        const point = validerAtterrissage(terrain, x, z);
        if (point && h < 4) return point;
        break;
      }
    }
  }
  return { x: 0, z: 0 };
}

/** Couleur du sol vu de dessus selon l'altitude (mêmes teintes que l'île). */
export function couleurSol(h) {
  if (h < 0) {
    // Mer : plus sombre quand c'est profond.
    const t = Math.min(1, -h / 8);
    return [79 - 50 * t, 195 - 85 * t, 224 - 60 * t];
  }
  if (h < 1.8) return [241, 223, 166];               // sable
  if (h > 17.5) return [160, 154, 143];              // roche du sommet
  const t = Math.min(1, (h - 1.8) / 14);             // prés : plus foncés en altitude
  return [134 - 55 * t, 207 - 53 * t, 99 - 25 * t];
}

export class CarteAtterrissage {
  /**
   * @param {HTMLCanvasElement} toile - où dessiner la carte
   * @param {import('../monde/ile.js').Terrain} terrain
   */
  constructor(toile, terrain) {
    this.toile = toile;
    this.terrain = terrain;
    this.point = null;          // point choisi sur l'île {x, z}
    this.surChoix = () => {};   // appelée à chaque choix (point valide ou null)
    this.fond = this.dessinerFond();
    this.redessiner();
    toile.addEventListener('pointerdown', (e) => {
      const r = toile.getBoundingClientRect();
      const p = versMonde((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
      this.choisir(p.x, p.z);
    });
  }

  /**
   * Dessine une fois pour toutes le fond de la carte (relief, maisons,
   * noms) dans une image à part, recopiée ensuite à chaque nouvelle marque.
   */
  dessinerFond() {
    const N = 256; // points par côté pour le relief (agrandi ensuite)
    const relief = document.createElement('canvas');
    relief.width = relief.height = N;
    const c = relief.getContext('2d');
    const image = c.createImageData(N, N);
    let sommet = { h: -Infinity, x: 0, z: 0 };
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const { x, z } = versMonde((i + 0.5) / N, (j + 0.5) / N);
        const h = this.terrain.hauteur(x, z);
        if (h > sommet.h) sommet = { h, x, z };
        const [r, g, b] = couleurSol(h);
        // Ombrage du relief : éclairé depuis le nord-ouest.
        const n = this.terrain.normale(x, z);
        const lumiere = h < 0 ? 1 : Math.min(1.15, Math.max(0.7, 0.9 + (-n.x - n.z) * 0.9));
        const k = (j * N + i) * 4;
        image.data[k] = r * lumiere;
        image.data[k + 1] = g * lumiere;
        image.data[k + 2] = b * lumiere;
        image.data[k + 3] = 255;
      }
    }
    c.putImageData(image, 0, 0);

    const T = this.toile.width; // taille finale (pixels)
    const fond = document.createElement('canvas');
    fond.width = fond.height = T;
    const f = fond.getContext('2d');
    f.imageSmoothingEnabled = true;
    f.drawImage(relief, 0, 0, T, T);
    const enPixels = (x, z) => { const p = versCarte(x, z); return [p.u * T, p.v * T]; };
    const echelle = T / (2 * ETENDUE_CARTE); // pixels par mètre

    // Maisons : petits rectangles aux couleurs du toit.
    for (const m of MAISONS) {
      const [px, pz] = enPixels(m.x, m.z);
      f.save();
      f.translate(px, pz);
      f.rotate(-m.angle);
      f.fillStyle = m.toit;
      f.strokeStyle = 'rgba(0,0,0,0.35)';
      f.lineWidth = 1;
      f.fillRect((-m.largeur / 2) * echelle, (-m.profondeur / 2) * echelle, m.largeur * echelle, m.profondeur * echelle);
      f.strokeRect((-m.largeur / 2) * echelle, (-m.profondeur / 2) * echelle, m.largeur * echelle, m.profondeur * echelle);
      f.restore();
    }

    /** Une étiquette lisible (texte blanc cerné de sombre). */
    const etiquette = (texte, x, z, decalage = 0) => {
      const [px, pz] = enPixels(x, z);
      f.font = `700 ${Math.round(T / 24)}px system-ui, "Segoe UI", sans-serif`;
      f.textAlign = 'center';
      f.lineWidth = 4;
      f.strokeStyle = 'rgba(11, 61, 92, 0.85)';
      f.fillStyle = '#ffffff';
      f.strokeText(texte, px, pz + decalage);
      f.fillText(texte, px, pz + decalage);
    };
    // Placées pour ne pas se chevaucher : le village de pêcheurs sous ses
    // maisons (le sommet est juste au-dessus), le hameau au-dessus des siennes,
    // la forêt plus au nord.
    etiquette(VILLAGES[0].nom, VILLAGES[0].x, VILLAGES[0].z, T / 9);
    etiquette(VILLAGES[1].nom, VILLAGES[1].x, VILLAGES[1].z, -T / 14);
    etiquette('Grande forêt', FORETS[0][0], FORETS[0][1] - 10);
    // Le sommet : un petit triangle.
    const [sx, sz] = enPixels(sommet.x, sommet.z);
    f.fillStyle = '#ffffff';
    f.strokeStyle = '#0b3d5c';
    f.lineWidth = 2;
    f.beginPath();
    f.moveTo(sx, sz - 9); f.lineTo(sx + 8, sz + 6); f.lineTo(sx - 8, sz + 6); f.closePath();
    f.fill(); f.stroke();
    etiquette(`Sommet (${Math.round(sommet.h)} m)`, sommet.x, sommet.z, T / 22);
    this.sommet = sommet;
    return fond;
  }

  /** Recopie le fond et dessine la marque du point choisi. */
  redessiner() {
    const c = this.toile.getContext('2d');
    c.drawImage(this.fond, 0, 0);
    if (!this.point) return;
    const T = this.toile.width;
    const p = versCarte(this.point.x, this.point.z);
    const x = p.u * T, y = p.v * T;
    // Marque : un rond corail cerclé de blanc, et un halo pour la repérer.
    c.fillStyle = 'rgba(255, 107, 61, 0.25)';
    c.beginPath(); c.arc(x, y, 20, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#ff6b3d';
    c.strokeStyle = '#ffffff';
    c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill(); c.stroke();
  }

  /**
   * Choisit un point (après vérification).
   * @returns {boolean} vrai si le point est accepté
   */
  choisir(x, z) {
    const point = validerAtterrissage(this.terrain, x, z);
    if (point) {
      this.point = point;
      this.redessiner();
    }
    this.surChoix(point);
    return point !== null;
  }
}
