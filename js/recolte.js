/**
 * recolte.js — Les règles de la récolte à la pioche : quel objet est visé,
 * le rythme des coups, ce que rapporte chaque coup, quand un objet
 * disparaît, et le stock de matériaux (l'inventaire).
 *
 * Ce fichier ne dessine rien et ne joue aucun son : il renvoie des
 * « événements » (un geste, un coup, une destruction) que main.js
 * transmet au dessin, aux sons et au HUD. On peut donc le tester sans
 * écran (voir tests/recolte.test.js).
 */

import { REGLAGES } from './reglages.js';
import { lancerRayon, retirerObstacle, distanceBoite } from './collisions.js';

/** Les trois matériaux du jeu. */
export const MATERIAUX = ['bois', 'pierre', 'metal'];

/**
 * @typedef {object} Ressource
 * @property {string} type - clé dans REGLAGES.recolte.objets (palmier, rocher…)
 * @property {string} nom - nom affiché (« Palmier »)
 * @property {'bois'|'pierre'|'metal'} materiau
 * @property {number} pv - coups restants avant disparition
 * @property {number} pvMax
 * @property {number} gain - matériau gagné à chaque coup
 * @property {{groupe: import('./monde/geometrie.js').InstancesAnimees, index:number}|null} visuel
 */

/**
 * Crée la fiche « ressource » d'un objet récoltable.
 * @param {string} type - palmier, feuillu, sapin, rocher, tonneau, ancre, coque
 * @param {object} [options]
 * @param {number} [options.coupsEnPlus] - coups supplémentaires (gros rochers)
 * @param {object} [options.visuel] - de quoi le faire trembler / disparaître
 * @returns {Ressource}
 */
export function creerRessource(type, { coupsEnPlus = 0, visuel = null } = {}) {
  const fiche = REGLAGES.recolte.objets[type];
  if (!fiche) throw new Error(`Sorte d'objet inconnue : ${type}`);
  const pvMax = fiche.coups + coupsEnPlus;
  return { type, nom: fiche.nom, materiau: fiche.materiau, pv: pvMax, pvMax, gain: fiche.gain, visuel };
}

/** Le stock de matériaux du joueur. */
export class Inventaire {
  /** @param {number} [maximum] - stock maximal par matériau */
  constructor(maximum = REGLAGES.recolte.maxParMateriau) {
    this.maximum = maximum;
    this.stock = { bois: 0, pierre: 0, metal: 0 };
  }

  /**
   * Ajoute du matériau, sans dépasser le maximum.
   * @returns {number} quantité réellement ajoutée (0 si le stock est plein)
   */
  ajouter(materiau, quantite) {
    const avant = this.stock[materiau];
    this.stock[materiau] = Math.min(this.maximum, avant + quantite);
    return this.stock[materiau] - avant;
  }
}

/**
 * Cherche l'objet récoltable visé par le viseur, à portée de pioche.
 *
 * Le rayon part de la caméra, mais on ne commence à chercher qu'à hauteur
 * du personnage : un objet situé entre la caméra et le dos du personnage
 * ne doit pas être frappé.
 *
 * @param {import('./collisions.js').Monde} monde
 * @param {{x:number,y:number,z:number}} oeil - position de la caméra
 * @param {{x:number,y:number,z:number}} direction - direction du regard (longueur 1)
 * @param {number} reculCamera - distance caméra → personnage (m)
 * @param {{x:number,y:number,z:number}} pieds - position du personnage
 * @returns {null | {objet:object, point:{x:number,y:number,z:number}, aPortee:boolean}}
 *          l'objet visé (récoltable ou non), le point touché, et s'il est à portée
 */
export function viser(monde, oeil, direction, reculCamera, pieds) {
  const depart = Math.max(0, reculCamera - 0.5);
  const origine = {
    x: oeil.x + direction.x * depart,
    y: oeil.y + direction.y * depart,
    z: oeil.z + direction.z * depart,
  };
  const portee = REGLAGES.recolte.portee;
  const poitrine = { x: pieds.x, y: pieds.y + 1.2, z: pieds.z };
  const touche = lancerRayon(monde, origine, direction, portee + 3);
  let visee = null;
  if (touche) {
    const distance = Math.hypot(touche.point.x - poitrine.x, touche.point.y - poitrine.y, touche.point.z - poitrine.z);
    // À portée… et rien entre la poitrine et l'objet (pas de coup à travers un mur).
    const aPortee = distance <= portee && degage(monde, poitrine, touche.objet, touche.point);
    visee = { objet: touche.objet, point: touche.point, aPortee };
    // Le viseur touche quelque chose à portée (objet récoltable ou mur) : c'est lui.
    if (visee.aPortee) return visee;
  }
  // Sinon, pioche « tolérante » : la caméra étant décalée sur l'épaule, le
  // viseur peut frôler un tronc fin juste devant le personnage. On prend
  // alors l'objet récoltable le plus proche DEVANT lui et à portée.
  return objetDevant(monde, poitrine, direction, portee) || visee;
}

/** Demi-angle du cône dans lequel la pioche « tolérante » cherche un objet. */
const COS_CONE = Math.cos((35 * Math.PI) / 180);

/**
 * Objet récoltable le plus proche, devant le personnage (dans un cône de
 * ±35° autour du regard) et à portée de pioche.
 * @returns {null | {objet:object, point:{x:number,y:number,z:number}, aPortee:true}}
 */
