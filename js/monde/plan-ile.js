/**
 * plan-ile.js — Le « plan cadastral » de l'île : où se trouvent les
 * maisons, la forêt, les épaves. Les emplacements ont été choisis à la main
 * sur les zones plates de l'île (voir JOURNAL.md, lot 2).
 *
 * Repères : x vers l'est, z vers le sud (le point de départ est sur la
 * plage sud, vers z = +57). Distances en mètres, angles en radians.
 */

/**
 * @typedef {object} PlanMaison
 * @property {number} x - centre de la maison
 * @property {number} z
 * @property {number} angle - rotation : 0 = porte vers le sud (+z)
 * @property {number} largeur - dimension extérieure le long de la façade (m)
 * @property {number} profondeur - dimension extérieure de l'avant à l'arrière (m)
 * @property {string} murs - couleur des murs
 * @property {string} toit - couleur du toit
 * @property {number} village - 0 = Village des Pêcheurs, 1 = Hameau des Prés
 */

/**
 * Oriente une maison pour que sa porte regarde un point (la place du
 * village), ce qui donne un hameau cohérent.
 */
function versLaPlace(x, z, place) {
  return Math.atan2(place.x - x, place.z - z);
}

const PLACE_PECHEURS = { x: 48, z: 5 };
const PLACE_HAMEAU = { x: -38, z: -25 };

/** Les deux hameaux : le village de pêcheurs (est) et le hameau des Prés (ouest). */
export const VILLAGES = [
  { nom: 'Village des Pêcheurs', ...PLACE_PECHEURS },
  { nom: 'Hameau des Prés', ...PLACE_HAMEAU },
];

/** @type {PlanMaison[]} */
export const MAISONS = [
  // Village des Pêcheurs : maisons pastel, toits bleus.
  { x: 41, z: 1, largeur: 7, profondeur: 6, murs: '#f6efe1', toit: '#3f7cc4' },
  { x: 55, z: 9, largeur: 6.5, profondeur: 6, murs: '#ffe39a', toit: '#3f7cc4' },
  { x: 46, z: 15, largeur: 7, profondeur: 6.5, murs: '#cfeee8', toit: '#c95b3e' },
  { x: 51, z: -6, largeur: 6.5, profondeur: 6, murs: '#ffd1c7', toit: '#3f7cc4' },
  // Hameau des Prés : murs clairs, toits de tuiles.
  { x: -43, z: -12, largeur: 7, profondeur: 6, murs: '#fff6e4', toit: '#c95b3e' },
  { x: -33, z: -19, largeur: 6.5, profondeur: 6, murs: '#e6f1ff', toit: '#b4492f' },
  { x: -43, z: -31, largeur: 7, profondeur: 6.5, murs: '#f3e2ff', toit: '#c95b3e' },
  { x: -31, z: -38, largeur: 6.5, profondeur: 6, murs: '#fff1c9', toit: '#8a5a3c' },
].map((m, n) => ({
  ...m,
  village: n < 4 ? 0 : 1, // indice dans VILLAGES
  angle: versLaPlace(m.x, m.z, n < 4 ? PLACE_PECHEURS : PLACE_HAMEAU),
}));

/**
 * Zones de forêt : les feuillus s'y regroupent.
 * [centre x, centre z, rayon, nombre d'arbres]
 */
export const FORETS = [
  [-14, -42, 20, 45], // la grande forêt du nord
  [-18, 26, 13, 22],  // le bosquet du sud
  [18, 30, 10, 12],   // le petit bois de la colline est
];

/**
 * Rayon de terrain aplani autour d'une maison (au-delà, raccord en pente
 * douce). La marge de 3 m couvre au moins un triangle entier du terrain
 * (grille de 2 m) au-delà des murs : le sol est parfaitement plat sous
 * toute la maison.
 */
export function rayonPlat(maison) {
  return Math.hypot(maison.largeur, maison.profondeur) / 2 + 3;
}

/** Largeur de la bande de raccord entre le terrain plat et le relief naturel. */
export const RACCORD_PLAT = 5;

/**
 * Vrai si (x, z) est trop près d'une maison pour y poser un arbre, un
 * rocher ou une épave.
 * @param {number} marge - distance supplémentaire à garder (m)
 */
export function presDUneMaison(x, z, marge) {
  return MAISONS.some((m) => Math.hypot(x - m.x, z - m.z) < rayonPlat(m) + marge);
}
