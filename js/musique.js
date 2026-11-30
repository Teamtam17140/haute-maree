/**
 * musique.js — La musique d'ambiance, composée par le code (création
 * originale : aucun morceau existant n'est repris).
 *
 * Elle tient sur quatre accords simples (do majeur, la mineur, fa majeur,
 * sol majeur), joués en boucle, et change d'« intensité » avec la partie :
 *   0 — calme   : nappe douce et arpège lent (accueil, début de partie) ;
 *   1 — montée  : plus rapide, basse et charleston (la marée monte) ;
 *   2 — finale  : encore plus rapide, grosse caisse (marée finale).
 * Le changement d'intensité se fait au début de la mesure suivante, pour
 * rester en rythme.
 *
 * Comment elle joue sans à-coups : un « planificateur » regarde toutes les
 * 50 ms ce qui doit sonner dans les 250 ms à venir, et le confie à l'avance
 * à la table de mixage du navigateur (Web Audio), qui le joue à la
 * milliseconde près.
 *
 * La partition est une fonction pure (partition), vérifiée par les tests.
 */

/** Fréquence d'une note (numéro MIDI : 60 = do du milieu du piano). */
export const frequence = (midi) => 440 * Math.pow(2, (midi - 69) / 12);

/** Les quatre accords (notes MIDI) de chaque intensité, une mesure chacun. */
const GRILLES = [
  [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]], // do – la m – fa – sol
  [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]], // la m – fa – do – sol
  [[57, 60, 64], [53, 57, 60], [55, 59, 62], [52, 56, 59]], // la m – fa – sol – mi (tendu)
];

/** Tempo de chaque intensité (noires par minute). */
export const TEMPOS = [84, 104, 126];

/** Petite mélodie (degrés dans l'accord, -1 = silence), sur 8 croches. */
const MOTIFS = [
  [0, -1, 1, -1, 2, -1, 1, -1],   // calme : une note sur deux
  [0, 1, 2, 1, 3, 2, 1, 2],       // montée : croches continues
  [2, 1, 0, 1, 3, 1, 2, 3],       // finale
];

/**
 * Ce qui doit sonner sur une croche donnée.
 * @param {0|1|2} intensite
 * @param {number} mesure - numéro de la mesure (0, 1, 2…)
 * @param {number} croche - 0 à 7 dans la mesure
 * @returns {{instrument:'nappe'|'arpege'|'basse'|'charleston'|'caisse', note:number, duree:number}[]}
 *          note : numéro MIDI ; duree : en croches
 */
export function partition(intensite, mesure, croche) {
  const accord = GRILLES[intensite][mesure % 4];
  const notes = [];
  // Nappe : l'accord tenu toute la mesure.
  if (croche === 0) for (const n of accord) notes.push({ instrument: 'nappe', note: n, duree: 8 });
  // Arpège / mélodie : les notes de l'accord, une octave plus haut.
  const degre = MOTIFS[intensite][croche];
  if (degre >= 0) {
    const n = accord[degre % 3] + 12 + (degre >= 3 ? 12 : 0);
    notes.push({ instrument: 'arpege', note: n, duree: 1 });
  }
  if (intensite >= 1) {
    // Basse : la fondamentale de l'accord, deux octaves plus bas.
    const temps = intensite === 2 ? [0, 2, 3, 4, 6, 7] : [0, 3, 4];
    if (temps.includes(croche)) notes.push({ instrument: 'basse', note: accord[0] - 24, duree: 1 });
    // Charleston sur les contretemps.
    if (croche % 2 === 1) notes.push({ instrument: 'charleston', note: 0, duree: 0.5 });
  }
  if (intensite === 2 && croche % 2 === 0) notes.push({ instrument: 'caisse', note: 0, duree: 1 });
  return notes;
}

/**
 * Quelle intensité de musique selon le moment de la partie.
 * @param {'accueil'|'carte'|'jeu'|'pause'|'fin'} etat
 * @param {object|null} maree - Maree.etat(), ou null avant le saut
 * @param {number} alerte - secondes d'alerte avant une montée
 * @returns {-1|0|1|2} -1 = silence (écran de fin : place aux petits airs)
 */
export function intensiteMusique(etat, maree, alerte) {
  if (etat === 'fin') return -1;
  if (!maree || etat === 'accueil' || etat === 'carte') return 0;
  if (maree.finale === 'montee') return 2;
  if (maree.finale === 'repit' || maree.phase === 'montee') return 1;
  if (maree.phase === 'attente' && maree.restant <= alerte) return 1;
  return 0;
}

