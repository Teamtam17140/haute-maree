/**
 * armes.js — Les règles des armes (lanceurs d'eau) : dégâts selon la
 * rareté, la distance et la tête, cadence, chargeur, recharge, munitions,
 * dispersion (le viseur qui s'écarte), ramassage et échange d'armes, et
 * trajet d'un jet d'eau dans le décor.
 *
 * Comme recolte.js et construction.js, ce fichier ne dessine rien et ne
 * joue aucun son : il calcule et renvoie des « événements » que main.js
 * transmet au dessin, aux sons et au HUD. Tests : tests/combat.test.js.
 */

import { REGLAGES } from './reglages.js';
import { lancerRayon, rayonTerrain } from './collisions.js';

/** Les trois armes et les quatre raretés, de la plus courante à la plus rare. */
export const TYPES_ARMES = ['clapotis', 'bourrasque', 'harpon'];
export const RARETES = ['commun', 'peuCommun', 'rare', 'epique'];

/**
 * @typedef {object} Arme - un exemplaire d'arme
 * @property {'clapotis'|'bourrasque'|'harpon'} type
 * @property {'commun'|'peuCommun'|'rare'|'epique'} rarete
 * @property {number} chargeur - jets restants avant de recharger
 */

/**
 * Crée une arme, chargeur plein.
 * @returns {Arme}
 */
export function creerArme(type, rarete = 'commun') {
  return { type, rarete, chargeur: REGLAGES.armes[type].chargeur };
}

/**
 * Tire une rareté au sort, selon les chances de reglages.js (45 % commun,
 * 30 % peu commun, 18 % rare, 7 % épique).
 * @param {() => number} aleatoire - nombre entre 0 et 1
 */
export function rareteAuHasard(aleatoire) {
  const total = RARETES.reduce((s, r) => s + REGLAGES.raretes[r].chance, 0);
  let tirage = aleatoire() * total;
  for (const r of RARETES) {
    tirage -= REGLAGES.raretes[r].chance;
    if (tirage < 0) return r;
  }
  return 'commun';
}

/**
 * Part des dégâts conservée à une distance donnée : 100 % jusqu'au début
 * de la chute, puis de moins en moins jusqu'à la « part restante ».
 * @param {Arme} arme
 * @param {number} distance - mètres entre le tireur et la cible
 */
export function partSelonDistance(arme, distance) {
  const [debut, fin, reste] = REGLAGES.armes[arme.type].chute;
  if (distance <= debut) return 1;
  if (distance >= fin) return reste;
  return 1 - (1 - reste) * ((distance - debut) / (fin - debut));
}

/**
 * Dégâts d'un jet (ou d'une goutte de Bourrasque), arrondis.
 * @param {Arme} arme
 * @param {number} distance
 * @param {boolean} tete - touché à la tête ?
 */
export function degatsDUnJet(arme, distance, tete) {
  const base = REGLAGES.armes[arme.type].degats * REGLAGES.raretes[arme.rarete].degats;
  const multiplicateur = tete ? REGLAGES.combat.multiplicateurTete : 1;
  return Math.round(base * partSelonDistance(arme, distance) * multiplicateur);
}

/** Durée de recharge d'une arme (les armes rares rechargent plus vite). */
export function dureeRecharge(arme) {
  return REGLAGES.armes[arme.type].recharge * REGLAGES.raretes[arme.rarete].recharge;
}

/**
 * Ce que le joueur porte côté combat : deux emplacements d'armes (2 et 3),
 * les munitions en réserve, et l'état du tir en cours (attente entre deux
 * jets, recharge, viseur écarté).
 */
export class Arsenal {
  constructor() {
    /** Armes rangées dans les emplacements 2 et 3 (null : vide). */
    this.armes = { 2: null, 3: null };
    this.munitions = { billes: 0, grenaille: 0, harpons: 0 };
    this.attente = 0;      // temps avant le prochain jet possible
    this.recharge = null;  // recharge en cours : { emplacement, reste, duree }
    this.gonflement = 0;   // écart supplémentaire du viseur dû aux tirs récents (degrés)
  }

  /** L'arme de l'emplacement donné (null pour la pioche ou un emplacement vide). */
  armeEn(emplacement) {
    return this.armes[emplacement] || null;
  }

  /**
   * Ramasse une arme : dans le premier emplacement libre ; sinon, elle
   * remplace l'arme en main (ou celle du 2 si l'on tient la pioche), qui
   * est lâchée au sol. Une arme ramassée apporte aussi des munitions en
   * réserve (autant qu'une caisse de son genre).
   *
   * @param {Arme} arme
   * @param {number} emplacementEnMain - 1, 2 ou 3
   * @returns {{emplacement:number, lachee: Arme|null}}
   */
  ramasserArme(arme, emplacementEnMain) {
    let emplacement;
    if (!this.armes[2]) emplacement = 2;
    else if (!this.armes[3]) emplacement = 3;
    else emplacement = emplacementEnMain === 3 ? 3 : 2;
    const lachee = this.armes[emplacement];
    this.armes[emplacement] = arme;
    if (this.recharge && this.recharge.emplacement === emplacement) this.recharge = null;
    const munition = REGLAGES.armes[arme.type].munition;
    this.ramasserMunitions(munition, REGLAGES.combat.caisse[munition]);
    return { emplacement, lachee };
  }

