/**
 * construction.js — Les règles de la construction : la grille, la case
 * visée, le coût, le choix du matériau, et la pose des pièces (mur, rampe,
 * plateforme) dans le monde des collisions.
 *
 * Comme recolte.js, ce fichier ne dessine rien : il calcule. Le dessin
 * est dans monde/constructions.js, les tests dans tests/construction.test.js.
 *
 * LA GRILLE
 *  - À l'horizontale : des cases carrées de 4 m, alignées sur l'origine
 *    du monde (la case n° i couvre x de 4i à 4i + 4).
 *  - À la verticale : des étages de 3 m. Le relief n'étant pas plat, la
 *    hauteur de l'étage 0 est fixée par le premier morceau d'un « chantier »
 *    (là où se tiennent les pieds du joueur) ; toutes les pièces posées
 *    ensuite à moins de 10 m s'alignent dessus. Ainsi, une rampe posée au
 *    sol démarre toujours à hauteur des pieds.
 *
 * LES PIÈCES
 *  - Mur : sur le bord de la case du joueur, face à son regard.
 *  - Rampe : dans la case devant lui, montant dans la direction du regard.
 *  - Plateforme : le sol de la case devant lui.
 * Le regard est arrondi à la direction la plus proche parmi quatre (nord,
 * est, sud, ouest) : les pièces suivent toujours la grille.
 */

import { REGLAGES } from './reglages.js';
import { creerBoite, creerRampe, surfaceRampe, retirerObstacle, ajouterObstacle } from './collisions.js';
import { MATERIAUX } from './recolte.js';

/** Les quatre directions de la grille : nord (-z), est (+x), sud (+z), ouest (-x). */
export const DIRECTIONS = [
  { dx: 0, dz: -1 },
  { dx: 1, dz: 0 },
  { dx: 0, dz: 1 },
  { dx: -1, dz: 0 },
];

/** Les trois pièces, dans l'ordre des touches A, E, R. */
export const PIECES = ['mur', 'rampe', 'plateforme'];

/** Nature du sol (bruit de pas) selon le matériau de la pièce. */
const SURFACES = { bois: 'bois', pierre: 'rocher', metal: 'metal' };

/**
 * Direction de la grille la plus proche du regard.
 * @param {number} lacet - orientation de la caméra (0 = regarde vers -z)
 * @returns {number} indice dans DIRECTIONS
 */
export function directionCardinale(lacet) {
  const fx = -Math.sin(lacet);
  const fz = -Math.cos(lacet);
  if (Math.abs(fx) > Math.abs(fz)) return fx > 0 ? 1 : 3;
  return fz < 0 ? 0 : 2;
}

/**
 * @typedef {object} Cible - la pièce que l'on s'apprête à poser
 * @property {'mur'|'rampe'|'plateforme'} type
 * @property {string} cle - identifiant de l'emplacement (deux pièces ne peuvent pas avoir le même)
 * @property {number} x - centre de la pièce (vue de dessus)
 * @property {number} z
 * @property {number} angle - orientation (une rampe monte vers (sin angle, cos angle))
 * @property {number} base - altitude du bas de la pièce
 * @property {number} etage - numéro d'étage dans le chantier
 * @property {number} origine - altitude de l'étage 0 du chantier
 * @property {'bois'|'pierre'|'metal'|null} materiau - celui qui sera utilisé (null : pas assez)
 * @property {boolean} valide - vrai si la pose est possible
 * @property {null|'materiaux'|'occupe'} raison - pourquoi elle est refusée
 */