/** Volume de chaque instrument (avant le volume de la musique). */
const VOLUMES = { nappe: 0.05, arpege: 0.09, basse: 0.16, charleston: 0.05, caisse: 0.35 };

export class Musique {
  /**
   * @param {AudioContext} ctx
   * @param {AudioNode} sortie - le volume général du jeu
   * @param {AudioBuffer} bruit - souffle (pour le charleston)
   */
  constructor(ctx, sortie, bruit) {
    this.ctx = ctx;
    this.bruit = bruit;
    this.volume = ctx.createGain();
    this.volume.gain.value = 0;
    this.volume.connect(sortie);
    this.intensite = 0;      // intensité jouée
    this.voulue = 0;         // intensité demandée (appliquée à la mesure suivante)
    this.niveau = 0.5;       // volume choisi par le joueur (0 à 1)
    this.mesure = 0;
    this.croche = 0;
    this.prochaine = 0;      // heure (horloge audio) de la prochaine croche
    this.minuterie = null;
  }

  /** Lance le planificateur (la musique commence en douceur). */
  demarrer() {
    if (this.minuterie) return;
    this.prochaine = this.ctx.currentTime + 0.1;
    this.minuterie = setInterval(() => this.planifier(), 50);
    this.appliquerVolume();
  }

  /**
   * Choisit l'intensité (changement à la mesure suivante) ; -1 = silence.
   * @param {-1|0|1|2} intensite
   */
  regler(intensite) {
    if (intensite === this.voulueBrute) return;
    this.voulueBrute = intensite;
    if (intensite >= 0) this.voulue = intensite;
    this.appliquerVolume();
  }

  /** Volume choisi par le joueur (0 = muette). */
  reglerVolume(niveau) {
    this.niveau = niveau;
    this.appliquerVolume();
  }

  /** Monte ou baisse le volume en douceur (silence sur l'écran de fin). */
  appliquerVolume() {
    const cible = this.voulueBrute === -1 ? 0 : this.niveau * this.niveau; // courbe naturelle
    this.volume.gain.setTargetAtTime(cible, this.ctx.currentTime, 0.6);
  }

  /** Confie à l'avance les notes des 250 prochaines millisecondes. */
  planifier() {
    if (this.ctx.state !== 'running') return;
    // Après une longue pause, on repart de maintenant (pas de rattrapage).
    if (this.prochaine < this.ctx.currentTime) this.prochaine = this.ctx.currentTime + 0.05;
    while (this.prochaine < this.ctx.currentTime + 0.25) {
      if (this.croche === 0) this.intensite = this.voulue;
      const croche = 30 / TEMPOS[this.intensite]; // durée d'une croche (s)
      for (const n of partition(this.intensite, this.mesure, this.croche)) this.jouer(n, this.prochaine, croche);
      this.prochaine += croche;
      this.croche = (this.croche + 1) % 8;
      if (this.croche === 0) this.mesure++;
    }
  }

  /** Joue une note à l'heure t. */
  jouer({ instrument, note, duree }, t, croche) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.connect(this.volume);
    const v = VOLUMES[instrument];
    const fin = t + duree * croche;
    if (instrument === 'charleston' || instrument === 'caisse') {
      if (instrument === 'charleston') {
        const s = ctx.createBufferSource();
        s.buffer = this.bruit;
        const f = ctx.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = 7000;
        g.gain.setValueAtTime(v, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        s.connect(f).connect(g);
        s.start(t, Math.random() * 1.5, 0.06);
      } else {
        const o = ctx.createOscillator();
        o.frequency.setValueAtTime(120, t);
        o.frequency.exponentialRampToValueAtTime(45, t + 0.14);
        g.gain.setValueAtTime(v, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
        o.connect(g);
        o.start(t);
        o.stop(t + 0.18);
      }
      return;
    }
    const o = ctx.createOscillator();
    o.type = instrument === 'arpege' ? 'triangle' : 'sine';
    o.frequency.value = frequence(note);
    // Enveloppe : la nappe arrive et repart doucement ; les autres sont pincées.
    const attaque = instrument === 'nappe' ? 0.35 : 0.01;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + attaque);
    g.gain.exponentialRampToValueAtTime(0.0001, instrument === 'nappe' ? fin + 0.3 : t + Math.min(0.45, duree * croche * 1.6));
    o.connect(g);
    o.start(t);
    o.stop(fin + 0.4);
  }
}
