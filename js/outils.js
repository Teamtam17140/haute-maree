/**
 * outils.js — Petites fonctions mathématiques réutilisées partout.
 *
 * Elles ne dépendent de rien d'autre : faciles à tester et à comprendre.
 */

/**
 * Bloque une valeur entre un minimum et un maximum.
 * Exemple : borner(12, 0, 10) donne 10.
 */
export function borner(valeur, min, max) {
  return valeur < min ? min : valeur > max ? max : valeur;
}

/**
 * Mélange deux valeurs : t = 0 donne a, t = 1 donne b, t = 0,5 le milieu.
 */
export function melanger(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Transition douce de 0 à 1 quand x passe de debut à fin (courbe en « S »).
 * Utile pour dessiner des plages et des collines aux bords arrondis.
 */
export function transitionDouce(debut, fin, x) {
  const t = borner((x - debut) / (fin - debut), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Convertit des degrés en radians (l'unité d'angle des calculs). */
export function enRadians(degres) {
  return (degres * Math.PI) / 180;
}

/**
 * « Bruit » : une valeur entre 0 et 1 qui varie doucement d'un point à
 * l'autre, comme des nuages ou des taches de mousse. Sert à varier les
 * couleurs de l'herbe et la forme des rochers de façon naturelle.
 * Même point → même valeur (aucun hasard).
 *
 * @param {number} x
 * @param {number} y
 * @param {number} [z]
 * @returns {number} entre 0 et 1
 */
export function bruit(x, y, z = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  // Courbe douce entre deux points de la grille.
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const coin = (i, j, k) => {
    // Valeur « au hasard » mais fixe pour chaque coin de la grille.
    let h = Math.imul(xi + i, 374761393) ^ Math.imul(yi + j, 668265263) ^ Math.imul(zi + k, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const x00 = melanger(coin(0, 0, 0), coin(1, 0, 0), u);
  const x10 = melanger(coin(0, 1, 0), coin(1, 1, 0), u);
  const x01 = melanger(coin(0, 0, 1), coin(1, 0, 1), u);
  const x11 = melanger(coin(0, 1, 1), coin(1, 1, 1), u);
  return melanger(melanger(x00, x10, v), melanger(x01, x11, v), w);
}

/**
 * Crée un générateur de nombres « pseudo-aléatoires » reproductible :
 * avec la même graine, on obtient toujours la même suite de nombres.
 * Ainsi l'île et ses rochers sont identiques à chaque partie (et dans
 * les tests). Algorithme « mulberry32 », court et bien connu.
 *
 * @param {number} graine - un nombre entier quelconque
 * @returns {() => number} fonction qui renvoie un nombre entre 0 et 1
 */
export function creerAleatoire(graine) {
  let etat = graine >>> 0;
  return function aleatoire() {
    etat = (etat + 0x6d2b79f5) >>> 0;
    let t = etat;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
