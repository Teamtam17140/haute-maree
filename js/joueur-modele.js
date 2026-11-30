/**
 * joueur-modele.js — L'apparence 3D du personnage et ses animations.
 *
 * Le personnage (création originale) : un petit aventurier des îles en
 * veste corail, bob jaune de pêcheur et sac à dos vert d'eau. Style cartoon
 * arrondi : formes lisses (gélules, sphères, formes « tournées »), grands
 * yeux, bob à ruban. Il projette une vraie ombre (voir monde/lumiere.js).
 *
 * Animations, toutes calculées à partir de l'état du joueur :
 *  - course : jambes et bras se balancent au rythme des pas (le même rythme
 *    que les bruits de pas, voir reglages.js → longueurPas) ;
 *  - immobile : légère respiration ;
 *  - en l'air : bras levés, jambes repliées ;
 *  - atterrissage : le personnage s'écrase un instant ;
 *  - il se penche dans le sens de la course.
 * Une ombre ronde au sol montre où l'on va atterrir.
 */

import * as THREE from 'three';
import { REGLAGES } from './reglages.js';
import { solSous } from './collisions.js';
import { melanger, borner } from './outils.js';
import { boiteArrondie } from './monde/geometrie.js';
import { creerModeleArme } from './monde/modeles-armes.js';

/** Palette du personnage. */
const COULEURS = {
  peau: '#f2b48a',
  veste: '#ff6b3d',
  pantalon: '#2f4b7c',
  chaussures: '#3b2a24',
  bob: '#ffd23f',
  sac: '#2b9a7e',
  yeux: '#1d2633',
  blancOeil: '#ffffff',
  joues: '#f28b82',
  metal: '#aab4be',
  ruban: '#e0533a',
  sacFonce: '#22806a',
};

/**
 * Crée une pièce du personnage.
 * @param {THREE.BufferGeometry} geometrie
 * @param {THREE.Material} materiau
 * @param {[number, number, number]} position
 */
function piece(geometrie, materiau, position) {
  const maillage = new THREE.Mesh(geometrie, materiau);
  maillage.position.set(...position);
  return maillage;
}

/**
 * Position du bras droit pendant un coup de pioche, selon le temps écoulé
 * depuis le clic : armer (bras levé), frapper (bras abaissé d'un coup),
 * puis revenir en position de garde.
 * @param {number} t - secondes depuis le début du geste
 * @returns {number} rotation du bras (radians, positif = vers l'avant/le haut)
 */
export function angleGeste(t) {
  const garde = 0.5;   // bras légèrement en avant, pioche prête
  const leve = 2.7;    // bras levé au-dessus de la tête
  const frappe = 0.15; // bras abaissé : impact
  if (t < 0.05) return melanger(garde, leve, t / 0.05);
  if (t < 0.12) return melanger(leve, frappe, (t - 0.05) / 0.07);
  if (t < 0.35) return melanger(frappe, garde, (t - 0.12) / 0.23);
  return garde;
}

/**
 * Crée l'état d'animation d'une silhouette (adouci d'une image à l'autre).
 */
export function nouvelleAnimation() {
  return {
    ecrasement: 0, penteAvant: 0, penteCote: 0, opacite: 1,
    allure: 0,   // 0 = immobile, 1 = pleine course
    air: 0,      // 0 = au sol, 1 = en l'air
    temps: 0,
    atterrissagesVus: 0,
    geste: -1,   // temps écoulé depuis le dernier coup de pioche (-1 : aucun)
    recul: 0,    // 1 au moment d'un tir, puis retombe à 0
  };
}

/**
 * Anime une silhouette (joueur ou bot) d'après l'état de son corps : course
 * (jambes et bras qui se balancent au rythme des pas), saut (bras levés),
 * respiration à l'arrêt, écrasement à l'atterrissage, inclinaison dans le
 * sens de la course.
 *
 * @param {{pivot:THREE.Object3D, corps:THREE.Object3D, jambes:THREE.Object3D[], bras:THREE.Object3D[]}} parties
 * @param {ReturnType<typeof nouvelleAnimation>} anim
 * @param {import('./joueur.js').Joueur} joueur - le corps qui bouge (physique)
 * @param {{x:number,y:number,z:number}} position - position affichée
 * @param {number} lacet - orientation du regard
 * @param {number} dt - durée de l'image (s)
 * @returns {{balancement:number, sol:number}} de quoi ajuster les bras ensuite
 *          (pioche, arme)
 */
