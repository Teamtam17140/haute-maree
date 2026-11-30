/**
 * partie.js — Une partie, du début à la fin : l'île et son état (arbres
 * abattus, constructions, butin), le joueur, les bots, la marée, la
 * récolte, la construction, le combat, les statistiques.
 *
 * Pourquoi un fichier à part : pour REJOUER sans recharger la page. Une
 * partie se crée (creerPartie), se joue (avancer / animer), puis se démonte
 * proprement (detruire : la mémoire de la carte graphique est libérée).
 * Ce qui dure toute la session (moteur 3D, ciel, mer, sons, écrans,
 * personnage dessiné) reste dans main.js et est prêté à la partie (« env »).
 *
 * Déroulé : la partie est créée (l'île apparaît derrière l'accueil et la
 * carte), puis sauter(point) lance la descente en parapluie du joueur et
 * des bots ; la marée ne commence qu'à ce moment-là.
 *
 * La partie prévient main.js quand elle est terminée (env.terminer) :
 * victoire (plus aucun bot) ou défaite (le joueur est éliminé).
 */

import * as THREE from 'three';
import { REGLAGES } from './reglages.js';
import { construireIle } from './monde/construire-ile.js';
import { Recolte, viser } from './recolte.js';
import { Construction } from './construction.js';
import { Arsenal, trajetDuJet, ecarter, degatsDUnJet } from './armes.js';
import { Sante } from './sante.js';
import { creerDessinConstructions } from './monde/constructions.js';
import { deplacerEcume, animerMer } from './monde/mer.js';
import { Maree, ExpositionEau } from './maree.js';
import { Joueur } from './joueur.js';
import { CarteNavigation } from './bots/navigation.js';
import { creerTroupe } from './bots/troupe.js';
import { creerDessinTroupe } from './monde/modele-bot.js';
import { creerAleatoire } from './outils.js';
import { personnageTouche } from './bots/combat.js';

/**
 * Rang final du joueur : 1er s'il gagne ; sinon, il est classé juste
 * derrière les bots encore en jeu au moment de son élimination.
 * @param {boolean} victoire
 * @param {number} botsVivants
 */
export function rangFinal(victoire, botsVivants) {
  return victoire ? 1 : botsVivants + 1;
}

/**
 * Libère la mémoire de la carte graphique occupée par un objet 3D et tout
 * ce qu'il contient (formes, matériaux, images). Une forme partagée encore
 * utilisée ailleurs est simplement renvoyée à la carte graphique au
 * prochain dessin : c'est sans danger.
 * @param {THREE.Object3D} objet
 */
export function liberer(objet) {
  objet.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const materiaux = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of materiaux) {
      if (m.map) m.map.dispose();
      m.dispose();
    }
  });
}

/**
 * Crée une nouvelle partie.
 * @param {object} env - ce que main.js prête à la partie
 * @param {THREE.Scene} env.scene
 * @param {THREE.PerspectiveCamera} env.camera3d
 * @param {import('./camera.js').CameraEpaule} env.camera
 * @param {import('./clavier-souris.js').Entrees} env.entrees
 * @param {import('./sons.js').Sons} env.sons
 * @param {import('./interface/hud.js').Hud} env.hud
 * @param {ReturnType<typeof import('./monde/effets.js').creerEffets>} env.effets
 * @param {ReturnType<typeof import('./joueur-modele.js').creerModeleJoueur>} env.modele
 * @param {THREE.Object3D} env.ecume
 * @param {THREE.Object3D} env.mer
 * @param {ReturnType<typeof import('./monde/lumiere.js').creerEclairage>} env.eclairage
 * @param {import('./boucle.js').BouclePasFixe} env.boucle
 * @param {object} env.preferences - choix du joueur (difficulté, qualité…)
 * @param {THREE.Mesh} env.parapluie - parapluie du joueur (descente du début)
 * @param {(resultat: object) => void} env.terminer - appelée une fois, à la fin
 * @param {object} [options]
 * @param {number} [options.graine] - hasard imposé (défi : même départ pour tous)
 * @param {'facile'|'normal'|'difficile'} [options.difficulte] - imposée (défi), sinon celle du joueur
 */