export class Construction {
  /**
   * @param {import('./collisions.js').Monde} monde - où ajouter les pièces posées
   * @param {import('./recolte.js').Inventaire} inventaire - où prendre les matériaux
   * @param {{pieces: object[], occupes: Map<string, object>}} [chantier] - registre
   *        des pièces, PARTAGÉ entre tous les constructeurs (joueur et bots) :
   *        personne ne pose une pièce là où quelqu'un d'autre en a déjà mis une
   */
  constructor(monde, inventaire, chantier = { pieces: [], occupes: new Map() }) {
    this.monde = monde;
    this.inventaire = inventaire;
    this.reglages = REGLAGES.construction;
    /** Pièce choisie (touche A, E ou R), ou null hors du mode construction. */
    this.mode = null;
    /** Toutes les pièces posées (par n'importe qui). */
    this.pieces = chantier.pieces;
    /** Emplacements déjà occupés : clé → pièce. */
    this.occupes = chantier.occupes;
  }

  /** Le registre partagé, à transmettre aux autres constructeurs. */
  get chantier() {
    return { pieces: this.pieces, occupes: this.occupes };
  }

  /**
   * Choisit une pièce ; la même touche une seconde fois quitte la construction.
   * @param {'mur'|'rampe'|'plateforme'|null} type
   */
  choisir(type) {
    this.mode = type === this.mode ? null : type;
  }

  /**
   * Matériau qui sera utilisé : le bois, puis la pierre, puis le métal,
   * selon ce qu'il reste. null si aucun ne suffit.
   * @returns {'bois'|'pierre'|'metal'|null}
   */
  materiauDisponible() {
    return MATERIAUX.find((m) => this.inventaire.stock[m] >= this.reglages.cout) || null;
  }

  /**
   * Altitude de l'étage 0 du chantier le plus proche (pièce posée à moins
   * de « porteeChantier »), ou, à défaut, celle des pieds : un nouveau
   * chantier commence.
   * @param {{x:number,y:number,z:number}} pieds
   */
  origineChantier(pieds) {
    let meilleur = null;
    let distanceMin = this.reglages.porteeChantier;
    for (const p of this.pieces) {
      const d = Math.hypot(p.x - pieds.x, p.z - pieds.z);
      if (d < distanceMin) { distanceMin = d; meilleur = p; }
    }
    return meilleur ? meilleur.origine : Math.round(pieds.y * 10) / 10;
  }

  /**
   * Calcule où irait la pièce choisie, et si on peut la poser.
   * @param {{x:number,y:number,z:number}} pieds - position du joueur
   * @param {number} lacet - orientation du regard
   * @param {'mur'|'rampe'|'plateforme'} [type] - par défaut, la pièce choisie
   * @param {object|null} [support] - ce sur quoi le joueur se tient (Joueur.objetSousLesPieds)
   * @returns {Cible|null} null hors du mode construction
   */
  cible(pieds, lacet, type = this.mode, support = null) {
    if (!type) return null;
    const { tailleCase: C, hauteurEtage: H } = this.reglages;
    const d = directionCardinale(lacet);
    const { dx, dz } = DIRECTIONS[d];
    // Debout sur une rampe, c'est SA case qui sert de repère (au bout d'une
    // rampe, les pieds peuvent déjà déborder sur la case suivante).
    const surRampe = Boolean(support && support.demi);
    const repere = surRampe ? support : pieds;
    const i = Math.floor(repere.x / C);
    const j = Math.floor(repere.z / C);
    const origine = this.origineChantier(pieds);
    // Hauteur de référence : celle où l'on arrivera en avançant d'une case.
    // Sur une rampe que l'on monte, c'est son bout le plus haut : la rampe
    // suivante continue la montée sans marche. Ailleurs (ou si l'on se
    // retourne en haut d'une rampe), c'est la hauteur des pieds.
    const reference = surRampe
      ? Math.max(pieds.y, surfaceRampe(support, support.x + dx * C, support.z + dz * C).hauteur)
      : pieds.y;
    const etage = Math.round((reference - origine) / H);
    const base = origine + etage * H;

    let cle, x, z, angle;
    if (type === 'mur') {
      // Sur le bord de la case du joueur, du côté où il regarde. La clé
      // désigne le bord lui-même : le même bord vu de la case voisine a la
      // même clé.
      if (dx !== 0) {
        const ligne = dx > 0 ? i + 1 : i;
        cle = `mur:x:${ligne}:${j}:${etage}`;
        x = ligne * C; z = (j + 0.5) * C; angle = Math.PI / 2;
      } else {
        const ligne = dz > 0 ? j + 1 : j;
        cle = `mur:z:${i}:${ligne}:${etage}`;
        x = (i + 0.5) * C; z = ligne * C; angle = 0;
      }
    } else {
      // Rampe et plateforme : dans la case devant le joueur.
      const ci = i + dx, cj = j + dz;
      cle = `${type}:${ci}:${cj}:${etage}`;
      x = (ci + 0.5) * C; z = (cj + 0.5) * C;
      angle = Math.atan2(dx, dz); // la rampe monte dans la direction du regard
    }

    const materiau = this.materiauDisponible();
    const occupe = this.occupes.has(cle);
    return {
      type, cle, x, z, angle, base, etage, origine, materiau,
      valide: !occupe && materiau !== null,
      raison: occupe ? 'occupe' : materiau === null ? 'materiaux' : null,
    };
  }

