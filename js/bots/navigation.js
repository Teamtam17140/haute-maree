/**
 * navigation.js — Le « GPS » des bots : une carte de l'île découpée en
 * cases de 1 m, et le calcul d'un chemin d'une case à une autre.
 *
 * 1. LA CARTE : pour chaque case, on note la hauteur du sol et si l'on peut
 *    s'y tenir (pas de tronc, de rocher, de mur ; pente pas trop raide ;
 *    pas en plein large). Pour chaque passage d'une case à sa voisine, on
 *    vérifie aussi le point du milieu : un mur fin posé entre deux cases
 *    libres bloque le passage. Quand un obstacle apparaît ou disparaît
 *    (construction, arbre abattu), seules les cases autour sont refaites.
 *
 * 2. LE CHEMIN : méthode « A* » (prononcer « A étoile »), la plus classique
 *    des jeux vidéo. On explore les cases en commençant toujours par la
 *    plus prometteuse : celle dont « distance déjà parcourue + distance à
 *    vol d'oiseau restante » est la plus petite. On trouve ainsi le plus
 *    court chemin sans explorer toute l'île. Les cases sous l'eau coûtent
 *    plus cher (on nage lentement et l'on perd de la vie) : le chemin les
 *    évite quand il le peut.
 *
 * Ce fichier ne dessine rien : il est vérifié par tests/bots.test.js.
 */

import { REGLAGES } from '../reglages.js';
import { enRadians } from '../outils.js';
import { solSous, chevaucheObstacle } from '../collisions.js';

/** Les 8 directions voisines : décalage en colonnes, en lignes, et longueur. */
const VOISINS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
];

/**
 * Rayon de dégagement des cases (m). Un peu moins que le rayon du
 * personnage (0,4) : les portes (1,6 m) restent franchissables quelle que
 * soit leur position sur la grille ; le personnage glisse de lui-même le
 * long des montants (voir collisions.js).
 */
const DEGAGEMENT = 0.3;
/** Dénivelé maximal entre deux cases voisines (m) : au-delà, c'est une falaise. */
const MARCHE_MAX = 0.9;
/** Sous cette altitude, c'est le grand large : on n'y va pas. */
const FOND_LARGE = -2.5;

export class CarteNavigation {
  /**
   * @param {import('../collisions.js').Monde} monde
   * @param {object} [options]
   * @param {number} [options.etendue] - la carte couvre de -etendue à +etendue (m)
   */
  constructor(monde, { etendue = REGLAGES.ile.etendue } = {}) {
    this.monde = monde;
    this.etendue = etendue;
    this.cotes = Math.round(2 * etendue); // cases par côté (1 m)
    const n = this.cotes * this.cotes;
    this.hauteurs = new Float32Array(n);  // hauteur du sol au centre de la case
    this.libre = new Uint8Array(n);       // 1 : on peut s'y tenir
    this.passages = new Uint8Array(n);    // bit 1 : vers l'est (i+1) ; bit 2 : vers le sud (j+1)
    this.cosPente = Math.cos(enRadians(REGLAGES.joueur.penteMax));
    // Réservoirs du calcul de chemin (réutilisés : aucune création par calcul).
    this._cout = new Float32Array(n);
    this._parent = new Int32Array(n);
    this._visite = new Uint32Array(n);    // numéro du calcul qui a vu la case
    this._ferme = new Uint32Array(n);
    this._tour = 0;
    this._tas = new TasMin(n);
    this.evaluer(-etendue, -etendue, etendue, etendue);
  }

  /** Numéro de la case qui contient (x, z), ou -1 hors de la carte. */
  caseEn(x, z) {
    const i = Math.floor(x + this.etendue), j = Math.floor(z + this.etendue);
    if (i < 0 || j < 0 || i >= this.cotes || j >= this.cotes) return -1;
    return j * this.cotes + i;
  }

  /** Centre d'une case. @returns {{x:number, z:number}} */
  centre(c) {
    return { x: (c % this.cotes) + 0.5 - this.etendue, z: Math.floor(c / this.cotes) + 0.5 - this.etendue };
  }

  /** Vrai si un personnage tient debout en (x, z), à la hauteur du sol h. */
  _pointLibre(x, z, h) {
    const j = REGLAGES.joueur;
    return !chevaucheObstacle(this.monde, { x, y: h, z }, DEGAGEMENT, j.taille, j.hauteurMarche);
  }

  /** Hauteur où l'on se tiendrait en (x, z) : terrain, plancher, rocher plat… */
  _sol(x, z) {
    const t = this.monde.terrain.hauteur(x, z);
    return solSous(this.monde, x, z, t + REGLAGES.joueur.hauteurMarche, DEGAGEMENT, REGLAGES.joueur.hauteurMarche).hauteur;
  }