export function animerSilhouette({ pivot, corps, jambes, bras }, anim, joueur, position, lacet, dt) {
  const { longueurPas, vitesseCourse } = REGLAGES.joueur;
  anim.temps += dt;
  const suivi = 1 - Math.exp(-dt * 14); // adoucissement rapide (~0,07 s)
  pivot.position.set(position.x, position.y, position.z);
  pivot.rotation.y = lacet;

  // Allure et état en l'air, adoucis pour éviter les à-coups.
  const vitesse = Math.hypot(joueur.vitesse.x, joueur.vitesse.z);
  anim.allure = melanger(anim.allure, joueur.auSol ? borner(vitesse / vitesseCourse, 0, 1) : anim.allure, suivi);
  anim.air = melanger(anim.air, joueur.auSol ? 0 : 1, 1 - Math.exp(-dt * 10));

  // Course : balancement au rythme des pas (un pas = un demi-tour de sinus).
  const phase = (joueur.distanceParcourue / longueurPas) * Math.PI;
  const balancement = Math.sin(phase) * anim.allure;
  const sol = 1 - anim.air;
  // Jambes : en course, elles alternent ; en l'air, l'une en avant, l'autre repliée.
  jambes[0].rotation.x = sol * balancement * 0.8 + anim.air * 0.6;
  jambes[1].rotation.x = -sol * balancement * 0.8 - anim.air * 0.35;
  // Bras : à l'opposé des jambes ; en l'air, levés et écartés (joie du saut).
  bras[0].rotation.x = -sol * balancement * 0.7 + anim.air * 2.3;
  bras[1].rotation.x = sol * balancement * 0.7 + anim.air * 2.3;
  bras[0].rotation.z = -0.08 - anim.air * 0.35;
  bras[1].rotation.z = 0.08 + anim.air * 0.35;
  // Le corps rebondit à chaque pas ; immobile, il respire doucement.
  corps.position.y = Math.abs(Math.sin(phase)) * 0.06 * anim.allure * sol;
  corps.scale.y = 1 + Math.sin(anim.temps * 2.2) * 0.012 * (1 - anim.allure);

  // Écrasement à l'atterrissage, puis retour progressif à la normale.
  if (joueur.nombreAtterrissages !== anim.atterrissagesVus) {
    anim.atterrissagesVus = joueur.nombreAtterrissages;
    anim.ecrasement = Math.max(anim.ecrasement, 0.08 + joueur.forceAtterrissage * 0.25);
  }
  anim.ecrasement = Math.max(0, anim.ecrasement - dt * 2.2);
  const etirement = joueur.auSol ? 0 : Math.max(0, Math.min(0.1, joueur.vitesse.y * 0.01));
  const sy = 1 - anim.ecrasement + etirement;
  pivot.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy)); // volume conservé

  // Inclinaison dans le sens de la course (vitesse exprimée côté perso).
  const sin = Math.sin(lacet), cos = Math.cos(lacet);
  const vAvant = -(joueur.vitesse.x * sin + joueur.vitesse.z * cos);
  const vCote = joueur.vitesse.x * cos - joueur.vitesse.z * sin;
  anim.penteAvant = melanger(anim.penteAvant, -vAvant * 0.018, suivi);
  anim.penteCote = melanger(anim.penteCote, -vCote * 0.018, suivi);
  pivot.rotation.x = anim.penteAvant;
  pivot.rotation.z = anim.penteCote;
  // Sous le parapluie : les deux bras levés tiennent le manche au-dessus de
  // la tête, les jambes pendent.
  if (joueur.parapluie) {
    bras[0].rotation.set(Math.PI - 0.2, 0, 0.45);
    bras[1].rotation.set(Math.PI - 0.2, 0, -0.45);
    jambes[0].rotation.x = 0.15;
    jambes[1].rotation.x = -0.1;
  }
  return { balancement, sol };
}

/**
 * Anime le bras droit pendant un coup de pioche (anim.geste ≥ 0), et le
 * tient en garde le reste du temps.
 */
export function animerPioche(bras, anim, dt) {
  bras[1].rotation.x = melanger(bras[1].rotation.x, angleGeste(1), 0.6);
  if (anim.geste >= 0) {
    anim.geste += dt;
    bras[1].rotation.x = angleGeste(anim.geste);
    bras[1].rotation.z = 0.08;
    if (anim.geste > 0.35) anim.geste = -1;
  }
}