  /**
   * Ajoute des munitions, sans dépasser le maximum.
   * @returns {number} quantité réellement ajoutée
   */
  ramasserMunitions(genre, quantite) {
    const avant = this.munitions[genre];
    this.munitions[genre] = Math.min(REGLAGES.combat.munitionsMax[genre], avant + quantite);
    return this.munitions[genre] - avant;
  }

  /**
   * Lance la recharge de l'arme en main, si c'est utile et possible.
   * @returns {boolean} vrai si la recharge commence
   */
  recharger(emplacement) {
    const arme = this.armeEn(emplacement);
    if (!arme || this.recharge) return false;
    const def = REGLAGES.armes[arme.type];
    if (arme.chargeur >= def.chargeur || this.munitions[def.munition] <= 0) return false;
    const duree = dureeRecharge(arme);
    this.recharge = { emplacement, reste: duree, duree };
    return true;
  }

  /**
   * Écart actuel du tir (degrés) : de base à la hanche ou en visant,
   * agrandi en courant ou en l'air, et gonflé par les tirs récents.
   * @param {Arme} arme
   * @param {{vise:boolean, enMouvement:boolean, enLAir:boolean}} etat
   */
  dispersion(arme, etat) {
    const [hanche, visee] = REGLAGES.armes[arme.type].dispersion;
    let ecart = etat.vise ? visee : hanche;
    if (etat.enLAir) ecart *= 2;
    else if (etat.enMouvement) ecart *= REGLAGES.combat.dispersionMouvement;
    return ecart + this.gonflement;
  }

  /**
   * Avance le temps : tirs (clic maintenu), recharge, retour du viseur.
   *
   * @param {number} dt - secondes
   * @param {number} emplacement - objet en main (1 = pioche)
   * @param {boolean} gachette - clic gauche maintenu
   * @param {{vise:boolean, enMouvement:boolean, enLAir:boolean}} etat
   * @returns {object[]} événements : {type:'tir', arme, dispersion},
   *          {type:'vide'}, {type:'rechargeDebut', duree}, {type:'rechargeFin'}
   */
  mettreAJour(dt, emplacement, gachette, etat) {
    const evenements = [];
    this.attente = Math.max(0, this.attente - dt);
    this.gonflement = Math.max(0, this.gonflement - REGLAGES.combat.retourDispersion * dt);
    const arme = this.armeEn(emplacement);

    // Changer d'objet en main interrompt la recharge.
    if (this.recharge && this.recharge.emplacement !== emplacement) this.recharge = null;

    if (this.recharge) {
      this.recharge.reste -= dt;
      if (this.recharge.reste <= 0) {
        const def = REGLAGES.armes[arme.type];
        const pris = Math.min(def.chargeur - arme.chargeur, this.munitions[def.munition]);
        arme.chargeur += pris;
        this.munitions[def.munition] -= pris;
        this.recharge = null;
        evenements.push({ type: 'rechargeFin' });
      }
      return evenements; // pas de tir pendant la recharge
    }

    if (!arme || !gachette || this.attente > 0) return evenements;
    if (arme.chargeur <= 0) {
      // Chargeur vide : recharge automatique, sinon petit « clic ».
      if (this.recharger(emplacement)) evenements.push({ type: 'rechargeDebut', duree: this.recharge.duree });
      else { evenements.push({ type: 'vide' }); this.attente = 0.35; }
      return evenements;
    }

    const def = REGLAGES.armes[arme.type];
    evenements.push({ type: 'tir', arme, dispersion: this.dispersion(arme, etat) });
    arme.chargeur -= 1;
    this.attente = 1 / def.cadence;
    this.gonflement += REGLAGES.combat.gonflementParTir * (def.plombs > 1 ? 2 : 1);
    // Dernier jet tiré : la recharge part toute seule.
    if (arme.chargeur === 0 && this.recharger(emplacement)) {
      evenements.push({ type: 'rechargeDebut', duree: this.recharge.duree });
    }
    return evenements;
  }
}

/**
 * Direction d'un jet : la direction du viseur, écartée au hasard dans un
 * cône de « dispersion » degrés.
 * @param {{x:number,y:number,z:number}} direction - viseur (longueur 1)
 * @param {number} dispersion - degrés
 * @param {() => number} aleatoire
 */