  /**
   * (Re)calcule les cases d'un rectangle et leurs passages.
   * @param {number} x0 - coin (m)
   * @param {number} z0
   * @param {number} x1 - coin opposé (m)
   * @param {number} z1
   */
  evaluer(x0, z0, x1, z1) {
    const N = this.cotes;
    const i0 = Math.max(0, Math.floor(x0 + this.etendue)), i1 = Math.min(N - 1, Math.floor(x1 + this.etendue));
    const j0 = Math.max(0, Math.floor(z0 + this.etendue)), j1 = Math.min(N - 1, Math.floor(z1 + this.etendue));
    const terrain = this.monde.terrain;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const c = j * N + i;
        const { x, z } = this.centre(c);
        const h = this._sol(x, z);
        this.hauteurs[c] = h;
        const surTerrain = h - terrain.hauteur(x, z) < 0.05;
        const raide = surTerrain && terrain.normale(x, z).y < this.cosPente;
        this.libre[c] = h > FOND_LARGE && !raide && this._pointLibre(x, z, h) ? 1 : 0;
      }
    }
    // Passages : on refait aussi ceux qui partent des cases voisines du rectangle.
    for (let j = Math.max(0, j0 - 1); j <= j1; j++) {
      for (let i = Math.max(0, i0 - 1); i <= i1; i++) this._evaluerPassages(j * N + i);
    }
  }

  /** Vérifie les passages d'une case vers l'est et vers le sud. */
  _evaluerPassages(c) {
    const N = this.cotes;
    const i = c % N, j = Math.floor(c / N);
    let bits = 0;
    for (const [di, dj, bit] of [[1, 0, 1], [0, 1, 2]]) {
      if (i + di >= N || j + dj >= N) continue;
      const v = c + di + dj * N;
      if (!this.libre[c] || !this.libre[v]) continue;
      if (Math.abs(this.hauteurs[c] - this.hauteurs[v]) > MARCHE_MAX) continue;
      // Point du milieu : un mur fin entre deux cases libres bloque le passage.
      const a = this.centre(c);
      const mx = a.x + di / 2, mz = a.z + dj / 2;
      if (!this._pointLibre(mx, mz, Math.max(this.hauteurs[c], this.hauteurs[v]))) continue;
      bits |= bit;
    }
    this.passages[c] = bits;
  }

  /**
   * Un obstacle vient d'apparaître ou de disparaître : on refait la carte
   * autour de lui.
   * @param {{x:number, z:number, rayon?:number, demiX?:number, demiZ?:number}} objet
   */
  actualiser(objet) {
    const r = (objet.rayon ?? Math.hypot(objet.demiX || 0, objet.demiZ || 0)) + 1.5;
    this.evaluer(objet.x - r, objet.z - r, objet.x + r, objet.z + r);
  }

  /** Vrai si l'on peut passer directement de la case c à sa voisine (di, dj). */
  peutPasser(c, di, dj) {
    const N = this.cotes;
    const i = c % N, j = Math.floor(c / N);
    const vi = i + di, vj = j + dj;
    if (vi < 0 || vj < 0 || vi >= N || vj >= N) return false;
    const v = vj * N + vi;
    if (!this.libre[v]) return false;
    const est = (k) => (this.passages[k] & 1) !== 0;   // k → k+1
    const sud = (k) => (this.passages[k] & 2) !== 0;   // k → k+N
    const horizontal = (k, d) => (d > 0 ? est(k) : est(k - 1));
    const vertical = (k, d) => (d > 0 ? sud(k) : sud(k - N));
    if (dj === 0) return horizontal(c, di);
    if (di === 0) return vertical(c, dj);
    // Diagonale : les deux chemins en « L » doivent être possibles (pas de
    // coin de mur coupé).
    return horizontal(c, di) && vertical(c + di, dj) && vertical(c, dj) && horizontal(c + dj * N, di);
  }

  /**
   * Case libre la plus proche de (x, z), dans un rayon de « portee » cases
   * (le bot peut être tout contre un tronc, sur une case marquée bloquée).
   * @returns {number} -1 si aucune
   */
  caseLibreProche(x, z, portee = 4) {
    const depart = this.caseEn(x, z);
    if (depart >= 0 && this.libre[depart]) return depart;
    let meilleure = -1, distanceMin = Infinity;
    for (let dj = -portee; dj <= portee; dj++) {
      for (let di = -portee; di <= portee; di++) {
        const c = this.caseEn(x + di, z + dj);
        if (c < 0 || !this.libre[c]) continue;
        const p = this.centre(c);
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < distanceMin) { distanceMin = d; meilleure = c; }
      }
    }
    return meilleure;
  }

  /**
   * Cherche un chemin (méthode A*).
   * @param {{x:number, z:number}} depart
   * @param {{x:number, z:number}} arrivee
   * @param {object} [options]
   * @param {number} [options.niveauMer] - les cases plus basses coûtent plus cher (eau)
   * @param {number} [options.maxCases] - limite d'exploration (temps de calcul)
   * @returns {{x:number, z:number}[] | null} points de passage (centres des
   *          cases), du départ exclu à l'arrivée ; null si aucun chemin
   */
  chemin(depart, arrivee, { niveauMer = this.monde.niveauMer, maxCases = 40000 } = {}) {
    const debut = this.caseLibreProche(depart.x, depart.z);
    const fin = this.caseLibreProche(arrivee.x, arrivee.z);
    if (debut < 0 || fin < 0) return null;
    const N = this.cotes;
    const tour = ++this._tour;
    const tas = this._tas;
    tas.vider();
    const fi = fin % N, fj = Math.floor(fin / N);
    /** Estimation de la distance restante (« octile » : en 8 directions). */
    const estimation = (c) => {
      const dx = Math.abs((c % N) - fi), dz = Math.abs(Math.floor(c / N) - fj);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    this._cout[debut] = 0;
    this._parent[debut] = -1;
    this._visite[debut] = tour;
    tas.ajouter(debut, estimation(debut));
    let explorees = 0;
    while (tas.taille > 0) {
      const c = tas.retirer();
      if (this._ferme[c] === tour) continue;
      this._ferme[c] = tour;
      if (c === fin) return this._remonter(fin);
      if (++explorees > maxCases) return null;
      for (const [di, dj, longueur] of VOISINS) {
        if (!this.peutPasser(c, di, dj)) continue;
        const v = c + di + dj * N;
        if (this._ferme[v] === tour) continue;
        // Sous l'eau : on nage lentement et l'on perd de la vie → 4 fois plus cher.
        const prix = longueur * (this.hauteurs[v] < niveauMer - 0.05 ? 4 : 1);
        const cout = this._cout[c] + prix;
        if (this._visite[v] === tour && cout >= this._cout[v]) continue;
        this._visite[v] = tour;
        this._cout[v] = cout;
        this._parent[v] = c;
        tas.ajouter(v, cout + estimation(v));
      }
    }
    return null;
  }

  /** Reconstitue le chemin trouvé en remontant de parent en parent. */
  _remonter(fin) {
    const points = [];
    for (let c = fin; this._parent[c] !== -1; c = this._parent[c]) points.push(this.centre(c));
    return points.reverse();
  }

  /**
   * Vrai si l'on peut aller en ligne droite de a à b sans rencontrer
   * d'obstacle (essais tous les 0,3 m). Sert à « couper » les virages
   * inutiles du chemin, qui suit sinon les cases en escalier.
   */
  ligneLibre(a, b) {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(d / 0.3));
    let hAvant = this._sol(a.x, a.z);
    for (let k = 1; k <= n; k++) {
      const x = a.x + ((b.x - a.x) * k) / n, z = a.z + ((b.z - a.z) * k) / n;
      const c = this.caseEn(x, z);
      if (c < 0 || !this.libre[c]) return false;
      const h = this._sol(x, z);
      if (h - hAvant > MARCHE_MAX * 0.5 || !this._pointLibre(x, z, h)) return false;
      hAvant = h;
    }
    return true;
  }
}

