/**
 * constructions.js — Le dessin des pièces construites (murs, rampes,
 * plateformes) et de l'aperçu transparent de la pièce visée.
 *
 * Chaque pièce existe en trois matériaux, chacun avec son aspect :
 *  - bois : cinq planches arrondies et deux traverses ;
 *  - pierre : blocs arrondis en quinconce, de gris variés ;
 *  - métal : plaque bleutée, nervures et rivets.
 * Les pièces d'un même genre et d'un même matériau sont dessinées en une
 * seule fois (instanciation) ; elles apparaissent avec un petit rebond.
 */

import * as THREE from 'three';
import { REGLAGES } from '../reglages.js';
import { fusionner, boiteArrondie, InstancesAnimees } from './geometrie.js';

/** Nombre maximal de pièces de chaque genre et matériau. */
const CAPACITE = 250;
/** Durée de l'animation d'apparition (s). */
const DUREE_APPARITION = 0.25;
/**
 * Au-delà de cette distance (m, depuis le bord du groupe de pièces), les
 * constructions sont dessinées en version allégée : arêtes vives au lieu
 * d'arrondies, invisibles d'aussi loin.
 */
const DISTANCE_DETAIL = 40;

/**
 * Les morceaux d'un panneau de 4 m de large (x de -2 à 2), de « longueur »
 * m (y de 0 à longueur), épais de 0,3 m (centré sur z = 0).
 * @param {'bois'|'pierre'|'metal'} materiau
 * @param {number} longueur
 * @param {boolean} [simple] - version allégée : mêmes planches, blocs et
 *        nervures, mêmes couleurs, mais en boîtes à arêtes vives et sans
 *        rivets (environ 10 fois moins de triangles). Elle projette l'ombre
 *        de la pièce et la remplace à l'écran quand elle est loin (lot 11).
 */
function panneau(materiau, longueur, simple = false) {
  const L = longueur;
  const morceaux = [];
  /** Boîte aux arêtes arrondies, ou simple boîte en version allégée. */
  const boite = (l, h, p, arrondi) => (simple ? new THREE.BoxGeometry(l, h, p) : boiteArrondie(l, h, p, arrondi, 2));
  if (materiau === 'bois') {
    const teintes = ['#c9965c', '#b8844d', '#d4a36a', '#bf8b52', '#cf9c62'];
    // (Arrondis à 2 segments : assez pour adoucir les arêtes, et léger à dessiner.)
    for (let k = 0; k < 5; k++) {
      morceaux.push({ forme: boite(0.76, L - 0.02, 0.22, 0.05), couleur: teintes[k], position: [-1.6 + k * 0.8, L / 2, 0.02], variation: 0.05 });
    }
    // Traverses à l'arrière (au dos du mur, sous la plateforme, en tasseaux sur la rampe).
    for (const y of [L * 0.2, L * 0.8]) {
      morceaux.push({ forme: boite(3.96, 0.24, 0.09, 0.03), couleur: '#8a5e36', position: [0, y, -0.1] });
    }
  } else if (materiau === 'pierre') {
    const rangs = Math.max(2, Math.round(L));
    const h = L / rangs;
    const teintes = ['#a39e95', '#bab5ac', '#9c978e', '#b0aba2'];
    for (let r = 0; r < rangs; r++) {
      // Rangs en quinconce, comme un vrai mur de pierres (gros blocs : léger à dessiner).
      const largeurs = r % 2 ? [1, 2, 1] : [2, 2];
      let x = -2;
      largeurs.forEach((w, k) => {
        morceaux.push({
          forme: boite(w - 0.08, h - 0.08, 0.28, 0.12),
          couleur: teintes[(r * 3 + k) % teintes.length], position: [x + w / 2, r * h + h / 2, 0], variation: 0.06,
        });
        x += w;
      });
    }
  } else {
    morceaux.push({ forme: boite(3.98, L - 0.02, 0.1, 0.04), couleur: '#93a8b8', position: [0, L / 2, 0] });
    const nervures = Math.max(2, Math.round(L));
    for (let k = 0; k < nervures; k++) {
      morceaux.push({ forme: boite(3.98, 0.12, 0.24, 0.05), couleur: '#7d93a5', position: [0, (k + 0.5) * (L / nervures), 0] });
    }
    // Rivets : trop petits pour se voir de loin, absents de la version allégée.
    for (const [x, y] of simple ? [] : [[-1.8, 0.2], [1.8, 0.2], [-1.8, L - 0.2], [1.8, L - 0.2]]) {
      morceaux.push({ forme: new THREE.SphereGeometry(0.05, 6, 4), couleur: '#d3dce3', position: [x, y, 0.06] });
    }
  }
  return morceaux;
}

