/**
 * construire-ile.js — Assemble toute l'île : terrain, maisons, épaves,
 * rochers, arbres, herbe, mannequins d'entraînement et butin au sol.
 * Renvoie à la fois le « monde » des collisions (ce que le jeu calcule) et
 * l'objet 3D à dessiner.
 *
 * L'ordre compte : chaque élément évite ceux déjà posés.
 *   maisons (plan fixe) → zone d'entraînement → épaves → rochers → arbres
 *   → herbe → mannequins → butin
 */

import * as THREE from 'three';
import { REGLAGES } from '../reglages.js';
import { Terrain, trouverPointDepart, creerMaillageTerrain } from './ile.js';
import { creerMaisons } from './maisons.js';
import { placerEpaves, creerEpaves } from './epaves.js';
import { placerRochers, creerRochers } from './rochers.js';
import { placerArbres, creerArbres } from './arbres.js';
import { creerHerbe } from './herbe.js';
import { QUALITES } from '../qualite.js';
import { placerMannequins, zoneEntrainement, creerMannequins } from './mannequins.js';
import { placerButin, creerButin } from './butin.js';
import { indexerMonde } from '../collisions.js';

/**
 * @returns {{
 *   terrain: Terrain,
 *   depart: {x:number, z:number},
 *   monde: import('../collisions.js').Monde,
 *   objet: THREE.Group,
 *   mannequins: ReturnType<typeof creerMannequins>,
 *   butin: ReturnType<typeof creerButin>,
 *   animer: (dt:number, pieds:{x:number,y:number,z:number}, temps:number) => void,
 *   reglerQualite: (qualite:'haute'|'legere') => void,
 * }}
 */
export function construireIle() {
  const terrain = new Terrain();
  const depart = trouverPointDepart(terrain);
  // Le coin d'entraînement (mannequins et armes de départ) reste dégagé.
  const zone = zoneEntrainement(depart);
  const horsZone = (o) => Math.hypot(o.x - zone.x, o.z - zone.z) > zone.rayon + 2.5;

  const maisons = creerMaisons(terrain);
  const placesEpaves = placerEpaves(terrain, depart).filter(horsZone);
  const epaves = creerEpaves(placesEpaves);
  const rayonEpave = { tonneau: 0.5, ancre: 0.6, coque: 2.3 };
  const occupes = [zone, ...placesEpaves.map((e) => ({ x: e.x, z: e.z, rayon: rayonEpave[e.type] }))];
  const placesRochers = placerRochers(terrain, depart, occupes);
  const rochers = creerRochers(placesRochers);
  occupes.push(...placesRochers.map((r) => ({ x: r.x, z: r.z, rayon: r.rayon })));
  const placesArbres = placerArbres(terrain, depart, occupes);
  const arbres = creerArbres(placesArbres);

  /** @type {import('../collisions.js').Monde} */
  const monde = {
    terrain,
    cylindres: [...rochers.cylindres, ...epaves.cylindres, ...arbres.cylindres],
    boites: [...maisons.boites, ...epaves.boites],
    rampes: [], // remplies par les constructions du joueur (construction.js)
    niveauMer: REGLAGES.ile.niveauMer,
  };

  // Herbe et fleurs dans les prés (en évitant troncs, rochers et épaves).
  occupes.push(...placesArbres.map((a) => ({ x: a.x, z: a.z, rayon: 0.5 })));
  const herbe = creerHerbe(terrain, occupes);
  const mannequins = creerMannequins(monde, placerMannequins(depart), depart);
  // Tous les obstacles sont là : on les range par zones (voir collisions.js).
  indexerMonde(monde);
  const butin = creerButin(placerButin(monde, depart));

  const objet = new THREE.Group();
  objet.add(
    creerMaillageTerrain(terrain), maisons.objet, epaves.objet, rochers.objet, arbres.objet,
    herbe.objet, mannequins.objet, butin.objet,
  );

  return {
    terrain,
    depart,
    monde,
    objet,
    mannequins,
    butin,
    animer(dt, pieds, temps = 0) {
      herbe.animer(temps, pieds);
      rochers.animer(dt, pieds);
      arbres.animer(dt, pieds);
      epaves.animer(dt);
      maisons.animer(pieds, dt);
      mannequins.animer(dt);
      butin.animer(dt, pieds);
    },
    /**
     * Applique un niveau de qualité au décor : distance de l'herbe, et
     * distance où arbres et rochers passent en version allégée.
     * @param {'haute'|'legere'} qualite
     */
    reglerQualite(qualite) {
      herbe.reglerPortee(QUALITES[qualite].porteeHerbe);
      arbres.reglerDetail(QUALITES[qualite].distanceDetail);
      rochers.reglerDetail(QUALITES[qualite].distanceDetail);
    },
  };
}
