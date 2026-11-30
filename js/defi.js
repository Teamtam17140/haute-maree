/**
 * defi.js — Le « défi du jour » : jouer « ensemble » sans serveur.
 *
 * Un défi est un simple numéro, écrit « MAREE-334 ». Ce numéro sert de
 * graine (point de départ) au hasard de la partie : pour un même défi,
 * tout le monde a exactement le même départ — même île (elle l'est
 * toujours), mêmes bots aux mêmes places et avec les mêmes caractères,
 * même point d'atterrissage, même difficulté (selon le jour de la
 * semaine : Difficile le dimanche, Normal sinon — voir reglages.js).
 * Ensuite, les bots réagissent à ce que fait chacun : les parties
 * divergent, et l'on compare les résultats.
 *
 * Chaque jour a son défi (numéroté depuis le 1er janvier 2026) ; on peut
 * aussi taper le code d'un défi reçu d'un ami, ou coller tout son message :
 * son résultat devient alors le résultat « à battre ».
 *
 * Fonctions pures, vérifiées par tests/defi.test.js.
 */

import { creerAleatoire } from './outils.js';
import { validerAtterrissage } from './interface/carte-atterrissage.js';
import { formaterDuree } from './maree.js';
import { texteRang } from './interface/records.js';
import { REGLAGES } from './reglages.js';

const PREFIXE = 'MAREE';
/** Premier jour des défis (défi n° 1). */
const ORIGINE = { annee: 2026, mois: 0, jour: 1 };
/** Jours de la semaine, en abrégé (0 = dimanche, comme dans les dates JavaScript). */
const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const NOMS_DIFFICULTE = { facile: 'Facile', normal: 'Normal', difficile: 'Difficile' };

/**
 * Numéro du défi du jour (même numéro pour tout le monde le même jour,
 * selon la date du calendrier de l'ordinateur).
 * @param {Date} [date]
 */
export function numeroDuJour(date = new Date()) {
  const jour = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const debut = Date.UTC(ORIGINE.annee, ORIGINE.mois, ORIGINE.jour);
  return Math.max(1, Math.round((jour - debut) / 86_400_000) + 1);
}

/**
 * Jour du calendrier d'un défi (à midi, pour éviter les surprises des
 * changements d'heure).
 * @param {number} numero
 */
export function dateDuDefi(numero) {
  return new Date(ORIGINE.annee, ORIGINE.mois, ORIGINE.jour + numero - 1, 12);
}

/**
 * Difficulté des bots pour un défi : elle dépend du jour de la semaine
 * (réglages : defi.difficulteParJour ; par défaut, Difficile le dimanche).
 * @param {number} numero
 * @returns {'facile'|'normal'|'difficile'}
 */
export function difficulteDuDefi(numero) {
  return REGLAGES.defi.difficulteParJour[dateDuDefi(numero).getDay()] || 'normal';
}

/** Nom affiché d'une difficulté : « Difficile ». */
export function nomDifficulte(difficulte) {
  return NOMS_DIFFICULTE[difficulte] || difficulte;
}

/** Code affiché d'un défi : « MAREE-334 ». */
export function codeDefi(numero) {
  return `${PREFIXE}-${numero}`;
}

/**
 * Lit un code tapé par le joueur : « MAREE-334 », « maree 334 », « 334 »…
 * @param {string} texte
 * @returns {number|null} le numéro, ou null si le code n'est pas valable
 */
export function lireCode(texte) {
  const m = String(texte).trim().toUpperCase().match(/^(?:MAREE)?[\s-]*(\d{1,5})$/);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 ? n : null;
}

/**
 * Lit ce que le joueur a tapé ou collé : un simple code (« MAREE-334 »,
 * « 334 »…), ou tout le message reçu d'un ami (voir texteResultat). Dans
 * ce cas, on en tire aussi le résultat de l'ami, à battre.
 * @param {string} texte
 * @returns {{numero:number, ami:{rang:number,total:number,eliminations:number,temps:number}|null}|null}
 *          null si aucun code de défi n'est reconnu
 */