export function creerPartie(env, { graine = null, difficulte = null } = {}) {
  const { scene, camera3d, camera, entrees, sons, hud, effets, modele, ecume, mer, eclairage, boucle, preferences, parapluie } = env;

  // --- L'île (reconstruite à neuf : arbres, rochers, butin, mannequins) -----
  const ile = construireIle();
  const { depart, monde } = ile;
  ile.reglerQualite(preferences.qualite);
  const dessinConstructions = creerDessinConstructions();
  scene.add(ile.objet, dessinConstructions.objet);
  deplacerEcume(ecume, monde.niveauMer); // l'écume revient au rivage du départ

  // --- Le joueur : corps neuf, personnage dessiné remis en état, caméra ----
  const joueur = new Joueur(monde, depart);
  entrees.surSaut = () => joueur.demanderSaut();
  modele.objet.visible = false; // il apparaît au moment du saut
  modele.afficherArme(null);
  let sautee = false;           // la descente a commencé (voir sauter)
  let fermeturesVues = 0;       // pour le « pop » du parapluie à l'atterrissage
  Object.assign(camera, { monde, lacet: Math.atan2(depart.x, depart.z), tangage: -0.15, zoom: 1, visee: 0, distance: REGLAGES.camera.distance });
  const recolte = new Recolte(monde);
  const construction = new Construction(monde, recolte.inventaire);

  // --- Fin de partie et statistiques -------------------------------------------
  let fini = false;          // la partie est terminée (victoire ou défaite)
  let joueurElimine = false;
  const stats = { eliminations: 0, degats: 0, pieces: 0, materiaux: 0 };

  // --- Les bots ---------------------------------------------------------------
  // Leur carte (GPS) suit les changements du décor : constructions, arbres abattus.
  const carte = new CarteNavigation(monde);
  monde.surModification = (objet) => carte.actualiser(objet);
  const troupe = creerTroupe({
    monde, carte, departJoueur: depart, chantier: construction.chantier,
    // Nouvelle répartition à chaque partie, sauf en défi (graine imposée : même départ pour tous).
    aleatoire: creerAleatoire(graine ?? Math.floor(Math.random() * 1e9)),
  });
  const dessinTroupe = creerDessinTroupe(troupe.bots);
  scene.add(dessinTroupe.objet);

  /**
   * Le joueur vu par les bots : un « personnage » qu'ils peuvent voir,
   * viser et toucher (voir bots/combat.js).
   */
  const joueurPerso = {
    nom: 'toi',
    corps: joueur,
    get elimine() { return joueurElimine; },
    /**
     * Un bot (ou autre chose) touche le joueur.
     * @param {number} degats
     * @param {object|null} auteur - le bot qui a tiré
     */
    recevoir(degats, auteur) {
      if (fini) return { surBouclier: 0, surVie: 0, elimine: false };
      const r = sante.recevoir(degats);
      const ecran = versEcran({ x: joueur.position.x, y: joueur.position.y + 2, z: joueur.position.z });
      if (r.surBouclier > 0) hud.degats(Math.round(r.surBouclier), 'bouclier', ecran.x, ecran.y);
      if (r.surVie > 0) hud.degats(Math.round(r.surVie), 'vie', ecran.x, ecran.y - 18);
      if (auteur) {
        // Liseré rouge du côté du tireur (angle par rapport au regard).
        const q = auteur.corps.position;
        const versTireur = Math.atan2(-(q.x - joueur.position.x), -(q.z - joueur.position.z));
        hud.alerteTir(-Math.atan2(Math.sin(versTireur - camera.lacet), Math.cos(versTireur - camera.lacet)));
      }
      sons.blesse();
      camera.secouer((r.surBouclier + r.surVie) / 40);
      if (r.elimine) eliminer(auteur);
      return r;
    },
  };
  const arsenal = new Arsenal();
  const S = REGLAGES.sante;
  const sante = new Sante(S.vieMax, S.bouclierMax, S.bouclierDepart);
  let armeAffichee = ''; // arme dessinée dans la main (pour ne la refaire que si elle change)
  const maree = new Maree();
  const exposition = new ExpositionEau();

  /** Montre la pioche seulement si elle est en main et qu'on ne construit pas. */
  function mettreAJourMain() {
    modele.afficherPioche(recolte.piocheEnMain && !construction.mode);
    const arme = construction.mode ? null : arsenal.armeEn(recolte.emplacement);
    const cle = arme ? `${arme.type}:${arme.rarete}` : '';
    if (cle !== armeAffichee) {
      armeAffichee = cle;
      modele.afficherArme(arme);
    }
    hud.emplacement(construction.mode ? 0 : recolte.emplacement);
    hud.construction(construction.mode, construction.materiauDisponible());
    hud.armes(arsenal, recolte.emplacement);
  }

  /** F : ramasse l'objet au sol le plus proche (arme ou munitions). */
  entrees.surRamasser = () => {
    const objet = ile.butin.plusProche(joueur.position);
    if (!objet) return;
    if (objet.genre === 'potion') {
      // Potion de bouclier : bue aussitôt (inutile si le bouclier est plein).
      if (sante.ajouterBouclier(objet.quantite) === 0) {
        hud.message('Ton bouclier est déjà plein.');
        return;
      }
      ile.butin.retirer(objet);
      sons.potion();
      hud.sante(sante);
      return;
    }
    if (objet.genre === 'arme') {
      const { emplacement, lachee } = arsenal.ramasserArme(objet.arme, recolte.emplacement);
      // L'arme remplacée est lâchée aux pieds du joueur.
      if (lachee) ile.butin.ajouter({ genre: 'arme', arme: lachee, x: joueur.position.x, y: joueur.position.y, z: joueur.position.z });
      construction.choisir(null);
      recolte.choisirEmplacement(emplacement);
    } else if (arsenal.ramasserMunitions(objet.munition, objet.quantite) === 0) {
      hud.message('Tu as déjà le maximum de ces munitions.');
      return;
    }
    ile.butin.retirer(objet);
    sons.ramassage();
    mettreAJourMain();
  };

  /** X : recharge l'arme en main. */
  entrees.surRecharger = () => {
    if (!construction.mode && arsenal.recharger(recolte.emplacement)) sons.recharge();
  };

  /** Change l'objet en main (touches 1-3, ou molette avec relatif = vrai) : quitte la construction. */
  entrees.surEmplacement = (numero, relatif) => {
    const cible = relatif ? ((recolte.emplacement - 1 + numero + 3) % 3) + 1 : numero;
    construction.choisir(null);
    recolte.choisirEmplacement(cible);
    mettreAJourMain();
  };
  /** Choisit une pièce à construire (A, E, R) ; la même touche à nouveau : retour à la pioche. */
  entrees.surConstruction = (piece) => {
    construction.choisir(piece);
    mettreAJourMain();
  };

  // Derniers événements déjà joués en son (voir les compteurs de joueur.js).
  const entendu = { sauts: 0, atterrissages: 0, pas: 0 };

  /** Joue les sons des événements survenus depuis l'image précédente. */
  function jouerSons() {
    if (joueur.nombreSauts !== entendu.sauts) {
      entendu.sauts = joueur.nombreSauts;
      sons.saut();
    }
    if (joueur.nombreAtterrissages !== entendu.atterrissages) {
      entendu.atterrissages = joueur.nombreAtterrissages;
      sons.atterrissage(joueur.forceAtterrissage);
    }
    const pas = Math.floor(joueur.distanceParcourue / REGLAGES.joueur.longueurPas);
    if (pas !== entendu.pas) {
      entendu.pas = pas;
      sons.pas(joueur.natureDuSol());
    }
    sons.ambiance(joueur.position.y - monde.niveauMer); // ressac plus fort près de l'eau
  }

  // --- Récolte --------------------------------------------------------------
  const direction = new THREE.Vector3();
  const projection = new THREE.Vector3();

  /** Ce que vise le viseur en ce moment (voir recolte.js → viser). */
  function cibleActuelle() {
    camera3d.getWorldDirection(direction);
    return viser(monde, camera3d.position, direction, camera.distance, joueur.position);
  }

  /** Coordonnées à l'écran (pixels) d'un point 3D, pour y faire apparaître un « +8 ». */
  function versEcran(point) {
    projection.set(point.x, point.y, point.z).project(camera3d);
    return { x: (projection.x + 1) / 2 * window.innerWidth, y: (1 - projection.y) / 2 * window.innerHeight };
  }

  // --- Marée -----------------------------------------------------------------
  const entendu2 = { plongeons: 0, brasses: 0 };

  /**
   * Fait avancer la marée : niveau de l'eau, sons d'alerte et de montée,
   * écume redessinée au nouveau rivage.
   * @param {number} dt
   */
  function gererMaree(dt) {
    for (const ev of maree.avancer(dt)) {
      if (ev.type === 'alerte') sons.alerte();
      else if (ev.type === 'montee') sons.montee();
      else if (ev.type === 'palier') deplacerEcume(ecume, maree.niveau);
      else if (ev.type === 'finale') { sons.montee(); hud.message('Marée finale ! L\'eau ne s\'arrêtera plus : construis vers le haut !'); }
    }
    monde.niveauMer = maree.niveau;
  }

  /**
   * Après les mouvements : dégâts de l'eau, sons de nage, voile bleu, et
   * élimination si la vie tombe à zéro.
   * @param {number} dt
   */
  function gererEau(dt) {
    const degats = exposition.mettreAJour(dt, joueur.dansLEau);
    if (degats > 0) {
      const r = sante.recevoir(degats);
      const ecran = versEcran({ x: joueur.position.x, y: joueur.position.y + 2, z: joueur.position.z });
      if (r.surBouclier > 0) hud.degats(r.surBouclier, 'bouclier', ecran.x, ecran.y);
      if (r.surVie > 0) hud.degats(r.surVie, 'vie', ecran.x, ecran.y - 18);
      if (r.elimine) eliminer();
    }
    if (joueur.nombrePlongeons !== entendu2.plongeons) {
      entendu2.plongeons = joueur.nombrePlongeons;
      sons.plouf();
      effets.gerbe({ x: joueur.position.x, y: monde.niveauMer, z: joueur.position.z });
    }
    const brasses = Math.floor(joueur.distanceNagee / 1.6);
    if (brasses !== entendu2.brasses) {
      entendu2.brasses = brasses;
      sons.brasse();
    }
    hud.voileEau(joueur.dansLEau);
    hud.maree(maree.etat(), REGLAGES.maree.alerte);
  }

  /** Ce que le joueur a déjà entendu de chaque bot (pas, plongeons). */
  const entenduBots = new Map();

  /**
   * Les bots proches s'entendent marcher (essentiel pour sentir un
   * adversaire approcher) ; ceux qui plongent font une gerbe d'eau.
   */
  function ecouterBots() {
    for (const bot of troupe.bots) {
      if (bot.elimine) continue;
      const c = bot.corps;
      const deja = entenduBots.get(bot) || { pas: 0, plongeons: c.nombrePlongeons };
      const pas = Math.floor(c.distanceParcourue / REGLAGES.joueur.longueurPas);
      if (pas !== deja.pas) {
        deja.pas = pas;
        const d = Math.hypot(c.position.x - joueur.position.x, c.position.y - joueur.position.y, c.position.z - joueur.position.z);
        sons.auLoin(d * 1.3, () => sons.pas(c.natureDuSol(), REGLAGES.sons.volumePasBots));
      }
      if (c.nombrePlongeons !== deja.plongeons) {
        deja.plongeons = c.nombrePlongeons;
        effets.gerbe({ x: c.position.x, y: monde.niveauMer, z: c.position.z });
      }
      entenduBots.set(bot, deja);
    }
  }

  /**
   * Vie à zéro : le personnage part en fumée, et la partie se termine.
   * @param {object|null} auteur - le bot qui l'a éliminé (null : la marée)
   */
  function eliminer(auteur = null) {
    if (fini) return;
    joueurElimine = true;
    entrees.toutRelacher();
    modele.objet.visible = false;
    effets.fumee({ x: joueur.position.x, y: joueur.position.y, z: joueur.position.z }, 0.6, 1.8);
    sons.destruction();
    if (auteur) hud.annonce(`${auteur.nom} t'a éliminé`, true);
    terminer(false, auteur);
  }

  /**
   * Termine la partie (une seule fois) et transmet le résultat à main.js,
   * qui affiche l'écran de fin.
   * @param {boolean} victoire
   * @param {object|null} [auteur]
   */
  function terminer(victoire, auteur = null) {
    if (fini) return;
    fini = true;
    const e = maree.etat();
    env.terminer({
      victoire,
      rang: rangFinal(victoire, troupe.vivants.length),
      total: troupe.bots.length + 1,
      auteur: auteur ? auteur.nom : null,
      temps: maree.temps / REGLAGES.maree.acceleration,
      paliers: e.phase === 'fin' ? e.nombrePaliers : e.palier - 1,
      nombrePaliers: e.nombrePaliers,
      ...stats,
    });
  }

  // --- Combat ----------------------------------------------------------------
  const _bout = new THREE.Vector3();
  let etatSante = '';

  /** Ce que les tirs du joueur peuvent toucher en plus du décor : les bots. */
  const ciblesJoueur = { liste: troupe.bots, tireur: joueurPerso, toucher: personnageTouche };

  /**
   * Un tir : chaque jet (8 pour la Bourrasque) part dans la direction du
   * viseur, un peu écartée ; les dégâts de tous les jets sont additionnés
   * par cible, pour n'afficher qu'un chiffre par cible et par tir.
   * @param {import('./armes.js').Arme} arme
   * @param {number} dispersion - degrés
   */
  function tirer(arme, dispersion) {
    const def = REGLAGES.armes[arme.type];
    camera3d.getWorldDirection(direction);
    const bout = modele.boutDeLArme(_bout) || camera3d.position;
    const touches = new Map(); // cible → { degats, tete, point }
    for (let n = 0; n < def.plombs; n++) {
      const jet = trajetDuJet(monde, camera3d.position, ecarter(direction, dispersion), camera.distance, joueur.position, def.portee, ciblesJoueur);
      effets.trainee(bout, jet.point, def.couleurJet);
      if (!jet.touche) continue;
      const dx = joueur.position.x - jet.point.x, dz = joueur.position.z - jet.point.z;
      const l = Math.hypot(dx, dz) || 1;
      effets.eclats(jet.point, { x: dx / l, z: dz / l }, 'eau');
      const o = jet.objet;
      // Un bot, un mannequin, ou une pièce construite.
      const cible = jet.personnage || (o && (o.cible || o.piece));
      if (!cible) continue;
      const tete = jet.personnage ? jet.tete : Boolean(o.cible) && jet.point.y >= o.cible.teteY;
      const t = touches.get(cible) || { degats: 0, tete: false, point: jet.point, versTireur: { x: dx / l, z: dz / l } };
      t.degats += degatsDUnJet(arme, jet.distance, tete);
      t.tete = t.tete || tete;
      touches.set(cible, t);
    }
    for (const [cible, t] of touches) appliquerTouche(cible, t);
    troupe.entendre(joueurPerso); // les bots proches entendent le tir
    effets.eclairTir(bout);
    sons.tir(arme.type);
    modele.tirer();
    camera.reculer(def.recul);
  }

  /**
   * Applique les dégâts d'un tir à une cible : bot, mannequin ou pièce construite.
   * @param {object} cible - bot (avec corps), mannequin (avec sante) ou pièce (avec pv)
   * @param {{degats:number, tete:boolean, point:object, versTireur:{x:number,z:number}}} t
   */
  function appliquerTouche(cible, t) {
    const ecran = versEcran(t.point);
    if (cible.corps) {
      // Un bot : il encaisse, montre sa barre de vie et riposte.
      const r = cible.recevoir(t.degats, joueurPerso, t.tete);
      stats.degats += r.surBouclier + r.surVie;
      if (r.surBouclier > 0) hud.degats(Math.round(r.surBouclier), 'bouclier', ecran.x, ecran.y);
      if (r.surVie > 0) hud.degats(Math.round(r.surVie), t.tete ? 'tete' : 'vie', ecran.x, ecran.y - 18);
      hud.touche(t.tete);
      sons.touche(t.tete);
      dessinTroupe.montrerVie(cible);
    } else if (cible.sante) {
      const r = ile.mannequins.toucher(cible, t.degats);
      if (r.surBouclier > 0) hud.degats(r.surBouclier, 'bouclier', ecran.x, ecran.y);
      if (r.surVie > 0) hud.degats(r.surVie, t.tete ? 'tete' : 'vie', ecran.x, ecran.y - 18);
      hud.touche(t.tete);
      sons.touche(t.tete);
      if (r.elimine) {
        effets.fumee({ x: cible.x, y: cible.sol, z: cible.z }, 0.6, 2);
        sons.destruction();
      }
    } else {
      hud.degats(t.degats, 'vie', ecran.x, ecran.y);
      if (construction.endommager(cible, t.degats)) {
        dessinConstructions.casser(cible);
        effets.fumee({ x: cible.x, y: cible.base, z: cible.z }, 1.6, cible.sommet - cible.base);
        sons.casse();
      } else {
        dessinConstructions.abimer(cible, t.versTireur);
      }
    }
  }

  /**
   * Fait avancer le combat : visée (clic droit), tirs (clic gauche),
   * recharge, et HUD (viseur, munitions, vie, objet à ramasser).
   * @param {number} dt
   */
  function gererCombat(dt) {
    const emplacement = construction.mode ? 1 : recolte.emplacement;
    const arme = arsenal.armeEn(emplacement);
    const def = arme ? REGLAGES.armes[arme.type] : null;
    const vise = Boolean(arme) && entrees.boutonDroit;
    camera.viser(vise, def ? def.zoom : 1, dt);
    const etat = {
      vise,
      enMouvement: Math.hypot(joueur.vitesse.x, joueur.vitesse.z) > 1,
      enLAir: !joueur.auSol,
    };
    for (const ev of arsenal.mettreAJour(dt, emplacement, entrees.boutonGauche && !construction.mode, etat)) {
      if (ev.type === 'tir') tirer(ev.arme, ev.dispersion);
      else if (ev.type === 'vide') { sons.vide(); hud.message('Plus de munitions pour cette arme : cherche une caisse (F pour ramasser).'); }
      else if (ev.type === 'rechargeDebut') sons.recharge();
    }
    // Viseur : son cercle suit l'écart du tir, converti en pixels à l'écran.
    if (arme) {
      const demiChamp = THREE.MathUtils.degToRad(camera3d.fov / 2);
      const ecart = THREE.MathUtils.degToRad(arsenal.dispersion(arme, etat));
      hud.viseurArme((Math.tan(ecart) / Math.tan(demiChamp)) * (window.innerHeight / 2));
    } else {
      hud.viseurArme(null);
    }
    hud.armes(arsenal, emplacement);
    const cleSante = `${sante.vie}|${sante.bouclier}`;
    if (cleSante !== etatSante) { etatSante = cleSante; hud.sante(sante); }
    // Objet à ramasser à portée de main.
    const objet = ile.butin.plusProche(joueur.position);
    let invitation = null;
    if (objet && objet.genre === 'arme') {
      invitation = { texte: `${REGLAGES.armes[objet.arme.type].nom} (${REGLAGES.raretes[objet.arme.rarete].nom})`, couleur: REGLAGES.raretes[objet.arme.rarete].couleur };
    } else if (objet && objet.genre === 'potion') {
      invitation = { texte: `Potion de bouclier (+${objet.quantite})`, couleur: '#58b8ff' };
    } else if (objet) {
      invitation = { texte: `Munitions : ${objet.quantite} ${objet.munition}` };
    }
    hud.ramasser(invitation);
  }

  // --- Construction ----------------------------------------------------------
  const pose = { attente: 0, boutonAvant: false };

  /**
   * Montre l'aperçu de la pièce visée et pose des pièces tant que le clic
   * gauche est maintenu (une nouvelle pièce dès que l'emplacement visé
   * change : on construit en courant). Un refus n'est signalé qu'au clic.
   * @param {number} dt
   */
  function gererConstruction(dt) {
    const cible = construction.cible(joueur.position, camera.lacet, construction.mode, joueur.objetSousLesPieds);
    dessinConstructions.montrerCible(cible);
    hud.construction(construction.mode, construction.materiauDisponible());
    const nouveauClic = entrees.boutonGauche && !pose.boutonAvant;
    pose.boutonAvant = entrees.boutonGauche;
    pose.attente = Math.max(0, pose.attente - dt);
    if (!cible || !entrees.boutonGauche || pose.attente > 0) return;
    if (cible.valide) {
      const piece = construction.poser(cible);
      dessinConstructions.ajouter(piece);
      stats.pieces++;
      sons.construction(piece.materiau);
      pose.attente = REGLAGES.construction.delaiRafale;
    } else if (nouveauClic) {
      sons.refus();
      hud.message(cible.raison === 'materiaux'
        ? `Il te faut ${REGLAGES.construction.cout} matériaux : récolte du bois, de la pierre ou du métal à la pioche (touche 1).`
        : 'Il y a déjà une pièce à cet endroit.');
    }
  }

  /**
   * Montre un coup de pioche (du joueur ou d'un bot) : éclats, son,
   * tremblement de l'objet, ou sa disparition en fumée.
   * @param {object} ev - événement 'coup' (voir recolte.js → frapper)
   * @param {{x:number, z:number}} depuis - position de celui qui frappe
   * @param {(jouer: () => void) => void} son - joue un son (à pleine force, ou atténué par la distance)
   */
  function afficherCoup(ev, depuis, son) {
    const materiau = ev.ressource ? ev.ressource.materiau : 'aucun';
    // Direction de l'objet vers celui qui frappe (pour les éclats et le tremblement).
    const dx = depuis.x - ev.point.x;
    const dz = depuis.z - ev.point.z;
    const longueur = Math.hypot(dx, dz) || 1;
    effets.eclats(ev.point, { x: dx / longueur, z: dz / longueur }, materiau);
    son(() => sons.frappe(materiau));
    if (!ev.ressource) return;
    const { groupe, index } = ev.ressource.visuel;
    if (ev.detruit) {
      groupe.cacher(index);
      const o = ev.objet;
      const taille = o.rayon || Math.max(o.demiX, o.demiZ);
      effets.fumee({ x: o.x, y: o.base, z: o.z }, taille, o.sommet - o.base);
      son(() => sons.destruction());
    } else {
      groupe.secouer(index, -dx / longueur, -dz / longueur);
      groupe.user(index, ev.ressource.pv / ev.ressource.pvMax);
    }
  }

  /**
   * Transforme les événements des bots en images et en sons (atténués avec
   * la distance) : gestes et coups de pioche, pièces posées, ramassages.
   * @param {object[]} evenements
   */
  function gererEvenementsBots(evenements) {
    for (const ev of evenements) {
      // Position de la source du son : le bot qui agit, ou celui qui est éliminé
      // (un événement « elimination » n'a pas de bot qui agit).
      const p = (ev.bot || ev.victime).corps.position;
      const distance = Math.hypot(p.x - joueur.position.x, p.y - joueur.position.y, p.z - joueur.position.z);
      const auLoin = (jouer) => sons.auLoin(distance, jouer);
      if (ev.type === 'geste') {
        dessinTroupe.frapper(ev.bot);
        auLoin(() => sons.geste());
      } else if (ev.type === 'coup') {
        afficherCoup(ev, p, auLoin);
      } else if (ev.type === 'pose') {
        dessinConstructions.ajouter(ev.piece);
        auLoin(() => sons.construction(ev.piece.materiau));
      } else if (ev.type === 'ramasse') {
        auLoin(() => sons.ramassage());
      } else if (ev.type === 'tir') {
        afficherTirBot(ev, distance, auLoin);
      } else if (ev.type === 'touche') {
        if (ev.cible !== joueurPerso) dessinTroupe.montrerVie(ev.cible);
      } else if (ev.type === 'piece') {
        if (ev.casse) {
          dessinConstructions.casser(ev.piece);
          effets.fumee({ x: ev.piece.x, y: ev.piece.base, z: ev.piece.z }, 1.6, ev.piece.sommet - ev.piece.base);
          auLoin(() => sons.casse());
        } else {
          dessinConstructions.abimer(ev.piece, ev.versTireur);
        }
      } else if (ev.type === 'recharge') {
        auLoin(() => sons.recharge());
      } else if (ev.type === 'elimination') {
        afficherElimination(ev, auLoin);
      }
    }
    // Plus aucun bot et le joueur toujours là : victoire ! (Vérifié après
    // toutes les éliminations de l'image : plusieurs bots peuvent tomber
    // en même temps, et chacune doit compter.)
    if (!joueurElimine && troupe.vivants.length === 0) terminer(true);
  }

  /**
   * Tir d'un bot : traînées d'eau, éclaboussures, éclair au bout de
   * l'arme, son (atténué avec la distance). Au-delà de 90 m, on ne dessine
   * rien (invisible de toute façon).
   */
  function afficherTirBot(ev, distance, auLoin) {
    dessinTroupe.tirer(ev.bot);
    auLoin(() => sons.tir(ev.arme.type));
    if (distance > 90) return;
    const couleur = REGLAGES.armes[ev.arme.type].couleurJet;
    const p = ev.bot.corps.position;
    for (const jet of ev.jets) {
      effets.trainee(ev.depart, jet.point, couleur);
      if (!jet.touche) continue;
      const dx = p.x - jet.point.x, dz = p.z - jet.point.z, l = Math.hypot(dx, dz) || 1;
      effets.eclats(jet.point, { x: dx / l, z: dz / l }, 'eau');
    }
    effets.eclairTir(ev.depart);
  }

  /**
   * Un bot est éliminé : nuage de fumée, son, annonce en haut à droite.
   */
  function afficherElimination(ev, auLoin) {
    const p = ev.victime.corps.position;
    effets.fumee({ x: p.x, y: p.y, z: p.z }, 0.6, 2);
    auLoin(() => sons.destruction());
    const victime = ev.victime.nom;
    if (ev.auteur === joueurPerso) {
      stats.eliminations++;
      sons.elimination();
      hud.annonce(`Tu as éliminé ${victime}`, true);
    }
    else if (ev.auteur) hud.annonce(`${ev.auteur.nom} a éliminé ${victime}`);
    else hud.annonce(`${victime} a été emporté par la marée`);
  }

  /**
   * Fait avancer la récolte et transmet ses événements au dessin, aux sons
   * et au HUD.
   * @param {number} dt
   */
  function gererRecolte(dt) {
    // En construction, le clic pose des pièces : pas de coup de pioche.
    const frapper = entrees.boutonGauche && !construction.mode;
    for (const ev of recolte.mettreAJour(dt, frapper, cibleActuelle)) {
      if (ev.type === 'geste') {
        modele.frapper();
        sons.geste();
      } else if (ev.type === 'coup') {
        afficherCoup(ev, joueur.position, (jouer) => jouer());
        if (ev.ressource) {
          stats.materiaux += ev.gain;
          const ecran = versEcran(ev.point);
          hud.gain(ev.ressource.materiau, ev.gain, ecran.x, ecran.y);
        }
      }
    }
    // Viseur et nom de l'objet visé.
    const visee = recolte.piocheEnMain && !construction.mode ? cibleActuelle() : null;
    const ressource = visee && visee.aPortee ? visee.objet.ressource : null;
    hud.cible(ressource || null);
    hud.materiaux(recolte.inventaire.stock);
  }

  // Le HUD repart de zéro (il gardait l'affichage de la partie précédente).
  mettreAJourMain();
  hud.sante(sante);
  hud.materiaux(recolte.inventaire.stock);
  const positionAffichee = { x: 0, y: 0, z: 0 };

  return {
    ile, monde, joueur, joueurPerso, troupe, carte, maree, sante, arsenal, recolte, construction,
    dessinConstructions, dessinTroupe, stats,

    /** Vrai une fois la partie terminée. */
    get fini() { return fini; },

    /** Vrai une fois le saut en parapluie lancé. */
    get sautee() { return sautee; },

    /**
     * Lance la partie : le joueur saute en parapluie au-dessus du point
     * choisi sur la carte, les bots aussi, ailleurs dans l'île.
     * @param {{x:number, z:number}} point
     */
    sauter(point) {
      if (sautee) return;
      sautee = true;
      joueur.sauterEnParapluie(point.x, point.z);
      fermeturesVues = joueur.nombreFermetures;
      camera.lacet = Math.atan2(point.x, point.z); // regard vers le centre de l'île
      camera.tangage = -0.45;                      // un peu vers le bas : on voit où l'on va
      modele.objet.visible = true;
      troupe.sauter(point);
      modele.afficherPioche(false); // les mains tiennent le parapluie
      sons.parapluie(true);
      // (Espaces insécables : « Z Q S D » ne se coupe jamais en deux lignes.)
      hud.message('Dirige ta descente avec Z Q S D !');
    },

    /** Personnages encore en jeu (le joueur compris). */
    get restants() { return troupe.vivants.length + (joueurElimine ? 0 : 1); },

    /**
     * Fait avancer la partie d'une image : marée, bots, joueur, récolte,
     * construction, combat, eau.
     * @param {number} dt - secondes
     * @returns {number} alpha (fraction du pas de calcul, pour l'affichage)
     */
    avancer(dt) {
      gererMaree(dt);
      // Les bots réfléchissent (quelques fois par seconde chacun)…
      const contexteBots = troupe.contexte(maree.etat(), ile.butin, { joueur: joueurPerso, difficulte: difficulte || preferences.difficulte });
      troupe.penser(dt, contexteBots);
      const { avant, lateral } = entrees.direction();
      const decoupage = boucle.avancer(dt);
      for (let n = 0; n < decoupage.nombrePas; n++) {
        joueur.pas(REGLAGES.physique.pas, { avant, lateral, lacet: camera.lacet });
        // … et bougent au même rythme que le joueur.
        troupe.pas(REGLAGES.physique.pas, contexteBots, joueur);
      }
      gererEvenementsBots(contexteBots.evenements);
      jouerSons();
      ecouterBots();
      if (joueur.nombreFermetures !== fermeturesVues) {
        fermeturesVues = joueur.nombreFermetures; // posé : le parapluie se referme
        sons.parapluie(false);
        mettreAJourMain(); // la pioche revient en main
      }
      // Pendant la descente, on ne récolte, ne construit ni ne tire.
      if (!joueur.parapluie) {
        gererRecolte(dt);
        gererConstruction(dt);
        gererCombat(dt);
      }
      gererEau(dt);
      hud.restants(this.restants);
      return decoupage.alpha;
    },

    /**
     * Place et anime tout ce qui appartient à la partie, pour l'image en cours.
     * @param {number} alpha
     * @param {number} dt
     * @param {number} temps - secondes depuis le lancement (vagues, vent)
     */
    animer(alpha, dt, temps) {
      joueur.positionAffichee(alpha, positionAffichee);
      camera.mettreAJour(positionAffichee, dt);
      modele.mettreAJour(joueur, positionAffichee, camera.lacet, dt, camera.distance);
      parapluie.visible = joueur.parapluie && !joueurElimine;
      if (parapluie.visible) {
        parapluie.position.set(positionAffichee.x, positionAffichee.y, positionAffichee.z);
        parapluie.rotation.y = camera.lacet;
      }
      dessinTroupe.animer(alpha, dt, camera3d.position);
      const e = maree.etat();
      animerMer(mer, ecume, temps, monde.niveauMer, e.phase === 'montee' || e.finale === 'montee', dt);
      ile.animer(dt, positionAffichee, temps);
      eclairage.suivre(positionAffichee);
      dessinConstructions.animer(dt, positionAffichee);
    },

    /** Démonte la partie : tout est retiré de la scène et la mémoire libérée. */
    detruire() {
      fini = true;
      for (const objet of [ile.objet, dessinConstructions.objet, dessinTroupe.objet]) {
        scene.remove(objet);
        liberer(objet);
      }
      monde.surModification = null;
    },
  };
}