/**
 * Forme d'une pièce, dans son repère :
 *  - mur : debout, x de -2 à 2, y de 0 à 3 ;
 *  - plateforme : à plat, dessus à y = 0, x et z de -2 à 2 ;
 *  - rampe : monte de (z = -2, y = 0) à (z = 2, y = 3).
 * @param {'mur'|'rampe'|'plateforme'} type
 * @param {'bois'|'pierre'|'metal'} materiau
 * @param {boolean} [simple] - vrai : version allégée (voir panneau)
 */
export function formePiece(type, materiau, simple = false) {
  const { hauteurEtage: H, tailleCase: C, epaisseurMur: e } = REGLAGES.construction;
  const morceaux = (L) => panneau(materiau, L, simple);
  if (type === 'mur') return fusionner(morceaux(H));
  if (type === 'plateforme') {
    // Panneau couché : son dos (les traverses) passe dessous.
    return fusionner(morceaux(C)).rotateX(-Math.PI / 2).translate(0, -e / 2, C / 2);
  }
  // Rampe : panneau incliné le long de la diagonale (4 m à plat, 3 m de haut),
  // son dessus posé exactement sur la pente ; les traverses font des tasseaux.
  const longueur = Math.hypot(C, H);
  const pente = Math.atan2(C, H); // angle entre la verticale et la pente
  const g = fusionner(morceaux(longueur)).rotateX(pente);
  const dessus = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(1, 0, 0), pente); // vers le haut
  return g.translate(-dessus.x * e / 2, -dessus.y * e / 2, -C / 2 - dessus.z * e / 2);
}

/**
 * Crée le dessin des constructions.
 * @returns {{objet: THREE.Group, ajouter: (piece:object) => void, montrerCible: (cible:object|null) => void, animer: (dt:number) => void}}
 */