/**
 * « Tas » : une file où l'on retire toujours l'élément de plus petite
 * priorité, très vite (comme une pile de copies triée au fur et à mesure).
 */
class TasMin {
  constructor(capacite) {
    this.cases = new Int32Array(capacite * 2);
    this.priorites = new Float32Array(capacite * 2);
    this.taille = 0;
  }

  vider() {
    this.taille = 0;
  }

  ajouter(c, priorite) {
    if (this.taille >= this.cases.length) return; // plein : on ignore (n'arrive pas en pratique)
    let k = this.taille++;
    // On fait remonter le nouvel élément tant que son parent est plus grand.
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (this.priorites[p] <= priorite) break;
      this.cases[k] = this.cases[p];
      this.priorites[k] = this.priorites[p];
      k = p;
    }
    this.cases[k] = c;
    this.priorites[k] = priorite;
  }

  retirer() {
    const resultat = this.cases[0];
    const c = this.cases[--this.taille];
    const priorite = this.priorites[this.taille];
    // Le dernier élément prend la tête, puis redescend à sa place.
    let k = 0;
    for (;;) {
      let e = 2 * k + 1;
      if (e >= this.taille) break;
      if (e + 1 < this.taille && this.priorites[e + 1] < this.priorites[e]) e++;
      if (this.priorites[e] >= priorite) break;
      this.cases[k] = this.cases[e];
      this.priorites[k] = this.priorites[e];
      k = e;
    }
    this.cases[k] = c;
    this.priorites[k] = priorite;
    return resultat;
  }
}