export function ecarter(direction, dispersion, aleatoire = Math.random) {
  if (dispersion <= 0) return { ...direction };
  // Deux directions perpendiculaires au viseur, pour décaler le jet.
  const d = direction;
  const a = Math.abs(d.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
  let ux = a.y * d.z - a.z * d.y, uy = a.z * d.x - a.x * d.z, uz = a.x * d.y - a.y * d.x;
  const lu = Math.hypot(ux, uy, uz);
  ux /= lu; uy /= lu; uz /= lu;
  const vx = d.y * uz - d.z * uy, vy = d.z * ux - d.x * uz, vz = d.x * uy - d.y * ux;
  // Point au hasard dans un disque (racine carrée : répartition uniforme).
  const angle = aleatoire() * Math.PI * 2;
  const rayon = Math.tan((dispersion * Math.PI) / 180) * Math.sqrt(aleatoire());
  const x = d.x + (ux * Math.cos(angle) + vx * Math.sin(angle)) * rayon;
  const y = d.y + (uy * Math.cos(angle) + vy * Math.sin(angle)) * rayon;
  const z = d.z + (uz * Math.cos(angle) + vz * Math.sin(angle)) * rayon;
  const l = Math.hypot(x, y, z);
  return { x: x / l, y: y / l, z: z / l };
}

/**
 * Trajet d'un jet d'eau : part de la caméra (à hauteur du personnage),
 * s'arrête sur le premier obstacle ou sur le terrain. On vérifie ensuite
 * que rien ne bloque entre la poitrine du tireur et ce point (on ne tire
 * pas à travers un mur collé au personnage).
 *
 * @param {import('./collisions.js').Monde} monde
 * @param {{x:number,y:number,z:number}} oeil - position de la caméra
 * @param {{x:number,y:number,z:number}} direction - du jet (longueur 1)
 * @param {number} reculCamera - distance caméra → personnage
 * @param {{x:number,y:number,z:number}} pieds - du tireur
 * @param {number} portee
 * @param {object} [cibles] - personnages qui peuvent être touchés (joueur, bots)
 * @param {object[]} cibles.liste
 * @param {object} cibles.tireur - exclu de la liste
 * @param {typeof import('./bots/combat.js').personnageTouche} cibles.toucher
 * @returns {{point:{x:number,y:number,z:number}, objet:object|null, distance:number, touche:boolean,
 *            personnage: object|null, tete: boolean}}
 *          touche = faux si le jet se perd dans les airs (point = bout de portée) ;
 *          personnage = le joueur ou le bot touché (tete : à la tête)
 */
export function trajetDuJet(monde, oeil, direction, reculCamera, pieds, portee, cibles = null) {
  const depart = Math.max(0, reculCamera - 0.3);
  const o = { x: oeil.x + direction.x * depart, y: oeil.y + direction.y * depart, z: oeil.z + direction.z * depart };
  const max = portee + 1;
  const obstacle = lancerRayon(monde, o, direction, max);
  const sol = rayonTerrain(monde.terrain, o, direction, obstacle ? obstacle.distance : max);
  let t = max, objet = null, touche = false;
  if (sol !== null) { t = sol; touche = true; }
  else if (obstacle) { t = obstacle.distance; objet = obstacle.objet; touche = true; }
  // Un personnage devant le décor touché ? C'est lui qui prend le jet.
  let personnage = null, tete = false;
  if (cibles) {
    const p = cibles.toucher(cibles.liste, cibles.tireur, o, direction, t);
    if (p) {
      t = p.distance;
      personnage = p.personnage;
      tete = p.tete;
      objet = null;
      touche = true;
    }
  }
  let point = { x: o.x + direction.x * t, y: o.y + direction.y * t, z: o.z + direction.z * t };

  // Depuis la poitrine du tireur : un obstacle plus proche arrête le jet.
  const poitrine = { x: pieds.x, y: pieds.y + 1.35, z: pieds.z };
  const vers = { x: point.x - poitrine.x, y: point.y - poitrine.y, z: point.z - poitrine.z };
  const longueur = Math.hypot(vers.x, vers.y, vers.z);
  if (longueur > 0.1) {
    const sens = { x: vers.x / longueur, y: vers.y / longueur, z: vers.z / longueur };
    const bloque = lancerRayon(monde, poitrine, sens, longueur - 0.05);
    if (bloque && bloque.objet !== objet) {
      point = bloque.point;
      objet = bloque.objet;
      personnage = null; // le mur protège
      touche = true;
    }
  }
  const distance = Math.hypot(point.x - poitrine.x, point.y - poitrine.y, point.z - poitrine.z);
  if (distance > portee) touche = false; // trop loin : le jet retombe en gouttelettes
  return { point, objet: touche ? objet : null, distance, touche, personnage: touche ? personnage : null, tete };
}