/**
 * Bras tendus qui tiennent une arme ; un tir les fait reculer un instant.
 */
export function animerArme(bras, anim, balancement, sol, dt) {
  anim.recul = Math.max(0, anim.recul - dt * 8);
  const leger = balancement * 0.12 * sol; // la course secoue à peine l'arme
  bras[1].rotation.x = 1.42 + leger - anim.recul * 0.22;
  bras[1].rotation.z = -0.04;
  bras[0].rotation.x = 1.2 - leger - anim.recul * 0.15;
  bras[0].rotation.z = 0.55;
}

/**
 * Membre (bras ou jambe) en gélule, qui tourne autour de son attache
 * (épaule ou hanche) : on déplace la forme vers le bas pour que la
 * rotation se fasse depuis le haut, comme une vraie articulation.
 */
function membreArrondi(rayonMembre, longueur, materiau, attache) {
  const articulation = new THREE.Group();
  articulation.position.set(...attache);
  const forme = new THREE.CapsuleGeometry(rayonMembre, longueur - 2 * rayonMembre, 6, 14);
  forme.translate(0, -longueur / 2, 0);
  articulation.add(new THREE.Mesh(forme, materiau));
  return articulation;
}

/**
 * Construit le personnage : pièces, articulations (hanches, épaules) et
 * pioche dans la main droite.
 * @param {Object<string, THREE.Material>} mat - un matériau par couleur
 * @returns {{pivot:THREE.Group, corps:THREE.Group, jambes:THREE.Group[], bras:THREE.Group[], pioche:THREE.Group, materiaux:THREE.Material[]}}
 */