export function lireMessage(texte) {
  const seul = lireCode(texte);
  if (seul) return { numero: seul, ami: null };
  const t = String(texte);
  const code = t.match(/MAREE[\s-]*(\d{1,5})(?!\d)/i);
  if (!code || Number(code[1]) < 1) return null;
  // Le résultat de l'ami : « 3e sur 11 » (ou « 1er sur 11 »), « 4 éliminations », « 6:12 de survie ».
  const rang = t.match(/(\d+)\s*(?:er|e)\s+sur\s+(\d+)/i);
  const elim = t.match(/(\d+)\s+[ée]liminations?/i);
  const survie = t.match(/(\d+):(\d\d)\s+de\s+survie/i);
  const ami = rang ? {
    rang: Number(rang[1]),
    total: Number(rang[2]),
    eliminations: elim ? Number(elim[1]) : 0,
    temps: survie ? Number(survie[1]) * 60 + Number(survie[2]) : 0,
  } : null;
  return { numero: Number(code[1]), ami };
}

/**
 * Les défis des 7 derniers jours (aujourd'hui compris, du plus ancien au
 * plus récent), avec le meilleur résultat du joueur s'il l'a joué.
 * @param {object} defis - meilleurs résultats par défi (records.js → lireDefis)
 * @param {number} [aujourdhui] - numéro du défi du jour
 * @returns {{numero:number, jour:string, meilleur:object|null, aujourdhui:boolean}[]}
 */
export function semaineDeDefis(defis, aujourdhui = numeroDuJour()) {
  const semaine = [];
  for (let n = Math.max(1, aujourdhui - 6); n <= aujourdhui; n++) {
    semaine.push({ numero: n, jour: JOURS[dateDuDefi(n).getDay()], meilleur: defis[n] || null, aujourdhui: n === aujourdhui });
  }
  return semaine;
}

/** Graine du hasard d'un défi (différente pour chaque numéro). */
export function graineDuDefi(numero) {
  return (numero * 7919 + 104729) >>> 0;
}

/**
 * Point d'atterrissage d'un défi : un endroit au sec de l'île, toujours le
 * même pour ce défi.
 * @param {import('./monde/ile.js').Terrain} terrain
 * @param {number} numero
 */
export function pointDuDefi(terrain, numero) {
  const hasard = creerAleatoire(graineDuDefi(numero) + 1);
  for (let essai = 0; essai < 200; essai++) {
    const x = (hasard() * 2 - 1) * 70, z = (hasard() * 2 - 1) * 70;
    const h = terrain.hauteur(x, z);
    if (h < 1.5 || h > 15) continue; // ni sur la plage mouillée, ni tout en haut
    const point = validerAtterrissage(terrain, x, z);
    if (point) return point;
  }
  return { x: 0, z: 57 }; // (n'arrive pas en pratique)
}

/**
 * Compare deux résultats : le meilleur rang d'abord, puis le plus
 * d'éliminations, puis la plus longue survie.
 * @returns {boolean} vrai si a est meilleur que b
 */
export function meilleurQue(a, b) {
  if (!b) return true;
  if (a.rang !== b.rang) return a.rang < b.rang;
  if (a.eliminations !== b.eliminations) return a.eliminations > b.eliminations;
  return a.temps > b.temps;
}

/**
 * Le résultat en une phrase, prête à envoyer à un ami.
 * @param {number} numero
 * @param {{rang:number, total:number, eliminations:number, temps:number}} r
 * @param {string} adresse - adresse du jeu en ligne
 */
export function texteResultat(numero, r, adresse) {
  const elim = `${r.eliminations} élimination${r.eliminations > 1 ? 's' : ''}`;
  const difficulte = difficulteDuDefi(numero);
  const precision = difficulte === 'normal' ? '' : ` (${nomDifficulte(difficulte).toLowerCase()})`;
  // L'ami pourra coller tout ce message dans le jeu : code et résultat seront relus (lireMessage).
  return `Haute Marée, défi ${codeDefi(numero)}${precision} : ${texteRang(r.rang)} sur ${r.total}, ${elim}, ${formaterDuree(r.temps)} de survie. À toi de faire mieux : ${adresse}`;
}