  /**
   * Pose la pièce visée : consomme les matériaux et ajoute ses formes de
   * collision au monde.
   * @param {Cible} cible
   * @returns {null | {type:string, materiau:string, x:number, z:number, angle:number, base:number, sommet:number, origine:number, obstacle:object}}
   *          la pièce posée, ou null si la pose est impossible
   */
  poser(cible) {
    if (!cible || !cible.valide) return null;
    const { tailleCase: C, hauteurEtage: H, epaisseurMur: e, cout } = this.reglages;
    this.inventaire.stock[cible.materiau] -= cout;
    const surface = SURFACES[cible.materiau];
    const commun = { construit: true, materiau: cible.materiau, surface };
    let obstacle, base = cible.base, sommet;

    if (cible.type === 'mur') {
      // Au rez-de-chaussée, le mur descend 1,2 m sous l'étage : sur un sol en
      // pente, il ne laisse pas de vide par où se glisser.
      if (cible.etage <= 0) base -= 1.2;
      sommet = cible.base + H;
      obstacle = creerBoite({ x: cible.x, z: cible.z, largeur: C, profondeur: e, angle: cible.angle, base, sommet, ...commun });
      ajouterObstacle(this.monde, obstacle, 'boites');
    } else if (cible.type === 'plateforme') {
      sommet = cible.base;
      base = sommet - e;
      obstacle = creerBoite({ x: cible.x, z: cible.z, largeur: C, profondeur: C, base, sommet, ...commun });
      ajouterObstacle(this.monde, obstacle, 'boites');
    } else {
      sommet = cible.base + H;
      obstacle = creerRampe({ x: cible.x, z: cible.z, cote: C, angle: cible.angle, base: cible.base, hauteur: H, ...commun });
      ajouterObstacle(this.monde, obstacle, 'rampes');
    }

    const pvMax = REGLAGES.solidite[cible.materiau];
    const piece = {
      type: cible.type, materiau: cible.materiau, x: cible.x, z: cible.z, angle: cible.angle,
      base, sommet, origine: cible.origine, cle: cible.cle, obstacle, pv: pvMax, pvMax,
    };
    obstacle.piece = piece; // un jet qui touche l'obstacle retrouve la pièce
    this.pieces.push(piece);
    this.occupes.set(cible.cle, piece);
    return piece;
  }

  /**
   * Abîme une pièce (tir) ; à 0 point de vie, elle casse : elle est retirée
   * du monde et son emplacement redevient libre.
   * @param {object} piece
   * @param {number} degats
   * @returns {boolean} vrai si la pièce vient de casser
   */
  endommager(piece, degats) {
    if (piece.pv <= 0) return false;
    piece.pv = Math.max(0, piece.pv - degats);
    if (piece.pv > 0) return false;
    retirerObstacle(this.monde, piece.obstacle);
    this.occupes.delete(piece.cle);
    this.pieces.splice(this.pieces.indexOf(piece), 1);
    return true;
  }
}