function construirePersonnage(mat) {
  const materiaux = Object.values(mat);
  // « pivot » : posé aux pieds, orienté comme la caméra (l'avant est -z).
  const pivot = new THREE.Group();
  // « corps » : tout ce qui est au-dessus des hanches (il rebondit en courant).
  const corps = new THREE.Group();
  pivot.add(corps);
  const hanche = 0.78;

  // Jambes en gélule, chaussures arrondies (sphères aplaties).
  const jambes = [-1, 1].map((cote) => {
    const jambe = membreArrondi(0.105, 0.68, mat.pantalon, [cote * 0.13, hanche, 0]);
    const chaussure = piece(new THREE.SphereGeometry(1, 16, 10), mat.chaussures, [0, -0.68, -0.05]);
    chaussure.scale.set(0.12, 0.075, 0.19);
    jambe.add(chaussure);
    pivot.add(jambe);
    return jambe;
  });

  // Buste : une forme « tournée » (comme sur un tour de potier), large en
  // bas, arrondie aux épaules.
  const profil = [[0, 0], [0.3, 0.0], [0.34, 0.1], [0.34, 0.32], [0.31, 0.5], [0.24, 0.62], [0.13, 0.68], [0, 0.69]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  corps.add(piece(new THREE.LatheGeometry(profil, 28), mat.veste, [0, hanche - 0.04, 0]));
  // Ceinture (bande plus sombre au bas de la veste).
  corps.add(piece(new THREE.CylinderGeometry(0.315, 0.315, 0.07, 28), mat.pantalon, [0, hanche + 0.02, 0]));

  // Bras en gélule, mains rondes.
  const bras = [-1, 1].map((cote) => {
    const b = membreArrondi(0.075, 0.5, mat.veste, [cote * 0.39, hanche + 0.53, 0]);
    b.add(piece(new THREE.SphereGeometry(0.088, 14, 10), mat.peau, [0, -0.55, 0]));
    corps.add(b);
    return b;
  });

  // Pioche lisse : manche rond, fer courbé.
  const pioche = new THREE.Group();
  pioche.position.set(0, -0.55, 0);
  pioche.rotation.x = -Math.PI / 2;
  pioche.add(piece(new THREE.CylinderGeometry(0.03, 0.036, 0.95, 10), mat.chaussures, [0, 0.3, 0]));
  // Fer : arc court et épais, deux pointes, et une bague qui le fixe au manche.
  const arc = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, -0.06, -0.27), new THREE.Vector3(0, 0.07, 0), new THREE.Vector3(0, -0.06, 0.27));
  const fer = piece(new THREE.TubeGeometry(arc, 12, 0.05, 10, false), mat.metal, [0, 0.76, 0]);
  for (const sens of [-1, 1]) {
    const pointe = piece(new THREE.ConeGeometry(0.05, 0.12, 10), mat.metal, [0, -0.1, sens * 0.3]);
    pointe.rotation.x = sens * (Math.PI / 2 + 0.45);
    fer.add(pointe);
  }
  fer.add(piece(new THREE.SphereGeometry(0.065, 12, 10), mat.metal, [0, 0.01, 0]));
  pioche.add(fer);
  bras[1].add(pioche);

  // Tête ronde, grands yeux expressifs, oreilles, nez, joues.
  const tete = new THREE.Group();
  tete.position.set(0, hanche + 0.86, 0);
  const crane = piece(new THREE.SphereGeometry(0.27, 32, 24), mat.peau, [0, 0, 0]);
  crane.scale.set(1, 0.96, 0.98);
  tete.add(crane);
  for (const cote of [-1, 1]) {
    const blanc = piece(new THREE.SphereGeometry(1, 16, 12), mat.blancOeil, [cote * 0.095, 0.03, -0.235]);
    blanc.scale.set(0.062, 0.078, 0.035);
    const pupille = piece(new THREE.SphereGeometry(0.036, 12, 10), mat.yeux, [cote * 0.093, 0.025, -0.262]);
    const reflet = piece(new THREE.SphereGeometry(0.011, 8, 6), mat.blancOeil, [cote * 0.093 + 0.012, 0.04, -0.293]);
    const oreille = piece(new THREE.SphereGeometry(0.06, 12, 10), mat.peau, [cote * 0.265, -0.01, 0]);
    oreille.scale.set(0.6, 1, 0.9);
    const joue = piece(new THREE.SphereGeometry(0.035, 10, 8), mat.joues, [cote * 0.15, -0.07, -0.215]);
    joue.scale.set(1, 0.7, 0.4);
    tete.add(blanc, pupille, reflet, oreille, joue);
  }
  tete.add(piece(new THREE.SphereGeometry(0.04, 12, 10), mat.peau, [0, -0.04, -0.27])); // nez
  // Bob « tourné » : calotte arrondie et bord qui retombe légèrement.
  const profilBob = [[0, 0.24], [0.13, 0.235], [0.22, 0.2], [0.26, 0.11], [0.27, 0.04], [0.34, -0.01], [0.41, -0.05], [0.4, -0.075], [0.33, -0.045], [0.26, 0.0]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  tete.add(piece(new THREE.LatheGeometry(profilBob, 32), mat.bob, [0, 0.1, 0]));
  tete.add(piece(new THREE.CylinderGeometry(0.272, 0.272, 0.05, 32, 1, true), mat.ruban, [0, 0.165, 0])); // ruban
  corps.add(tete);

  // Sac à dos aux coins arrondis, rabat et tapis de sol roulé.
  corps.add(piece(boiteArrondie(0.44, 0.5, 0.22, 0.07), mat.sac, [0, hanche + 0.32, 0.36]));
  corps.add(piece(boiteArrondie(0.44, 0.16, 0.235, 0.05), mat.sacFonce, [0, hanche + 0.5, 0.36]));
  corps.add(piece(new THREE.CylinderGeometry(0.075, 0.075, 0.5, 16).rotateZ(Math.PI / 2), mat.bob, [0, hanche + 0.64, 0.38]));

  // Le bob et le ruban doivent se voir aussi par-dessous.
  mat.bob.side = THREE.DoubleSide;
  mat.ruban.side = THREE.DoubleSide;
  return { pivot, corps, jambes, bras, pioche, materiaux };
}

