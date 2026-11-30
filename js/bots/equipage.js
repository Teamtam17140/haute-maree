/**
 * equipage.js — Les dix adversaires : leur nom et leur tenue.
 *
 * Créations originales sur le thème de la mer (aucun nom ni personnage
 * repris d'un jeu ou d'un dessin animé). Chaque bot a une couleur de veste
 * bien à lui et un couvre-chef, pour qu'on les reconnaisse de loin.
 *
 * Couvre-chefs possibles : 'casquette', 'bonnet', 'bandana', 'tricorne'
 * (dessinés dans monde/modele-bot.js).
 */

/**
 * @typedef {object} Membre
 * @property {string} nom
 * @property {string} veste
 * @property {string} pantalon
 * @property {string} peau
 * @property {'casquette'|'bonnet'|'bandana'|'tricorne'} chapeau
 * @property {string} couleurChapeau
 */

/** @type {Membre[]} */
export const EQUIPAGE = [
  { nom: 'Capitaine Crabe', veste: '#d9412b', pantalon: '#3a2f45', peau: '#f2b48a', chapeau: 'tricorne', couleurChapeau: '#2a2530' },
  { nom: 'Tata Méduse', veste: '#f48fb1', pantalon: '#5b4a8a', peau: '#f6c9a8', chapeau: 'bonnet', couleurChapeau: '#9c6ade' },
  { nom: 'Pépé Palourde', veste: '#d8c3a0', pantalon: '#4f5b66', peau: '#e8a87c', chapeau: 'casquette', couleurChapeau: '#27466e' },
  { nom: 'Lili Langouste', veste: '#ff9a3d', pantalon: '#2f6b7c', peau: '#c98b62', chapeau: 'bandana', couleurChapeau: '#e8453c' },
  { nom: 'Gaston Goéland', veste: '#eef2f5', pantalon: '#6b7884', peau: '#f2b48a', chapeau: 'casquette', couleurChapeau: '#ffcf3a' },
  { nom: 'Mamie Moule', veste: '#2c3e78', pantalon: '#22263a', peau: '#f6c9a8', chapeau: 'bonnet', couleurChapeau: '#58b6c9' },
  { nom: 'Hector Homard', veste: '#9e2b25', pantalon: '#2b3440', peau: '#a86f4c', chapeau: 'bandana', couleurChapeau: '#1f1f24' },
  { nom: 'Sardine Turbo', veste: '#8fb7d6', pantalon: '#34495e', peau: '#e8a87c', chapeau: 'casquette', couleurChapeau: '#e04f7a' },
  { nom: 'Barbe-à-Sel', veste: '#2e6b4a', pantalon: '#3d3127', peau: '#c98b62', chapeau: 'tricorne', couleurChapeau: '#4a3324' },
  { nom: 'Moussaillon Marcel', veste: '#3f7cc4', pantalon: '#e9e4d8', peau: '#f2b48a', chapeau: 'bonnet', couleurChapeau: '#e8453c' },
];
