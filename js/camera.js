/**
 * camera.js — La caméra placée derrière l'épaule droite du personnage.
 *
 * Réactivité : la souris fait tourner la caméra DIRECTEMENT, sans lissage
 * ni retard. Le même geste donne toujours le même angle, ce qui permet de
 * viser avec précision.
 *
 * Décor : si une colline ou un rocher se trouve entre le personnage et la
 * caméra, celle-ci se rapproche aussitôt pour ne jamais passer à travers,
 * puis reprend doucement son recul une fois l'obstacle dépassé.
 */

import { REGLAGES } from './reglages.js';
import { borner, enRadians } from './outils.js';
import { pointDansDecor } from './collisions.js';

/**
 * Calcule où placer la caméra, sans tenir compte du lissage.
 * Fonction « pure » (aucun effet de bord) : facile à tester.
 *
 * @param {import('./collisions.js').Monde} monde
 * @param {{x:number,y:number,z:number}} pieds - position des pieds du personnage
 * @param {number} lacet - rotation gauche-droite (radians, 0 = regarde vers -z)
 * @param {number} tangage - rotation haut-bas (radians, positif = vers le haut)
 * @param {object} [reglages]
 * @returns {{pivot:{x:number,y:number,z:number}, direction:{x:number,y:number,z:number}, distanceLibre:number}}
 *          pivot = point visé (épaule), direction = sens du regard,
 *          distanceLibre = recul possible sans toucher le décor
 */
export function calculerCadrage(monde, pieds, lacet, tangage, reglages = REGLAGES.camera) {
  const sin = Math.sin(lacet), cos = Math.cos(lacet);
  const tete = { x: pieds.x, y: pieds.y + reglages.hauteurPivot, z: pieds.z };

  // Décalage vers l'épaule droite, réduit si un rocher est collé à droite.
  let decalage = reglages.decalageEpaule;
  while (decalage > 0 && pointDansDecor(monde, tete.x + cos * decalage, tete.y, tete.z - sin * decalage, 0.15)) {
    decalage -= 0.1;
  }
  decalage = Math.max(0, decalage);
  const pivot = { x: tete.x + cos * decalage, y: tete.y, z: tete.z - sin * decalage };

  const cosT = Math.cos(tangage);
  const direction = { x: -sin * cosT, y: Math.sin(tangage), z: -cos * cosT };

  // On recule pas à pas derrière le pivot jusqu'à toucher le décor.
  const etape = 0.2;
  let distanceLibre = reglages.distance;
  for (let d = etape; d <= reglages.distance + 1e-6; d += etape) {
    const x = pivot.x - direction.x * d;
    const y = pivot.y - direction.y * d;
    const z = pivot.z - direction.z * d;
    if (pointDansDecor(monde, x, y, z, reglages.margeDecor)) {
      distanceLibre = d - etape;
      break;
    }
  }
  distanceLibre = Math.max(reglages.distanceMin, distanceLibre);
  return { pivot, direction, distanceLibre };
}

/** Pilote une caméra Three.js en vue « troisième personne ». */
export class CameraEpaule {
  /**
   * @param {import('three').PerspectiveCamera} camera3d
   * @param {import('./collisions.js').Monde} monde
   */
  constructor(camera3d, monde) {
    this.camera3d = camera3d;
    this.monde = monde;
    this.lacet = 0;    // gauche-droite (radians)
    this.tangage = -0.15; // haut-bas : regarde un tout petit peu vers le bas
    this.distance = REGLAGES.camera.distance; // recul actuel (lissé)
    this.facteurSensibilite = 1; // choisi par le joueur dans la pause (×0,3 à ×3)
    this.inverserY = false;      // option « inverser la souris verticalement »
    this.visee = 0;              // 0 = à la hanche, 1 = en visée (clic droit), adouci
    this.secousse = 0;           // tremblement en cours (radians), quand le joueur est touché
    this.zoom = 1;               // grossissement actuel (1 = aucun), adouci
    this.inclinaisonMin = enRadians(REGLAGES.camera.inclinaisonMin);
    this.inclinaisonMax = enRadians(REGLAGES.camera.inclinaisonMax);
    camera3d.rotation.order = 'YXZ'; // d'abord gauche-droite, puis haut-bas
  }