function objetDevant(monde, poitrine, direction, portee) {
  const longueur = Math.hypot(direction.x, direction.z) || 1;
  const fx = direction.x / longueur;
  const fz = direction.z / longueur;
  let meilleur = null;
  let distanceMin = portee;

  /** Évalue un candidat dont le point le plus proche est (px, pz). */
  function candidat(objet, px, pz, cx, cz) {
    if (poitrine.y < objet.base - 0.5 || poitrine.y > objet.sommet + 1.5) return;
    const distance = Math.hypot(px - poitrine.x, pz - poitrine.z);
    if (distance >= distanceMin) return;
    // Le centre de l'objet doit être devant (dans le cône du regard).
    const vx = cx - poitrine.x, vz = cz - poitrine.z;
    const v = Math.hypot(vx, vz) || 1;
    if ((vx * fx + vz * fz) / v < COS_CONE && distance > 0.3) return;
    distanceMin = distance;
    const y = Math.min(Math.max(poitrine.y, objet.base), objet.sommet);
    meilleur = { objet, point: { x: px, y, z: pz }, aPortee: true };
  }

  for (const c of monde.cylindres) {
    if (!c.ressource) continue;
    const dx = poitrine.x - c.x, dz = poitrine.z - c.z;
    const d = Math.hypot(dx, dz) || 1;
    candidat(c, c.x + (dx / d) * c.rayon, c.z + (dz / d) * c.rayon, c.x, c.z);
  }
  for (const b of monde.boites) {
    if (!b.ressource) continue;
    const p = distanceBoite(b, poitrine.x, poitrine.z);
    candidat(b, p.x, p.z, b.x, b.z);
  }
  return meilleur && degage(monde, poitrine, meilleur.objet, meilleur.point) ? meilleur : null;
}

/**
 * Vrai si rien ne se trouve entre la poitrine du personnage et le point
 * visé sur l'objet (sinon la pioche traverserait un mur).
 */
function degage(monde, poitrine, objet, point) {
  const vers = { x: point.x - poitrine.x, y: point.y - poitrine.y, z: point.z - poitrine.z };
  const distance = Math.hypot(vers.x, vers.y, vers.z);
  if (distance <= 0.05) return true;
  const sens = { x: vers.x / distance, y: vers.y / distance, z: vers.z / distance };
  const obstacle = lancerRayon(monde, poitrine, sens, distance - 0.05);
  return !obstacle || obstacle.objet === objet;
}

export class Recolte {
  /**
   * @param {import('./collisions.js').Monde} monde
   * @param {Inventaire} [inventaire]
   */
  constructor(monde, inventaire = new Inventaire()) {
    this.monde = monde;
    this.inventaire = inventaire;
    this.emplacement = 1;   // 1 = pioche en main ; 2 et 3 = vides (armes au lot 4)
    this.attente = 0;       // temps avant de pouvoir donner un nouveau coup
    this.impactDans = -1;   // temps avant l'impact du geste en cours (-1 : aucun)
  }

  /** Vrai si la pioche est en main. */
  get piocheEnMain() {
    return this.emplacement === 1;
  }

  /**
   * Change l'objet en main (touches 1, 2, 3 ou molette).
   * @param {number} numero - 1, 2 ou 3
   */
  choisirEmplacement(numero) {
    if (numero < 1 || numero > 3 || numero === this.emplacement) return;
    this.emplacement = numero;
    this.impactDans = -1; // ranger la pioche annule le coup en cours
  }

  /**
   * Avance le temps : déclenche les gestes et résout les impacts.
   *
   * @param {number} dt - secondes
   * @param {boolean} boutonEnfonce - clic gauche maintenu
   * @param {() => ReturnType<typeof viser>} cible - donne la cible visée
   *        au moment de l'impact
   * @returns {object[]} événements : {type:'geste'}, {type:'rate'},
   *          {type:'coup', objet, ressource, point, gain, detruit}
   */
  mettreAJour(dt, boutonEnfonce, cible) {
    const evenements = [];
    this.attente = Math.max(0, this.attente - dt);

    // Nouveau geste si le bouton est enfoncé et la pioche prête.
    if (boutonEnfonce && this.piocheEnMain && this.attente === 0 && this.impactDans < 0) {
      const r = REGLAGES.recolte;
      this.attente = r.cadence;
      this.impactDans = r.delaiImpact;
      evenements.push({ type: 'geste' });
    }

    // Impact : on regarde ce qui est visé À CET INSTANT.
    if (this.impactDans >= 0) {
      this.impactDans -= dt;
      if (this.impactDans < 0) evenements.push(this.frapper(cible()));
    }
    return evenements;
  }

  /**
   * Résout un coup de pioche sur la cible.
   * @param {ReturnType<typeof viser>} visee
   */
  frapper(visee) {
    if (!visee || !visee.aPortee) return { type: 'rate' };
    const ressource = visee.objet.ressource;
    // Mur de maison, plancher… : la pioche rebondit, sans rien rapporter.
    if (!ressource) return { type: 'coup', objet: visee.objet, ressource: null, point: visee.point, gain: 0, detruit: false };

    ressource.pv -= 1;
    const gain = this.inventaire.ajouter(ressource.materiau, ressource.gain);
    const detruit = ressource.pv <= 0;
    if (detruit) retirerObstacle(this.monde, visee.objet);
    return { type: 'coup', objet: visee.objet, ressource, point: visee.point, gain, detruit };
  }
}
