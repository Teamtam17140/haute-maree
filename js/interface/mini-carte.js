/**
 * mini-carte.js — La petite carte en coin d'écran, pendant la partie.
 *
 * Elle montre :
 *  - l'île vue de dessus (mêmes couleurs que la carte d'atterrissage) ;
 *  - en bleu, ce qui est déjà sous l'eau ;
 *  - en rayures orange, ce que la PROCHAINE montée va engloutir : c'est
 *    là qu'il ne faut pas rester ;
 *  - le joueur : une flèche blanche tournée dans la direction du regard.
 * Les bots n'y figurent pas (ce serait tricher).
 *
 * Pour rester léger : les zones sont recalculées seulement quand la
 * hauteur de l'eau change, et la carte n'est redessinée que 10 fois par
 * seconde.
 */

import { versCarte, versMonde, couleurSol } from './carte-atterrissage.js';

/** Points par côté de la mini-carte. */
const N = 96;

/**
 * Classe chaque point : 0 = au sec, 1 = bientôt inondé, 2 = déjà sous l'eau.
 * Fonction pure (vérifiée par les tests).
 * @param {Float32Array|number[]} hauteurs
 * @param {number} niveauActuel - hauteur de l'eau maintenant
 * @param {number} niveauProchain - hauteur après la prochaine montée
 * @returns {Uint8Array}
 */
export function zonesInondees(hauteurs, niveauActuel, niveauProchain) {
  const zones = new Uint8Array(hauteurs.length);
  for (let k = 0; k < hauteurs.length; k++) {
    const h = hauteurs[k];
    zones[k] = h < niveauActuel ? 2 : h < niveauProchain ? 1 : 0;
  }
  return zones;
}

export class MiniCarte {
  /**
   * @param {HTMLCanvasElement} toile
   * @param {import('../monde/ile.js').Terrain} terrain
   */
  constructor(toile, terrain) {
    this.toile = toile;
    this.hauteurs = new Float32Array(N * N);
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const { x, z } = versMonde((i + 0.5) / N, (j + 0.5) / N);
        this.hauteurs[j * N + i] = terrain.hauteur(x, z);
      }
    }
    this.image = document.createElement('canvas'); // l'île et ses zones (N × N)
    this.image.width = this.image.height = N;
    this.niveaux = '';     // niveaux déjà dessinés (pour ne pas refaire le calcul)
    this.attente = 0;      // temps avant le prochain dessin
  }

  /** Redessine l'île et ses zones (quand l'eau a changé de hauteur). */
  dessinerZones(niveauActuel, niveauProchain) {
    const zones = zonesInondees(this.hauteurs, niveauActuel, niveauProchain);
    const c = this.image.getContext('2d');
    const img = c.createImageData(N, N);
    for (let k = 0; k < N * N; k++) {
      const i = k % N, j = Math.floor(k / N);
      let couleur;
      if (zones[k] === 2) couleur = this.hauteurs[k] < 0 ? couleurSol(this.hauteurs[k]) : [47, 134, 200]; // mer, ou île engloutie
      else if (zones[k] === 1 && (i + j) % 6 < 3) couleur = [255, 140, 40];                             // rayures orange
      else couleur = couleurSol(this.hauteurs[k]);
      img.data.set([couleur[0], couleur[1], couleur[2], 255], k * 4);
    }
    c.putImageData(img, 0, 0);
  }

  /**
   * Met la mini-carte à jour (au plus 10 fois par seconde).
   * @param {number} dt
   * @param {{x:number, z:number}} position - du joueur
   * @param {number} lacet - direction du regard
   * @param {number} niveauActuel
   * @param {number} niveauProchain
   */
  mettreAJour(dt, position, lacet, niveauActuel, niveauProchain) {
    this.attente -= dt;
    if (this.attente > 0) return;
    this.attente = 0.1;
    const cle = `${niveauActuel.toFixed(1)}|${niveauProchain.toFixed(1)}`;
    if (cle !== this.niveaux) {
      this.niveaux = cle;
      this.dessinerZones(niveauActuel, niveauProchain);
    }
    const c = this.toile.getContext('2d');
    const T = this.toile.width;
    c.imageSmoothingEnabled = true;
    c.drawImage(this.image, 0, 0, T, T);
    // Le joueur : flèche blanche cerclée de sombre, pointe vers le regard
    // (« avancer » = direction (−sin, −cos) ; le haut de la carte est −z).
    const p = versCarte(position.x, position.z);
    c.save();
    c.translate(p.u * T, p.v * T);
    c.rotate(-lacet);
    c.beginPath();
    c.moveTo(0, -9); c.lineTo(6, 6); c.lineTo(0, 3); c.lineTo(-6, 6); c.closePath();
    c.fillStyle = '#ffffff';
    c.strokeStyle = '#0b3d5c';
    c.lineWidth = 2;
    c.fill(); c.stroke();
    c.restore();
  }
}