  /**
   * Applique un mouvement de souris, immédiatement.
   * @param {number} dx - pixels vers la droite
   * @param {number} dy - pixels vers le bas
   */
  tourner(dx, dy) {
    // En visée, la souris tourne moins vite (à proportion du zoom) : on vise plus finement.
    const s = (REGLAGES.camera.sensibilite * this.facteurSensibilite) / this.zoom;
    const sensVertical = this.inverserY ? -1 : 1;
    this.lacet -= dx * s;
    this.tangage = borner(this.tangage - dy * s * sensVertical, this.inclinaisonMin, this.inclinaisonMax);
    // On garde l'angle entre -π et π pour éviter des nombres énormes.
    if (this.lacet > Math.PI) this.lacet -= 2 * Math.PI;
    else if (this.lacet < -Math.PI) this.lacet += 2 * Math.PI;
  }

  /**
   * Passe en visée (clic droit) ou en revient, en douceur mais vite.
   * @param {boolean} vise
   * @param {number} zoomArme - grossissement de l'arme en main (1 = aucun)
   * @param {number} dt
   */
  viser(vise, zoomArme, dt) {
    const suivi = 1 - Math.exp(-REGLAGES.combat.vitesseZoom * dt);
    this.visee += ((vise ? 1 : 0) - this.visee) * suivi;
    this.zoom += ((vise ? zoomArme : 1) - this.zoom) * suivi;
  }

  /**
   * Le joueur est touché : la caméra tremble un court instant.
   * @param {number} force - 0 à 1 (selon les dégâts)
   */
  secouer(force) {
    this.secousse = Math.max(this.secousse, 0.012 * Math.min(1, force));
  }

  /**
   * Recul d'un tir : la caméra se relève un peu (le joueur compense).
   * @param {number} angle - radians
   */
  reculer(angle) {
    this.tangage = borner(this.tangage + angle, this.inclinaisonMin, this.inclinaisonMax);
  }

  /**
   * Place la caméra pour l'image en cours.
   * @param {{x:number,y:number,z:number}} pieds - position affichée du personnage
   * @param {number} dt - durée de l'image (s)
   */
  mettreAJour(pieds, dt) {
    // En visée, la caméra se rapproche de l'épaule.
    const r = REGLAGES.camera;
    const reglages = {
      ...r,
      distance: r.distance + (2.6 - r.distance) * this.visee,
      decalageEpaule: r.decalageEpaule + (0.85 - r.decalageEpaule) * this.visee,
    };
    const { pivot, direction, distanceLibre } = calculerCadrage(this.monde, pieds, this.lacet, this.tangage, reglages);
    // Obstacle : on se rapproche tout de suite. Plus d'obstacle : on
    // reprend du recul en douceur (sinon l'image « saute »).
    if (distanceLibre < this.distance) this.distance = distanceLibre;
    else this.distance = Math.min(distanceLibre, this.distance + r.vitesseRetour * dt);

    // La caméra ne passe jamais sous l'eau (en nageant, elle reste au ras des vagues).
    this.camera3d.position.set(
      pivot.x - direction.x * this.distance,
      Math.max(pivot.y - direction.y * this.distance, this.monde.niveauMer + 0.35),
      pivot.z - direction.z * this.distance,
    );
    // Petit tremblement quand le joueur est touché (il s'amortit vite).
    this.secousse = Math.max(0, this.secousse - dt * 0.12);
    const t = performance.now() / 1000;
    this.camera3d.rotation.set(this.tangage + Math.sin(t * 53) * this.secousse, this.lacet + Math.sin(t * 41) * this.secousse, 0);
  }
}
