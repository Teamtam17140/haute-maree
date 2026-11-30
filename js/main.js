/**
 * main.js — Le chef d'orchestre du jeu.
 *
 * Il :
 *  1. vérifie que l'appareil convient (clavier + souris) et que la 3D marche ;
 *  2. crée ce qui dure toute la session : moteur 3D, lumières, ciel, mer,
 *     personnage dessiné, caméra, commandes, sons, HUD, réglages ;
 *  3. crée une PARTIE (partie.js : île, joueur, bots, marée…), puis une
 *     nouvelle à chaque « Rejouer », sans recharger la page ;
 *  4. gère les états : « accueil » (l'île tourne derrière) → « carte » (choix
 *     du point d'atterrissage) → « jeu » (descente en parapluie, puis la
 *     partie) ⇄ « pause » → « fin » (victoire ou défaite, statistiques,
 *     records) → « carte » (Rejouer) ou « accueil » ;
 *  5. fait tourner la boucle principale, une fois par image affichée :
 *     souris → partie (marée, bots, mouvements, récolte, construction,
 *     combat, eau) → animations → dessin.
 */

import * as THREE from 'three';
import { COUCHES } from './monde/geometrie.js';
import { REGLAGES } from './reglages.js';
import { enRadians } from './outils.js';
import { Terrain } from './monde/ile.js';
import { creerEffets } from './monde/effets.js';
import { Hud } from './interface/hud.js';
import { creerMer, creerEcume } from './monde/mer.js';
import { formaterDuree } from './maree.js';
import { creerEclairage } from './monde/lumiere.js';
import { creerCiel, creerNuages } from './monde/ciel.js';
import { Sons } from './sons.js';
import { creerModeleJoueur } from './joueur-modele.js';
import { CameraEpaule } from './camera.js';
import { Entrees, capturerSouris } from './clavier-souris.js';
import { BouclePasFixe } from './boucle.js';
import { CompteurImages } from './interface/fps.js';
import { Ecrans, appareilTactileSeul } from './interface/ecrans.js';
import { lirePreferences } from './interface/preferences.js';
import { brancherReglages } from './interface/panneau-reglages.js';
import { lireRecords, enregistrerRecords, ajouterResultat, texteRang, enregistrerDefi, lireDefis } from './interface/records.js';
import { lancerConfettis } from './interface/confettis.js';
import { FinesseAuto, finesseImage } from './qualite.js';
import { creerPartie } from './partie.js';
import { creerParapluie } from './monde/parapluie.js';
import { intensiteMusique } from './musique.js';
import { MiniCarte } from './interface/mini-carte.js';
import {
  numeroDuJour, codeDefi, lireMessage, graineDuDefi, pointDuDefi, meilleurQue, texteResultat,
  difficulteDuDefi, nomDifficulte, semaineDeDefis,
} from './defi.js';
import { Bot } from './bots/bot.js';
import { CarteAtterrissage, plageAuHasard, ETENDUE_CARTE } from './interface/carte-atterrissage.js';

const ecrans = new Ecrans(document);
window.hauteMareePret = true; // le code est chargé (voir garde-fou dans index.html)

if (appareilTactileSeul()) {
  // Téléphone ou tablette sans clavier : on explique, on ne charge pas la 3D.
  ecrans.afficher('tactile');
} else {
  demarrer();
}

/** Délai entre la fin de la partie et l'écran de fin (on voit la fumée, les confettis…). */
const DELAI_ECRAN_FIN = 1.2;

/**
 * Crée le moteur de rendu 3D. Renvoie null si la 3D (WebGL) n'est pas
 * disponible sur cet ordinateur.
 * @param {HTMLCanvasElement} canvas
 */
