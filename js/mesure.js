/**
 * mesure.js — Le banc d'essai de fluidité (page mesure.html).
 *
 * Il construit exactement la même île que le jeu (mêmes modules), y ajoute
 * une cinquantaine de constructions, puis place la caméra dans six scènes
 * choisies parmi les plus chargées. Dans chaque scène, il dessine 150
 * images en simulant des tirs, et chronomètre chacune.
 *
 * Comment on chronomètre : le navigateur envoie les ordres de dessin à la
 * carte graphique sans attendre qu'elle ait fini. Pour mesurer le VRAI
 * travail, on lui demande après chaque image de relire un pixel
 * (gl.readPixels) : il est alors obligé d'attendre la fin du dessin. Le
 * temps mesuré = calculs du jeu + dessin complet par la carte graphique.
 *
 * On affiche pour chaque scène la moyenne et le « 95e centile » (la durée
 * que 95 % des images ne dépassent pas : elle révèle les saccades), ainsi
 * que la quantité de travail demandée à la carte graphique (milliers de
 * triangles, ombres comprises) : ce dernier chiffre ne dépend pas de
 * l'ordinateur, il permet de comparer deux versions du jeu n'importe où.
 */

import * as THREE from 'three';
import { COUCHES } from './monde/geometrie.js';
import { REGLAGES } from './reglages.js';
import { enRadians } from './outils.js';
import { construireIle } from './monde/construire-ile.js';
import { creerEffets } from './monde/effets.js';
import { creerDessinConstructions } from './monde/constructions.js';
import { creerMer, creerEcume, deplacerEcume, animerMer } from './monde/mer.js';
import { creerEclairage } from './monde/lumiere.js';
import { creerCiel, creerNuages } from './monde/ciel.js';
import { Joueur } from './joueur.js';
import { creerModeleJoueur } from './joueur-modele.js';
import { CameraEpaule } from './camera.js';
import { Construction } from './construction.js';
import { Inventaire } from './recolte.js';
import { QUALITES, finesseImage } from './qualite.js';
import { CarteNavigation } from './bots/navigation.js';
import { creerTroupe } from './bots/troupe.js';
import { creerDessinTroupe } from './monde/modele-bot.js';
import { creerAleatoire } from './outils.js';
import { creerArme, TYPES_ARMES } from './armes.js';

/** Images dessinées avant de chronométrer (chauffe), puis chronométrées. */
const CHAUFFE = 30;
const MESUREES = 150;

/**
 * Les scènes du parcours. x, z : position du personnage ; lacet : direction
 * du regard (radians ; 0 = vers −z (nord), −π/2 = vers +x (est)), calculée
 * automatiquement si null ; tangage : regard vers le haut (+) ou le
 * bas (−) ; niveau : hauteur de l'eau.
 */
const SCENES = [
  { nom: 'Plage de départ', lieu: 'depart', lacet: null, tangage: -0.1, niveau: 0 },
  { nom: 'Village des Pêcheurs', x: 33, z: 5, lacet: -Math.PI / 2, tangage: -0.1, niveau: 0 },
  { nom: 'Forêt du nord', x: -14, z: -24, lacet: 0, tangage: -0.05, niveau: 0 },
  { nom: '50 constructions', lieu: 'chantier', lacet: null, tangage: -0.05, niveau: 0 },
  { nom: 'Sommet, vue d\'ensemble', x: 6, z: -10, lacet: 2.6, tangage: -0.35, niveau: 0 },
  { nom: 'Marée haute (9 m)', x: 6, z: -10, lacet: -0.8, tangage: -0.3, niveau: 9 },
  { nom: '10 bots en plein combat', x: 6, z: -10, lacet: -0.8, tangage: -0.2, niveau: 9, bots: true },
];

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('scene'));
const bouton = /** @type {HTMLButtonElement} */ (document.getElementById('lancer'));
const choixQualite = /** @type {HTMLSelectElement} */ (document.getElementById('qualite'));
const resultats = document.getElementById('resultats');