export function creerDessinConstructions() {
  const { hauteurEtage: H } = REGLAGES.construction;
  const groupe = new THREE.Group();
  const paquets = {};
  for (const type of ['mur', 'rampe', 'plateforme']) {
    paquets[type] = {};
    for (const materiau of ['bois', 'pierre', 'metal']) {
      // La version allégée projette l'ombre et remplace la détaillée de
      // loin (voir panneau) ; le paquet n'est pas dessiné quand toutes ses
      // pièces sont hors de l'écran (sphère englobante recalculée à chaque
      // pièce ajoutée).
      const p = new InstancesAnimees(formePiece(type, materiau), CAPACITE, undefined, true, formePiece(type, materiau, true));
      p.fixerNombre(0);                // aucune pièce au départ
      p.recalculerEnveloppe();
      paquets[type][materiau] = p;
      groupe.add(p.objet);
    }
  }

  // Aperçus transparents (un par genre de pièce), bleus si la pose est possible, rouges sinon.
  const materiauApercu = new THREE.MeshBasicMaterial({ color: '#5fd0ff', transparent: true, opacity: 0.4, depthWrite: false });
  const apercus = {};
  for (const type of ['mur', 'rampe', 'plateforme']) {
    apercus[type] = new THREE.Mesh(formePiece(type, 'bois'), materiauApercu);
    apercus[type].visible = false;
    apercus[type].renderOrder = 3;
    groupe.add(apercus[type]);
  }

  const apparitions = []; // pièces en train d'apparaître : { paquet, index, temps }
  let temps = 0;
  const teinte = new THREE.Color();

  return {
    objet: groupe,

    /**
     * Dessine une pièce qui vient d'être posée (voir Construction.poser()).
     * @param {{type:string, materiau:string, x:number, z:number, angle:number, base:number, sommet:number}} piece
     */
    ajouter(piece) {
      const paquet = paquets[piece.type][piece.materiau];
      if (paquet.objet.count >= CAPACITE) return; // limite atteinte : la pièce existe, mais n'est pas dessinée
      const index = paquet.objet.count;
      paquet.fixerNombre(index + 1);
      const y = piece.type === 'plateforme' ? piece.sommet : piece.base;
      // Mur du rez-de-chaussée : il descend dans le sol, on l'étire d'autant.
      const hauteur = piece.type === 'mur' ? (piece.sommet - piece.base) / H : 1;
      paquet.placer(index, { x: piece.x, y, z: piece.z }, piece.angle, { x: 1, y: hauteur, z: 1 });
      paquet.redimensionner(index, 0.6);
      // Sphère englobante à jour (la marge couvre le rebond d'apparition).
      paquet.recalculerEnveloppe();
      apparitions.push({ paquet, index, temps: 0 });
      piece.visuel = { groupe: paquet, index };
    },

    /**
     * Montre qu'une pièce est abîmée : elle s'assombrit à mesure qu'elle
     * perd sa solidité, et tremble à chaque impact.
     * @param {object} piece - avec pv, pvMax, visuel
     * @param {{x:number, z:number}} versTireur - direction de l'impact
     */
    abimer(piece, versTireur) {
      if (!piece.visuel) return;
      const { groupe: paquet, index } = piece.visuel;
      teinte.setScalar(0.5 + 0.5 * (piece.pv / piece.pvMax));
      paquet.teinter(index, teinte);
      paquet.secouer(index, -versTireur.x * 0.3, -versTireur.z * 0.3);
    },

    /** Fait disparaître une pièce cassée. */
    casser(piece) {
      if (piece.visuel) piece.visuel.groupe.cacher(piece.visuel.index);
    },

    /**
     * Place l'aperçu transparent sur la pièce visée (ou le cache).
     * @param {import('../construction.js').Cible|null} cible
     */
    montrerCible(cible) {
      for (const [type, apercu] of Object.entries(apercus)) apercu.visible = Boolean(cible) && cible.type === type;
      if (!cible) return;
      const apercu = apercus[cible.type];
      const y = cible.type === 'plateforme' ? cible.base : cible.base;
      apercu.position.set(cible.x, y, cible.z);
      apercu.rotation.y = cible.angle;
      materiauApercu.color.set(cible.valide ? '#5fd0ff' : '#ff5a5a');
    },

    /**
     * Avance les animations (apparition avec rebond, aperçu qui « respire »)
     * et choisit la version détaillée ou allégée selon la distance.
     * @param {number} dt
     * @param {{x:number, z:number}} [pieds] - position du joueur
     */
    animer(dt, pieds) {
      temps += dt;
      materiauApercu.opacity = 0.34 + Math.sin(temps * 6) * 0.08;
      for (let n = apparitions.length - 1; n >= 0; n--) {
        const a = apparitions[n];
        a.temps += dt;
        const t = Math.min(1, a.temps / DUREE_APPARITION);
        // Courbe « avec rebond » : dépasse un peu la taille finale, puis s'y pose.
        const rebond = 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
        a.paquet.redimensionner(a.index, 0.6 + 0.4 * rebond);
        if (t >= 1) {
          a.paquet.redimensionner(a.index, 1);
          apparitions.splice(n, 1);
        }
      }
      for (const types of Object.values(paquets)) {
        for (const p of Object.values(types)) {
          p.animer(dt);
          if (pieds && p.objet.count > 0) p.choisirDetail(pieds.x, pieds.z, DISTANCE_DETAIL);
        }
      }
    },
  };
}
