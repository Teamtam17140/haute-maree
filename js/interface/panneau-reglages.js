/**
 * panneau-reglages.js — Relie les réglages de l'écran de pause (curseurs,
 * interrupteurs, qualité) et la difficulté de l'accueil au jeu : chaque changement s'applique tout de suite et
 * est mémorisé pour les prochaines parties.
 */

import { enregistrerPreferences } from './preferences.js';

/** Écrit une sensibilité comme « 1,2× » (virgule française). */
export function texteSensibilite(valeur) {
  return `${valeur.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}×`;
}

/** Écrit un volume comme « 70 % ». */
export function texteVolume(valeur) {
  return `${Math.round(valeur * 100)} %`;
}

/**
 * Branche les commandes de l'écran de pause.
 *
 * @param {object} preferences - choix du joueur (modifié sur place)
 * @param {object} cibles
 * @param {import('../camera.js').CameraEpaule} cibles.camera
 * @param {import('./fps.js').CompteurImages} cibles.compteur
 * @param {import('../sons.js').Sons} cibles.sons
 * @param {(qualite:'haute'|'legere') => void} [cibles.reglerQualite] - applique la qualité au jeu
 * @param {Document} [doc]
 */
export function brancherReglages(preferences, { camera, compteur, sons, reglerQualite = () => {} }, doc = document) {
  const champ = (id) => /** @type {HTMLInputElement} */ (doc.getElementById(id));
  const sensibilite = champ('option-sensibilite');
  const volume = champ('option-volume');
  const musique = champ('option-musique');
  const inverser = champ('option-inverser');
  const fps = champ('option-fps');
  const texteSens = doc.getElementById('valeur-sensibilite');
  const texteVol = doc.getElementById('valeur-volume');
  const texteMus = doc.getElementById('valeur-musique');
  const qualites = /** @type {HTMLInputElement[]} */ ([...doc.querySelectorAll('input[name="qualite"]')]);
  const difficultes = /** @type {HTMLInputElement[]} */ ([...doc.querySelectorAll('input[name="difficulte"]')]);

  /** Applique toutes les préférences au jeu et à l'affichage. */
  function appliquer() {
    camera.facteurSensibilite = preferences.sensibilite;
    camera.inverserY = preferences.inverserY;
    compteur.afficher(preferences.fpsVisible);
    sons.reglerVolume(preferences.volume);
    sons.reglerVolumeMusique(preferences.musique);
    reglerQualite(preferences.qualite);
    texteSens.textContent = texteSensibilite(preferences.sensibilite);
    texteVol.textContent = texteVolume(preferences.volume);
    texteMus.textContent = texteVolume(preferences.musique);
  }

  // Position de départ des commandes = préférences enregistrées.
  sensibilite.value = String(preferences.sensibilite);
  volume.value = String(preferences.volume);
  musique.value = String(preferences.musique);
  inverser.checked = preferences.inverserY;
  fps.checked = preferences.fpsVisible;
  for (const q of qualites) q.checked = q.value === preferences.qualite;
  for (const d of difficultes) d.checked = d.value === preferences.difficulte;
  appliquer();

  /** À chaque geste : on lit les commandes, on applique, on mémorise. */
  function surChangement() {
    preferences.sensibilite = Number(sensibilite.value);
    preferences.volume = Number(volume.value);
    preferences.musique = Number(musique.value);
    preferences.inverserY = inverser.checked;
    preferences.fpsVisible = fps.checked;
    const choisie = qualites.find((q) => q.checked);
    if (choisie) preferences.qualite = /** @type {'haute'|'legere'} */ (choisie.value);
    const niveau = difficultes.find((d) => d.checked);
    if (niveau) preferences.difficulte = /** @type {'facile'|'normal'|'difficile'} */ (niveau.value);
    appliquer();
    enregistrerPreferences(preferences);
  }
  // « input » : pendant qu'on fait glisser ; « change » : interrupteurs.
  for (const commande of [sensibilite, volume, musique]) commande.addEventListener('input', surChangement);
  for (const commande of [inverser, fps, ...qualites, ...difficultes]) commande.addEventListener('change', surChangement);
}