let rendu;
try {
  rendu = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch {
  resultats.textContent = "La 3D n'est pas disponible dans ce navigateur : impossible de mesurer.";
  throw new Error('WebGL indisponible');
}

// --- La scène, construite comme dans le jeu ----------------------------------
const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#d6f1ff', 140, 650);
const eclairage = creerEclairage(scene, rendu);
const ile = construireIle();
const { terrain, depart, monde } = ile;
const ecume = creerEcume(terrain);
const ciel = creerCiel();
const nuages = creerNuages();
const effets = creerEffets();
const dessinConstructions = creerDessinConstructions();
const mer = creerMer();
scene.add(ile.objet, mer, ecume, ciel, nuages.objet, effets.objet, dessinConstructions.objet);

const joueur = new Joueur(monde, depart);
const modele = creerModeleJoueur();
scene.add(modele.objet);

// Les dix bots, qui vivent pendant toute la mesure (leur calcul compte aussi).
const carte = new CarteNavigation(monde);
monde.surModification = (objet) => carte.actualiser(objet);
const troupe = creerTroupe({ monde, carte, departJoueur: depart, aleatoire: creerAleatoire(3) });
const dessinTroupe = creerDessinTroupe(troupe.bots);
scene.add(dessinTroupe.objet);
// Tous armés : dans la scène de combat, ils se tirent dessus.
troupe.bots.forEach((b, n) => b.arsenal.ramasserArme(creerArme(TYPES_ARMES[n % 3]), 2));
const camera3d = new THREE.PerspectiveCamera(60, 1, 0.1, 1500);
// La caméra voit les formes détaillées (couche VUE), pas les formes
// simplifiées réservées aux ombres (voir geometrie.js, COUCHES).
camera3d.layers.enable(COUCHES.vue);
const camera = new CameraEpaule(camera3d, monde);

const chantier = construireChantier();

/**
 * Pose une cinquantaine de pièces (murs, plateformes, rampes) sur trois
 * étages, à quelques mètres du point de départ, comme après un combat.
 * @returns {{x:number, z:number}} centre du chantier
 */
function construireChantier() {
  const inventaire = new Inventaire(100000);
  inventaire.stock.bois = inventaire.stock.pierre = inventaire.stock.metal = 30000;
  const construction = new Construction(monde, inventaire);
  const C = REGLAGES.construction.tailleCase;
  const H = REGLAGES.construction.hauteurEtage;
  // Centre : 14 m vers l'intérieur de l'île depuis le départ.
  const versCentre = Math.atan2(-depart.x, -depart.z);
  const cx = depart.x + Math.sin(versCentre) * 14;
  const cz = depart.z + Math.cos(versCentre) * 14;
  const sol = terrain.hauteur(cx, cz);
  let poses = 0;
  for (let etage = 0; etage < 3 && poses < 52; etage++) {
    for (let a = -1; a <= 1; a++) {
      for (let b = -1; b <= 1; b++) {
        const pieds = { x: cx + a * C, y: sol + etage * H, z: cz + b * C };
        for (let d = 0; d < 4; d++) {
          const lacet = d * Math.PI / 2;
          const type = d === 0 ? 'plateforme' : d === 1 && etage < 2 ? 'rampe' : 'mur';
          const cible = construction.cible(pieds, lacet, type);
          if (cible && cible.valide && poses < 52) {
            dessinConstructions.ajouter(construction.poser(cible));
            poses += 1;
          }
        }
      }
    }
  }
  // On recule pour voir tout le chantier, et on le regarde.
  return { x: cx - Math.sin(versCentre) * 12, z: cz - Math.cos(versCentre) * 12, lacet: versCentre + Math.PI, poses };
}

/**
 * Applique la qualité choisie (si le jeu sait déjà la régler) et la
 * finesse d'image du jeu en plein écran.
 * @param {'haute'|'legere'} qualite
 */
function appliquerQualite(qualite) {
  if (eclairage.reglerQualite) eclairage.reglerQualite(qualite);
  if (ile.reglerQualite) ile.reglerQualite(qualite);
  const l = window.innerWidth, h = window.innerHeight;
  rendu.setPixelRatio(finesseImage(l, h, window.devicePixelRatio, qualite, 1));
  rendu.setSize(l, h, false);
  camera3d.aspect = l / h;
  const horizontal = enRadians(REGLAGES.camera.champVision);
  const vertical = 2 * Math.atan(Math.tan(horizontal / 2) / camera3d.aspect);
  camera3d.fov = Math.min(REGLAGES.camera.champVisionVerticalMax, THREE.MathUtils.radToDeg(vertical));
  camera3d.updateProjectionMatrix();
}

/**
 * Place le personnage et la caméra pour une scène.
 * @param {object} s - une entrée de SCENES
 */
function placer(s) {
  const lieu = s.lieu === 'depart' ? depart : s.lieu === 'chantier' ? chantier : s;
  joueur.replacer(lieu.x, lieu.z);
  // Par défaut : au départ, regard vers le centre de l'île (comme le jeu).
  camera.lacet = s.lacet ?? lieu.lacet ?? Math.atan2(depart.x, depart.z);
  camera.tangage = s.tangage;
  monde.niveauMer = s.niveau;
  deplacerEcume(ecume, s.niveau);
  if (s.bots) {
    // Tous les bots en cercle devant le personnage, bien visibles.
    troupe.bots.forEach((b, n) => {
      // « Devant » le regard (lacet) = direction (-sin, -cos) ; éventail de ±45°.
      const a = camera.lacet + (n - 4.5) * 0.18;
      const r = 5 + (n % 3) * 3;
      b.corps.replacer(lieu.x - Math.sin(a) * r, lieu.z - Math.cos(a) * r);
    });
  }
}

const pixel = new Uint8Array(4);
const gl = rendu.getContext();
const devant = new THREE.Vector3();

/**
 * Dessine une image complète (animations + rendu) et attend que la carte
 * graphique ait fini. Toutes les 6 images, un tir de Bourrasque (8 jets).
 * @param {number} n - numéro de l'image
 * @param {number} t - temps simulé (s)
 * @returns {number} durée (ms)
 */
function dessinerUneImage(n, t) {
  const debut = performance.now();
  const dt = 1 / 60;
  const pieds = joueur.position;
  camera.mettreAJour(pieds, dt);
  modele.mettreAJour(joueur, pieds, camera.lacet, dt, camera.distance);
  if (n % 6 === 0) {
    camera3d.getWorldDirection(devant);
    for (let j = 0; j < 8; j++) {
      const loin = {
        x: pieds.x + devant.x * 20 + Math.sin(j * 7.1) * 2,
        y: pieds.y + 1.5 + devant.y * 20 + Math.cos(j * 3.3),
        z: pieds.z + devant.z * 20 + Math.cos(j * 5.7) * 2,
      };
      effets.trainee({ x: pieds.x, y: pieds.y + 1.4, z: pieds.z }, loin, REGLAGES.armes.bourrasque?.couleurJet || '#7fd8ff');
      effets.eclats(loin, { x: -devant.x, z: -devant.z }, 'eau');
    }
    effets.eclairTir({ x: pieds.x, y: pieds.y + 1.4, z: pieds.z });
  }
  animerMer(mer, ecume, t, monde.niveauMer, false, dt);
  nuages.animer(dt);
  ile.animer(dt, pieds, t);
  // Les bots pensent et bougent (deux pas de calcul par image, comme dans le jeu).
  // Marée fictive au 3e palier : les bots combattent (pas de calme du début).
  const ctx = troupe.contexte({ phase: 'attente', palier: 3, nombrePaliers: 5, restant: 80, niveau: monde.niveauMer }, ile.butin, { difficulte: 'difficile' });
  troupe.penser(dt, ctx);
  troupe.pas(dt / 2, ctx);
  troupe.pas(dt / 2, ctx);
  for (const ev of ctx.evenements) {
    if (ev.type === 'pose') dessinConstructions.ajouter(ev.piece);
    if (ev.type === 'tir') {
      dessinTroupe.tirer(ev.bot);
      for (const jet of ev.jets) effets.trainee(ev.depart, jet.point, REGLAGES.armes[ev.arme.type].couleurJet);
    }
  }
  // Pour garder dix combattants pendant toute la mesure, personne n'est éliminé.
  for (const b of troupe.bots) { b.sante.restaurer(); b.elimine = false; b.retire = false; }
  dessinTroupe.animer(1, dt, camera3d.position);
  eclairage.suivre(pieds);
  effets.animer(dt);
  dessinConstructions.animer(dt, pieds);
  ciel.position.copy(camera3d.position);
  rendu.render(scene, camera3d);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // attend la fin du dessin
  return performance.now() - debut;
}

/** Attend le prochain rafraîchissement de l'écran. */
const prochaineImage = () => new Promise((r) => requestAnimationFrame(r));

/**
 * Mesure une scène : chauffe, puis MESUREES images chronométrées.
 * @returns {Promise<{moyenne:number, p95:number, triangles:number, appels:number}>}
 */
async function mesurerScene(s, tempsDepart) {
  placer(s);
  const durees = [];
  for (let n = 0; n < CHAUFFE + MESUREES; n++) {
    await prochaineImage();
    const d = dessinerUneImage(n, tempsDepart + n / 60);
    if (n >= CHAUFFE) durees.push(d);
  }
  durees.sort((a, b) => a - b);
  const moyenne = durees.reduce((a, b) => a + b, 0) / durees.length;
  const { triangles, calls: appels } = rendu.info.render;
  return { moyenne, p95: durees[Math.floor(durees.length * 0.95)], triangles, appels };
}

/**
 * Compte, sans chronométrer, le travail demandé dans chaque scène
 * (triangles et appels de dessin, ombres comprises). Rapide.
 * @param {'haute'|'legere'} qualite
 */
function compter(qualite = 'haute') {
  appliquerQualite(qualite);
  return SCENES.map((s, i) => {
    placer(s);
    for (let n = 1; n <= 3; n++) dessinerUneImage(n, i * 10 + n / 60);
    return { scene: s.nom, triangles: rendu.info.render.triangles, appels: rendu.info.render.calls };
  });
}

/** Classe CSS du verdict : vert sous 14 ms, orange sous 16,7 ms, rouge au-delà. */
const verdict = (ms) => (ms < 14 ? 'bon' : ms < 1000 / 60 ? 'moyen' : 'faible');
const ms = (v) => `${v.toFixed(1).replace('.', ',')} ms`;

/** Lance tout le parcours et affiche le tableau des résultats. */
async function lancer() {
  bouton.disabled = true;
  choixQualite.disabled = true;
  const qualite = /** @type {'haute'|'legere'} */ (choixQualite.value);
  appliquerQualite(qualite);
  const lignes = [];
  let pire = 0;
  for (let i = 0; i < SCENES.length; i++) {
    const s = SCENES[i];
    bouton.textContent = `Mesure en cours… ${i + 1} / ${SCENES.length}`;
    resultats.textContent = `Scène : ${s.nom}`;
    const r = await mesurerScene(s, i * 10);
    pire = Math.max(pire, r.p95);
    lignes.push(`<tr><td>${s.nom}</td><td class="nombre ${verdict(r.moyenne)}">${ms(r.moyenne)}</td><td class="nombre ${verdict(r.p95)}">${ms(r.p95)}</td><td class="nombre">${Math.round(r.triangles / 1000)} k</td></tr>`);
  }
  const l = rendu.domElement.width, h = rendu.domElement.height;
  const conclusion = pire < 1000 / 60
    ? '<p class="bon">Fluide : le jeu tient 60 images par seconde partout.</p>'
    : '<p class="faible">Trop lent par endroits : essaie la qualité « Légère » et refais la mesure.</p>';
  resultats.innerHTML = `
    <table>
      <thead><tr><th>Scène</th><th class="nombre">Moyenne</th><th class="nombre">Images lentes</th><th class="nombre">Triangles</th></tr></thead>
      <tbody>${lignes.join('')}</tbody>
    </table>
    ${conclusion}
    <p>Qualité ${QUALITES[qualite].nom} · image de ${l} × ${h} pixels · ${chantier.poses} constructions.
    « Images lentes » : 95 % des images sont plus rapides que ce chiffre.
    « Triangles » : milliers de triangles dessinés par image, ombres comprises.
    Vert : moins de 14 ms ; orange : moins de 16,7 ms ; rouge : au-delà (moins de 60 images par seconde).</p>`;
  bouton.textContent = 'Refaire la mesure';
  bouton.disabled = false;
  choixQualite.disabled = false;
  monde.niveauMer = 0;
  deplacerEcume(ecume, 0);
}

bouton.addEventListener('click', lancer);
window.addEventListener('resize', () => appliquerQualite(/** @type {any} */ (choixQualite.value)));
appliquerQualite('haute');
placer(SCENES[0]);
// Une première image pour montrer l'île, puis on autorise la mesure.
dessinerUneImage(1, 0);
bouton.textContent = 'Lancer la mesure';
bouton.disabled = false;
/** Pour les vérifications (comparaison d'images) : affiche la scène n° i, sans tir. */
function montrer(i) {
  placer(SCENES[i]);
  for (let n = 1; n <= 5; n++) dessinerUneImage(n, i * 10 + n / 60);
}
window.mesureHauteMaree = { lancer, compter, montrer, scene, rendu, camera3d, chantier, SCENES };