/** Fabrique le personnage et son ombre, et renvoie de quoi les animer. */
export function creerModeleJoueur() {
  const { rayon, taille } = REGLAGES.joueur;
  const mat = {};
  for (const [nom, couleur] of Object.entries(COULEURS)) {
    mat[nom] = new THREE.MeshLambertMaterial({ color: couleur });
  }
  const { pivot, corps, jambes, bras, pioche, materiaux } = construirePersonnage(mat);
  pivot.rotation.order = 'YXZ';
  // Le personnage projette une vraie ombre (voir monde/lumiere.js).
  pivot.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  // Ombre ronde au sol, juste sous les pieds : discrète (le soleil projette
  // déjà une vraie ombre), mais utile pour viser l'atterrissage d'un saut.
  const opaciteOmbre = 0.2;
  const ombre = new THREE.Mesh(
    new THREE.CircleGeometry(rayon * 1.15, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: opaciteOmbre, depthWrite: false }),
  );
  ombre.renderOrder = 2; // au-dessus de l'eau transparente

  const groupe = new THREE.Group();
  groupe.add(pivot, ombre);

  // État des animations, adouci d'une image à l'autre.
  const anim = nouvelleAnimation();

  // Support de l'arme, dans la main droite (l'arme pointe dans le
  // prolongement du bras : bras tendu = arme pointée devant).
  const mainDroite = new THREE.Group();
  mainDroite.position.set(0, -0.5, 0);
  bras[1].add(mainDroite);
  let modeleArme = null;
  const _bout = new THREE.Vector3();

  return {
    objet: groupe,
    hauteur: taille,

    /**
     * Met une arme dans la main (ou la retire avec null).
     * @param {{type:string, rarete:string}|null} arme
     */
    afficherArme(arme) {
      if (modeleArme) mainDroite.remove(modeleArme);
      modeleArme = arme ? creerModeleArme(arme.type, arme.rarete) : null;
      if (modeleArme) mainDroite.add(modeleArme);
    },

    /** Lance le petit recul des bras (un tir vient de partir). */
    tirer() {
      anim.recul = 1;
    },

    /**
     * Position, dans le monde, de la sortie du jet de l'arme en main.
     * @param {THREE.Vector3} [cible]
     * @returns {THREE.Vector3|null} null sans arme
     */
    boutDeLArme(cible = _bout) {
      if (!modeleArme) return null;
      pivot.updateMatrixWorld(true);
      return modeleArme.userData.bout.getWorldPosition(cible);
    },

    /** Lance l'animation d'un coup de pioche. */
    frapper() {
      anim.geste = 0;
    },

    /**
     * Montre ou range la pioche (emplacement 1 ou mains vides).
     * @param {boolean} visible
     */
    afficherPioche(visible) {
      pioche.visible = visible;
      if (!visible) anim.geste = -1;
    },

    /**
     * Place et anime le personnage pour l'image en cours.
     *
     * @param {import('./joueur.js').Joueur} joueur
     * @param {{x:number,y:number,z:number}} position - position affichée (interpolée)
     * @param {number} lacet - orientation de la caméra (le personnage regarde pareil)
     * @param {number} dt - durée de l'image (s)
     * @param {number} distanceCamera - pour rendre le personnage transparent
     *        quand la caméra est collée à lui (contre une falaise)
     */
    mettreAJour(joueur, position, lacet, dt, distanceCamera) {
      const { balancement, sol } = animerSilhouette({ pivot, corps, jambes, bras }, anim, joueur, position, lacet, dt);
      // Pioche en main : le bras droit la tient en garde (moins de balancement),
      // et pendant un coup, le geste remplace tout le reste.
      // Pendant la descente en parapluie, les mains tiennent le manche : ni
      // pioche ni arme.
      const occupe = joueur.parapluie;
      if (occupe) pioche.visible = false;
      if (modeleArme) modeleArme.visible = !occupe;
      if (pioche.visible) animerPioche(bras, anim, dt);
      // Arme en main : bras droit tendu (l'arme pointe devant), bras gauche
      // ramené vers le centre pour la soutenir.
      if (modeleArme && !occupe) animerArme(bras, anim, balancement, sol, dt);

      // Ombre : sur le sol (ou le rocher) sous le personnage ; plus petite
      // et plus pâle quand on est haut en l'air.
      const dessous = solSous(joueur.monde, position.x, position.z, position.y + 0.05, rayon, 0);
      const altitude = Math.max(0, position.y - dessous.hauteur);
      const echelleOmbre = Math.max(0.45, 1 - altitude * 0.08);
      ombre.position.set(position.x, dessous.hauteur + 0.04, position.z);
      ombre.scale.setScalar(echelleOmbre);
      ombre.material.opacity = opaciteOmbre * echelleOmbre;

      // Transparence quand la caméra est tout près (on voit à travers).
      const opaciteVoulue = distanceCamera < 1.4 ? 0.25 : 1;
      if (opaciteVoulue !== anim.opacite) {
        anim.opacite = opaciteVoulue;
        for (const m of materiaux) {
          m.transparent = opaciteVoulue < 1;
          m.opacity = opaciteVoulue;
          m.needsUpdate = true;
        }
      }
    },
  };
}