function creerRendu(canvas) {
  try {
    // La finesse de l'image (nombre de pixels calculés) est réglée dans
    // adapterTaille(), selon la taille de la fenêtre.
    return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
}

/** Construit le jeu et lance la boucle principale. */
function demarrer() {
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('scene'));
  const rendu = creerRendu(canvas);
  if (!rendu) {
    ecrans.erreur("Ton navigateur n'arrive pas à afficher la 3D. Mets-le à jour, ou essaie avec Chrome, Edge ou Firefox. Si ça ne suffit pas, active « l'accélération matérielle » dans ses paramètres.");
    return;
  }

  // --- Ce qui dure toute la session ------------------------------------------
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#d6f1ff', 140, 650); // l'horizon se fond dans le ciel
  // Lumière du ciel et soleil, avec de vraies ombres qui suivent le joueur.
  const eclairage = creerEclairage(scene, rendu);
  // Le relief ne change jamais (formule fixe) : l'écume du rivage et la
  // carte d'atterrissage sont créées une fois pour toutes.
  const terrainFixe = new Terrain();
  const ecume = creerEcume(terrainFixe);
  const ciel = creerCiel();
  const nuages = creerNuages();
  const effets = creerEffets();
  const mer = creerMer();
  const modele = creerModeleJoueur();
  const parapluie = creerParapluie('#ff6b3d'); // corail, comme la veste du personnage
  scene.add(mer, ecume, ciel, nuages.objet, effets.objet, modele.objet, parapluie);

  const camera3d = new THREE.PerspectiveCamera(60, 1, 0.1, 1500);
  // La caméra voit les formes détaillées (couche VUE), pas les formes
  // simplifiées réservées aux ombres (voir geometrie.js, COUCHES).
  camera3d.layers.enable(COUCHES.vue);
  const camera = new CameraEpaule(camera3d, null); // le monde lui est donné par chaque partie
  const entrees = new Entrees(window);
  const boucle = new BouclePasFixe(REGLAGES.physique.pas, REGLAGES.physique.pasMaxParImage);
  const compteur = new CompteurImages(document.getElementById('fps'));
  const sons = new Sons();
  const hud = new Hud(document);

  // --- Réglages du joueur (pause, accueil), mémorisés dans le navigateur -----
  let champBase = 60; // angle de vue vertical sans zoom (calculé dans adapterTaille)
  const preferences = lirePreferences();
  const finesseAuto = new FinesseAuto(); // finesse d'image adaptative (voir qualite.js)
  /** Applique un niveau de qualité : ombres, herbe, finesse de l'image. */
  function reglerQualite(qualite) {
    eclairage.reglerQualite(qualite);
    if (partie) partie.ile.reglerQualite(qualite);
    adapterTaille();
  }

  // --- Les parties -----------------------------------------------------------
  /** @type {'accueil'|'carte'|'jeu'|'pause'|'fin'} */
  let etat = 'accueil';
  /** @type {ReturnType<typeof creerPartie> | null} */
  let partie = null;
  let records = lireRecords();
  const env = {
    scene, camera3d, camera, entrees, sons, hud, effets, modele, ecume, mer, eclairage, boucle, preferences, parapluie,
    terminer: finDePartie,
  };

  /** Défi en cours (numéro), ou null pour une partie normale. */
  let defiEnCours = null;
  /** Résultat d'un ami à battre sur ce défi (tiré de son message), ou null. */
  let aBattre = null;

  /**
   * Remplace la partie en cours par une partie toute neuve.
   * @param {number|null} [defi] - numéro de défi : même départ pour tous,
   *        difficulté du jour (voir defi.js)
   */
  function nouvellePartie(defi = null) {
    if (partie) partie.detruire();
    defiEnCours = defi;
    if (!defi) aBattre = null;
    partie = creerPartie(env, defi ? { graine: graineDuDefi(defi), difficulte: difficulteDuDefi(defi) } : {});
    hud.restants(partie.restants);
    hud.defi(defi ? texteDefiHud(defi) : null);
  }

  /** Rappel du défi dans le HUD : « MAREE-334 · Difficile · à battre : 3e ». */
  function texteDefiHud(numero) {
    const difficulte = difficulteDuDefi(numero);
    const niveau = difficulte === 'normal' ? '' : ` · ${nomDifficulte(difficulte)}`;
    const cible = aBattre ? ` · à battre : ${texteRang(aBattre.rang)}` : '';
    return `${codeDefi(numero)}${niveau}${cible}`;
  }

  /**
   * Lance un défi : partie au départ imposé, saut immédiat au point du défi
   * (pas de carte : tout le monde atterrit au même endroit).
   * @param {number} numero
   * @param {object|null} [ami] - résultat d'un ami à battre (son message collé)
   */
  function jouerDefi(numero, ami = null) {
    sons.demarrer();
    aBattre = ami;
    nouvellePartie(numero);
    partie.sauter(pointDuDefi(terrainFixe, numero));
    etat = 'carte'; // (« jeu » dès que la souris est capturée)
    lancerOuReprendre();
  }

  brancherReglages(preferences, { camera, compteur, sons, reglerQualite });

  /**
   * La partie est terminée (appelée une fois par partie.js) : son, records,
   * puis écran de fin après un court instant.
   * @param {object} resultat - voir partie.js → terminer
   */
  function finDePartie(resultat) {
    entrees.actif = false;
    entrees.toutRelacher();
    if (resultat.victoire) sons.victoire(); else sons.defaite();
    const maj = ajouterResultat(records, resultat);
    records = maj.records;
    enregistrerRecords(records);
    const defi = defiEnCours ? { numero: defiEnCours, ...enregistrerDefi(defiEnCours, resultat, meilleurQue) } : null;
    setTimeout(() => {
      etat = 'fin';
      remplirEcranFin(resultat, maj.nouveaux, defi);
      ecrans.afficher('fin');
      if (document.pointerLockElement) document.exitPointerLock();
      if (resultat.victoire) lancerConfettis(/** @type {HTMLCanvasElement} */ (document.getElementById('confettis')));
      document.getElementById('bouton-rejouer').focus();
    }, DELAI_ECRAN_FIN * 1000);
  }

  /** Écrit le résultat, les statistiques et les records sur l'écran de fin. */
  function remplirEcranFin(r, nouveaux, defi = null) {
    const ecran = document.getElementById('ecran-fin');
    ecran.classList.toggle('victoire', r.victoire);
    document.getElementById('rang-fin').textContent = texteRang(r.rang);
    document.getElementById('titre-fin').textContent = r.victoire
      ? 'Dernier au-dessus des flots !'
      : r.auteur ? `Éliminé par ${r.auteur}` : 'Emporté par la marée';
    document.getElementById('sous-titre-fin').textContent = r.victoire
      ? `Tu as survécu à la marée et à tes ${r.total - 1} adversaires.`
      : `Tu termines ${texteRang(r.rang)} sur ${r.total}. ${r.auteur ? 'Un mur posé à temps (touche A) peut te sauver !' : 'Construis plus haut la prochaine fois !'}`;
    const stats = [
      ['Éliminations', r.eliminations],
      ['Temps de survie', formaterDuree(r.temps)],
      ['Dégâts infligés', Math.round(r.degats)],
      ['Pièces construites', r.pieces],
      ['Matériaux récoltés', r.materiaux],
      ['Paliers de marée', `${r.paliers} / ${r.nombrePaliers}`],
    ];
    document.getElementById('stats-fin').replaceChildren(...stats.map(([nom, valeur]) => {
      const bloc = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = nom;
      dd.textContent = String(valeur);
      bloc.append(dt, dd);
      return bloc;
    }));
    const noms = { rang: 'meilleur rang', eliminations: 'éliminations', survie: 'plus longue survie' };
    const ligne = document.getElementById('records-fin');
    ligne.replaceChildren();
    if (nouveaux.length) {
      const fort = document.createElement('strong');
      fort.textContent = `Nouveau record : ${nouveaux.map((n) => noms[n]).join(', ')} !`;
      ligne.append(fort, ' ');
    }
    ligne.append(texteRecords());
    ligne.hidden = false;
    afficherRecordsAccueil();
    // Défi : meilleur résultat sur ce défi, et texte à envoyer aux amis.
    const bloc = document.getElementById('defi-fin');
    bloc.hidden = !defi;
    boutonRejouer.textContent = defi ? 'Rejouer ce défi' : 'Rejouer';
    if (defi) {
      const m = defi.meilleur;
      document.getElementById('texte-defi-fin').textContent = defi.nouveau
        ? `Défi ${codeDefi(defi.numero)} : nouveau meilleur résultat !`
        : `Défi ${codeDefi(defi.numero)} · ton meilleur : ${texteRang(m.rang)} sur ${m.total}, ${m.eliminations} élimination${m.eliminations > 1 ? 's' : ''}.`;
      // Résultat de l'ami (message collé à l'accueil) : battu ou pas, cette partie-ci ?
      const ami = document.getElementById('ami-defi-fin');
      ami.hidden = !aBattre;
      if (aBattre) {
        const resume = `${texteRang(aBattre.rang)} sur ${aBattre.total}, ${aBattre.eliminations} élimination${aBattre.eliminations > 1 ? 's' : ''}`;
        ami.textContent = meilleurQue(r, aBattre)
          ? `Résultat à battre : ${resume}. Battu ! Envoie ton résultat pour le prouver.`
          : `Résultat à battre : ${resume}. Pas encore battu : rejoue ce défi !`;
        ami.classList.toggle('battu', meilleurQue(r, aBattre));
      }
      document.getElementById('message-copie').textContent = '';
      resultatACopier = texteResultat(defi.numero, r, adresseDuJeu());
    }
  }

  let resultatACopier = '';
  /** Adresse du jeu (celle de cette page, sans « index.html »). */
  function adresseDuJeu() {
    return location.origin + location.pathname.replace(/index\.html$/, '');
  }
  document.getElementById('bouton-copier').addEventListener('click', async () => {
    const message = document.getElementById('message-copie');
    try {
      await navigator.clipboard.writeText(resultatACopier);
      message.textContent = 'Copié ! Colle-le dans un message pour défier tes amis.';
    } catch {
      // Copie refusée par le navigateur : on affiche le texte pour le copier à la main.
      message.textContent = resultatACopier;
    }
  });

  /** Résumé des records, en une ligne. */
  function texteRecords() {
    const r = records;
    // «   » : espace insécable (le « : » ne part jamais seul à la ligne).
    const victoires = `${r.victoires} victoire${r.victoires > 1 ? 's' : ''}`;
    const rang = r.meilleurRang ? ` · meilleur rang : ${texteRang(r.meilleurRang)}` : '';
    return `${r.parties} partie${r.parties > 1 ? 's' : ''} · ${victoires}${rang} · record d'éliminations : ${r.plusEliminations} · plus longue survie : ${formaterDuree(r.plusLongueSurvie)}`;
  }

  /** Les records sur l'écran d'accueil (s'il y a déjà eu une partie). */
  function afficherRecordsAccueil() {
    const ligne = document.getElementById('records-accueil');
    ligne.hidden = records.parties === 0;
    ligne.textContent = records.parties ? `Tes records : ${texteRecords()}` : '';
    afficherSemaineDefis();
  }

  // --- Souris capturée = partie en cours ; libérée = pause -------------------
  /** Capture la souris ; la suite se passe dans « pointerlockchange ». */
  function lancerOuReprendre() {
    sons.demarrer(); // le navigateur n'autorise le son qu'après un clic
    capturerSouris(canvas).catch(() => {
      // Refus du navigateur : soit on a recliqué moins d'une seconde après
      // Échap (il faut juste recliquer), soit la page est affichée dans un
      // cadre qui interdit la capture (il faut un vrai navigateur).
      ecrans.informer(
        etat === 'pause'
          ? 'Le navigateur demande un court instant après Échap. Clique à nouveau sur « Reprendre ».'
          : 'La souris n\'a pas pu être capturée. Clique à nouveau. Si rien ne se passe, ouvre le jeu dans Chrome, Edge ou Firefox à l\'adresse localhost:8000.',
      );
    });
  }

  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) {
      if (etat === 'fin' || !partie.sautee) return; // (capture tardive après la fin, ou avant le saut)
      etat = 'jeu';
      entrees.toutRelacher();
      entrees.actif = !partie.fini;
      boucle.reinitialiser();
      ecrans.afficher(null);
      sons.demarrer();
    } else if (etat === 'jeu' && !partie.fini) {
      // Souris libérée (Échap, changement de fenêtre…) : pause.
      etat = 'pause';
      entrees.actif = false;
      entrees.toutRelacher();
      ecrans.afficher('pause');
      sons.suspendre();
    }
  });

  // --- Carte d'atterrissage ---------------------------------------------------
  const carte = new CarteAtterrissage(/** @type {HTMLCanvasElement} */ (document.getElementById('carte-ile')), terrainFixe);
  const boutonSauter = /** @type {HTMLButtonElement} */ (document.getElementById('bouton-sauter'));
  const messageCarte = document.getElementById('message-carte');
  carte.surChoix = (point) => {
    messageCarte.textContent = point ? '' : "Ici, c'est la mer ! Choisis un endroit sur l'île.";
    boutonSauter.disabled = !carte.point;
  };

  /** Montre la carte (le dernier point choisi est déjà marqué ; sinon une plage au hasard). */
  function montrerCarte() {
    etat = 'carte';
    sons.demarrer(); // le son est autorisé : on vient de cliquer
    if (!carte.point) {
      const p = plageAuHasard(terrainFixe);
      carte.choisir(p.x, p.z);
    }
    messageCarte.textContent = '';
    ecrans.afficher('carte');
    boutonSauter.focus();
  }

  boutonSauter.addEventListener('click', () => {
    if (!carte.point) return;
    partie.sauter(carte.point);
    lancerOuReprendre(); // la souris est capturée : la descente commence
  });
  document.getElementById('bouton-hasard').addEventListener('click', () => {
    // Un endroit au hasard sur toute l'île (pas seulement les plages).
    for (let essai = 0; essai < 50; essai++) {
      const x = (Math.random() * 2 - 1) * ETENDUE_CARTE * 0.8, z = (Math.random() * 2 - 1) * ETENDUE_CARTE * 0.8;
      if (carte.choisir(x, z)) break;
    }
  });

  // « Commandes » sur l'accueil : montre ou cache la liste des touches.
  const boutonCommandes = document.getElementById('bouton-commandes');
  boutonCommandes.addEventListener('click', () => {
    const liste = document.getElementById('commandes-accueil');
    liste.hidden = !liste.hidden;
    boutonCommandes.setAttribute('aria-expanded', String(!liste.hidden));
  });

  const boutonJouer = /** @type {HTMLButtonElement} */ (document.getElementById('bouton-jouer'));
  boutonJouer.addEventListener('click', () => {
    if (defiEnCours) nouvellePartie(); // on revient d'un défi : partie normale
    montrerCarte();
  });

  // --- Défi du jour, ou défi reçu d'un ami -------------------------------------
  const boutonDefi = document.getElementById('bouton-defi');
  const difficulteDuJour = difficulteDuDefi(numeroDuJour());
  boutonDefi.textContent = `Défi du jour : ${codeDefi(numeroDuJour())}`
    + (difficulteDuJour === 'normal' ? '' : ` · ${nomDifficulte(difficulteDuJour)}`);
  boutonDefi.addEventListener('click', () => jouerDefi(numeroDuJour()));
  const boutonAmi = document.getElementById('bouton-defi-ami');
  const formDefi = document.getElementById('form-defi');
  boutonAmi.addEventListener('click', () => {
    formDefi.hidden = !formDefi.hidden;
    boutonAmi.setAttribute('aria-expanded', String(!formDefi.hidden));
    if (!formDefi.hidden) document.getElementById('code-defi').focus();
  });
  formDefi.addEventListener('submit', (e) => {
    e.preventDefault();
    // Un code seul, ou tout le message de l'ami (son résultat devient « à battre »).
    const lu = lireMessage(/** @type {HTMLInputElement} */ (document.getElementById('code-defi')).value);
    const message = document.getElementById('message-defi');
    if (!lu) {
      message.textContent = 'Code inconnu : tape par exemple MAREE-334, ou colle le message reçu.';
      return;
    }
    message.textContent = '';
    jouerDefi(lu.numero, lu.ami);
  });

  /**
   * Les défis de la semaine, sous le bouton du défi : un petit carré par jour,
   * avec le meilleur rang obtenu (« – » si pas joué). Caché tant qu'aucun
   * défi de la semaine n'a été joué.
   */
  function afficherSemaineDefis() {
    const bloc = document.getElementById('semaine-defis');
    const semaine = semaineDeDefis(lireDefis());
    bloc.hidden = !semaine.some((j) => j.meilleur);
    if (bloc.hidden) return;
    const liste = bloc.querySelector('ol');
    liste.replaceChildren(...semaine.map((j) => {
      const case_ = document.createElement('li');
      case_.className = 'jour-defi' + (j.aujourdhui ? ' aujourdhui' : '') + (j.meilleur ? ' joue' : '');
      case_.title = `${codeDefi(j.numero)} : ${j.meilleur ? `meilleur rang ${texteRang(j.meilleur.rang)}` : 'pas joué'}`;
      const jour = document.createElement('span');
      jour.textContent = j.aujourdhui ? 'auj.' : j.jour;
      const rang = document.createElement('strong');
      rang.textContent = j.meilleur ? texteRang(j.meilleur.rang) : '–';
      case_.append(jour, rang);
      return case_;
    }));
  }
  document.getElementById('bouton-reprendre').addEventListener('click', lancerOuReprendre);
  // Un clic n'importe où sur le fond de l'écran de pause reprend la partie.
  document.getElementById('ecran-pause').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) lancerOuReprendre();
  });
  // Onglet caché : on libère la souris, ce qui met en pause.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && etat === 'jeu') document.exitPointerLock();
  });

  // « Rejouer » : une nouvelle partie sans recharger la page (retour à la carte).
  const boutonRejouer = /** @type {HTMLButtonElement} */ (document.getElementById('bouton-rejouer'));
  boutonRejouer.addEventListener('click', () => {
    boutonRejouer.disabled = true;
    boutonRejouer.textContent = 'Préparation de l\'île…';
    // On laisse le navigateur afficher le texte avant le calcul (une fraction de seconde).
    requestAnimationFrame(() => setTimeout(() => {
      boutonRejouer.disabled = false;
      boutonRejouer.textContent = 'Rejouer';
      if (defiEnCours) {
        jouerDefi(defiEnCours, aBattre); // même défi, même départ, même résultat à battre
        return;
      }
      nouvellePartie();
      montrerCarte(); // le dernier point d'atterrissage est déjà marqué : « Sauter ici »
    }, 0));
  });
  // « Accueil » : retour à l'écran d'accueil (changer de difficulté…), avec une île neuve.
  document.getElementById('bouton-accueil').addEventListener('click', () => {
    nouvellePartie();
    etat = 'accueil';
    afficherRecordsAccueil();
    ecrans.afficher('accueil');
  });

  // --- Adapter l'image à la taille de la fenêtre ---------------------------
  function adapterTaille() {
    const largeur = window.innerWidth;
    const hauteur = window.innerHeight;
    // Finesse de l'image : celle de l'écran, plafonnée selon la qualité et
    // à ~2,1 millions de pixels calculés, puis réduite si l'ordinateur
    // peine (finesse adaptative). Voir qualite.js → finesseImage.
    rendu.setPixelRatio(finesseImage(largeur, hauteur, window.devicePixelRatio, preferences.qualite, finesseAuto.facteur));
    rendu.setSize(largeur, hauteur, false);
    camera3d.aspect = largeur / hauteur;
    // On fixe l'angle de vue horizontal (comme les jeux d'action) et on en
    // déduit l'angle vertical, borné pour les écrans très étroits.
    const horizontal = enRadians(REGLAGES.camera.champVision);
    const vertical = 2 * Math.atan(Math.tan(horizontal / 2) / camera3d.aspect);
    champBase = Math.min(REGLAGES.camera.champVisionVerticalMax, THREE.MathUtils.radToDeg(vertical));
    camera3d.fov = champBase / camera.zoom;
    camera3d.updateProjectionMatrix();
  }
  window.addEventListener('resize', adapterTaille);

  // --- Mini-carte (zones bientôt inondées) ----------------------------------
  const miniCarte = new MiniCarte(/** @type {HTMLCanvasElement} */ (document.getElementById('mini-carte')), terrainFixe);

  // --- Ambiance de la marée finale ------------------------------------------
  const brumeClaire = new THREE.Color('#d6f1ff');
  const brumeSombre = new THREE.Color('#9fb2c2');
  const soleil = eclairage.lumieres[1];
  const intensiteSoleil = soleil.intensity;

  /**
   * Pendant la marée finale, l'ambiance se tend : la brume s'assombrit, le
   * soleil faiblit un peu, un grondement grave monte. Tout revient à la
   * normale à la partie suivante.
   */
  function ambianceMaree() {
    const e = partie.sautee ? partie.maree.etat() : null;
    let t = 0;
    if (e && e.finale === 'repit') t = 0.15;
    else if (e && e.finale === 'montee') t = Math.min(1, 0.15 + (e.niveau - REGLAGES.maree.niveaux.at(-1)) / 10);
    scene.fog.color.copy(brumeClaire).lerp(brumeSombre, t);
    soleil.intensity = intensiteSoleil * (1 - 0.3 * t);
    sons.tension(etat === 'jeu' ? t : 0);
    // La musique suit le moment de la partie (calme, montée, finale).
    sons.reglerMusique(intensiteMusique(etat, e, REGLAGES.maree.alerte));
  }

  // --- Boucle principale ----------------------------------------------------
  let tempsPrecedent = performance.now();
  let orbite = 0; // angle de la caméra qui tourne autour de l'île (accueil, carte)

  /**
   * Appelée par le navigateur avant chaque rafraîchissement de l'écran.
   * @param {number} maintenant - horloge en millisecondes
   */
  function image(maintenant) {
    requestAnimationFrame(image);
    const ecart = maintenant - tempsPrecedent; // durée réelle de l'image (ms)
    const dt = Math.min(0.1, Math.max(0, ecart / 1000));
    tempsPrecedent = maintenant;

    let alpha = 1;
    if (etat === 'jeu') {
      // Souris d'abord, juste avant de dessiner : aucun retard perceptible.
      const { dx, dy } = entrees.prendreSouris();
      if (entrees.actif) camera.tourner(dx, dy);
      alpha = partie.avancer(dt);
    }
    partie.animer(alpha, dt, maintenant / 1000);
    ambianceMaree();
    if (etat === 'jeu' && partie.sautee) {
      const e = partie.maree.etat();
      miniCarte.mettreAJour(dt, partie.joueur.position, camera.lacet, e.niveau, Math.max(e.niveau, Bot.niveauMenace(e)));
    }
    if (etat === 'accueil' || etat === 'carte') {
      // Accueil et carte : la caméra tourne lentement autour de l'île.
      orbite += dt * 0.07;
      camera3d.position.set(Math.sin(orbite) * 135, 70, Math.cos(orbite) * 135);
      camera3d.lookAt(0, 6, 0);
      eclairage.suivre({ x: 0, y: 0, z: 0 }); // les ombres au centre de l'île
    }
    nuages.animer(dt);
    effets.animer(dt);
    // Zoom de visée : on ne recalcule la projection que si l'angle change.
    const champ = champBase / camera.zoom;
    if (Math.abs(camera3d.fov - champ) > 0.01) {
      camera3d.fov = champ;
      camera3d.updateProjectionMatrix();
    }
    ciel.position.copy(camera3d.position); // le ciel suit la caméra : horizon infini

    rendu.render(scene, camera3d);
    compteur.compter(maintenant);
    // Finesse adaptative, seulement en partie (les menus ne comptent pas).
    if (etat === 'jeu' && finesseAuto.observer(ecart)) adapterTaille();
  }

  // Tout est prêt : première partie (l'île apparaît derrière l'accueil).
  nouvellePartie();
  adapterTaille();
  afficherRecordsAccueil();
  boutonJouer.disabled = false;
  boutonJouer.textContent = 'Jouer';
  ecrans.afficher('accueil');
  requestAnimationFrame(image);

  // Accès pour les vérifications automatiques (console du navigateur).
  window.hauteMaree = {
    camera, compteur, rendu, scene, sons, entrees, finesseAuto, preferences, hud,
    get partie() { return partie; },
    get joueur() { return partie.joueur; },
    get monde() { return partie.monde; },
    get ile() { return partie.ile; },
    get troupe() { return partie.troupe; },
    get maree() { return partie.maree; },
    get sante() { return partie.sante; },
    get arsenal() { return partie.arsenal; },
    get recolte() { return partie.recolte; },
    get construction() { return partie.construction; },
    get dessinConstructions() { return partie.dessinConstructions; },
    get dessinTroupe() { return partie.dessinTroupe; },
    get joueurPerso() { return partie.joueurPerso; },
    get records() { return records; },
    etat: () => etat,
    nouvellePartie, carte, montrerCarte, jouerDefi,
    /** Pour les vérifications automatiques : passe en partie sans capturer la souris. */
    simulerPartie() {
      if (!partie.sautee) partie.sauter(carte.point || plageAuHasard(terrainFixe));
      etat = 'jeu';
      entrees.actif = true;
      boucle.reinitialiser();
      ecrans.afficher(null);
    },
  };
}
