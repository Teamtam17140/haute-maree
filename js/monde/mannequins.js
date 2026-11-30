/**
 * mannequins.js — Les mannequins d'entraînement (création originale) :
 * un sac de toile au visage dessiné, ceint d'une bouée rouge et blanche,
 * planté sur un piquet. Ils sont alignés face à la plage de départ.
 *
 * Ils servent à essayer les armes : chacun a de la vie et un bouclier,
 * vacille quand on le touche, part en fumée quand il est « éliminé »
 * (violence cartoon : jamais rien d'autre), puis réapparaît.
 * Pour les tirs, chaque mannequin est un cylindre du monde des collisions
 * portant une « cible » ; la tête est le haut du cylindre.
 */

import * as THREE from 'three';
import { REGLAGES } from '../reglages.js';
import { Sante } from '../sante.js';
import { fusionner, materiauLisse } from './geometrie.js';
import { retirerObstacle, ajouterObstacle } from '../collisions.js';

/** Hauteur du mannequin, et où commence la tête (m au-dessus du sol). */
const HAUTEUR = 2.05;
const DEBUT_TETE = 1.52;

/**
 * Emplacements : une rangée de quatre, à 13 m devant le point de départ
 * (vers l'intérieur de l'île).
 * @param {{x:number, z:number}} depart
 */
export function placerMannequins(depart) {
  return [-6, -2, 2, 6].map((dx) => ({ x: depart.x + dx, z: depart.z - 13 }));
}

/** Zone à laisser libre (arbres, rochers) autour des mannequins. */
export function zoneEntrainement(depart) {
  return { x: depart.x, z: depart.z - 10, rayon: 9 };
}

/** Forme du mannequin (pieds à y = 0, visage tourné vers +z). */
function formeMannequin() {
  const morceaux = [
    { forme: new THREE.CylinderGeometry(0.42, 0.48, 0.12, 20), couleur: '#d9c08a', position: [0, 0.06, 0] },
    { forme: new THREE.CylinderGeometry(0.06, 0.07, 1.0, 10), couleur: '#8a5a3c', position: [0, 0.6, 0] },
    { forme: new THREE.CapsuleGeometry(0.3, 0.42, 6, 16), couleur: '#f1e3c6', position: [0, 1.22, 0], variation: 0.04 },
    { forme: new THREE.SphereGeometry(0.27, 20, 14), couleur: '#f1e3c6', position: [0, 1.8, 0], variation: 0.04 },
  ];
  // Bouée : quatre quartiers alternés rouge / blanc, autour de la taille.
  for (let k = 0; k < 4; k++) {
    morceaux.push({
      forme: new THREE.TorusGeometry(0.36, 0.13, 10, 8, Math.PI / 2).rotateX(Math.PI / 2).rotateY((k * Math.PI) / 2),
      couleur: k % 2 ? '#ffffff' : '#e2412f', position: [0, 1.12, 0],
    });
  }
  // Visage peint : deux yeux et un sourire.
  for (const cote of [-1, 1]) {
    morceaux.push({ forme: new THREE.SphereGeometry(0.035, 8, 6), couleur: '#2a2f3a', position: [cote * 0.09, 1.85, 0.24] });
  }
  morceaux.push({ forme: new THREE.TorusGeometry(0.08, 0.015, 6, 12, Math.PI).rotateZ(Math.PI), couleur: '#2a2f3a', position: [0, 1.75, 0.245] });
  return fusionner(morceaux);
}

/**
 * Crée les mannequins : cibles dans le monde des collisions et dessin.
 * @param {import('../collisions.js').Monde} monde
 * @param {{x:number, z:number}[]} emplacements
 * @param {{x:number, z:number}} regard - point vers lequel ils sont tournés
 */
export function creerMannequins(monde, emplacements, regard) {
  const forme = formeMannequin();
  const materiau = materiauLisse();
  const groupe = new THREE.Group();
  const { vie, bouclier, reapparition } = REGLAGES.mannequins;

  const mannequins = emplacements.map(({ x, z }) => {
    const sol = monde.terrain.hauteur(x, z);
    const maillage = new THREE.Mesh(forme, materiau);
    maillage.position.set(x, sol, z);
    maillage.rotation.y = Math.atan2(regard.x - x, regard.z - z);
    maillage.castShadow = true;
    maillage.receiveShadow = true;
    groupe.add(maillage);
    const m = {
      x, z, sol, maillage,
      sante: new Sante(vie, bouclier),
      teteY: sol + DEBUT_TETE,
      vacille: 0,        // temps restant de vacillement après un impact
      absent: 0,         // temps restant avant réapparition (0 : présent)
      apparition: 1,     // 0 → 1 pendant l'animation de réapparition
      cylindre: null,
    };
    m.cylindre = { x, z, rayon: 0.42, base: sol, sommet: sol + HAUTEUR, surface: 'bois', cible: m };
    monde.cylindres.push(m.cylindre);
    return m;
  });

  return {
    objet: groupe,
    mannequins,

    /**
     * Applique un jet reçu.
     * @param {object} m - mannequin (cylindre.cible)
     * @param {number} degats
     * @returns {{surBouclier:number, surVie:number, elimine:boolean}}
     */
    toucher(m, degats) {
      const resultat = m.sante.recevoir(degats);
      m.vacille = 0.35;
      if (resultat.elimine) {
        // Éliminé : il disparaît (la fumée est lancée par main.js) et ne bloque plus.
        m.absent = reapparition;
        m.maillage.visible = false;
        retirerObstacle(monde, m.cylindre);
      }
      return resultat;
    },

    /** Avance les animations et les réapparitions. @param {number} dt */
    animer(dt) {
      for (const m of mannequins) {
        if (m.absent > 0) {
          m.absent -= dt;
          if (m.absent <= 0) {
            m.absent = 0;
            m.sante.restaurer();
            m.maillage.visible = true;
            m.apparition = 0;
            ajouterObstacle(monde, m.cylindre, 'cylindres');
          }
          continue;
        }
        if (m.apparition < 1) {
          m.apparition = Math.min(1, m.apparition + dt * 4);
          m.maillage.scale.setScalar(0.3 + 0.7 * m.apparition);
        }
        // Vacillement : il penche en arrière puis revient en oscillant.
        m.vacille = Math.max(0, m.vacille - dt);
        m.maillage.rotation.x = -Math.sin(m.vacille * 30) * m.vacille * 0.5;
      }
    },
  };
}
