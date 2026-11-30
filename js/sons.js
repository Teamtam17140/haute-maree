/**
 * sons.js — Tous les sons du jeu, fabriqués par le code avec la « Web Audio
 * API » (la table de mixage intégrée au navigateur). Aucun fichier audio :
 * aucun souci de droits, rien à télécharger.
 *
 * Deux ingrédients suffisent :
 *  - le « bruit » (un souffle, comme une radio mal réglée) que l'on filtre :
 *    grave et étouffé, il devient un pas dans le sable ; aigu et bref, un
 *    pas sur la roche ; grave et lent, le ressac de la mer ;
 *  - des « oscillateurs » (notes pures) dont on fait glisser la hauteur :
 *    vers l'aigu pour le saut, vers le grave pour l'atterrissage.
 *
 * Les navigateurs interdisent le son avant un premier clic du joueur :
 * on démarre donc l'audio au clic sur « Jouer ».
 */

import { REGLAGES } from './reglages.js';
import { Musique } from './musique.js';
import { borner } from './outils.js';

/**
 * Courbe du volume : l'oreille perçoit les volumes de façon « tassée » ;
 * élever au carré rend le curseur de volume plus naturel (50 % paraît
 * vraiment deux fois moins fort).
 * @param {number} volume - de 0 à 1
 */
export function gainPourVolume(volume) {
  const v = borner(volume, 0, 1);
  return v * v;
}

/** Réglages de chaque bruit de pas selon le sol. */
const PAS = {
  sable: { filtre: 'lowpass', frequence: 650, q: 0.7, duree: 0.11, volume: 1 },
  herbe: { filtre: 'bandpass', frequence: 1700, q: 0.9, duree: 0.08, volume: 0.9 },
  rocher: { filtre: 'bandpass', frequence: 2600, q: 2.2, duree: 0.05, volume: 1.1 },
  bois: { filtre: 'bandpass', frequence: 420, q: 1.6, duree: 0.07, volume: 1.3 },   // plancher
  metal: { filtre: 'bandpass', frequence: 3400, q: 4, duree: 0.06, volume: 0.9 },   // coque
};

/** Sons des coups de pioche selon le matériau frappé. */
const FRAPPES = {
  // Bois : « toc » sourd et rond.
  bois: { notes: [[190, 120, 0.12]], souffle: ['bandpass', 900, 1.2, 0.07] },
  // Pierre : « tac » sec et aigu.
  pierre: { notes: [[620, 380, 0.06]], souffle: ['bandpass', 2600, 1.5, 0.06] },
  // Métal : « clang » qui résonne (deux notes non harmoniques, comme une cloche).
  metal: { notes: [[620, 600, 0.42], [1390, 1360, 0.32]], souffle: ['highpass', 3000, 0.8, 0.05] },
  // Mur de maison : petit choc mat.
  aucun: { notes: [[150, 110, 0.07]], souffle: ['lowpass', 700, 0.8, 0.05] },
};

export class Sons {
  /**
   * @param {object} [options]
   * @param {typeof AudioContext | undefined} [options.ContexteAudio] - la table
   *        de mixage du navigateur (les tests en fournissent une fausse, ou rien)
   */
  constructor({ ContexteAudio = globalThis.AudioContext || globalThis.webkitAudioContext } = {}) {
    this.ContexteAudio = ContexteAudio;
    this.ctx = null;       // créé au premier « demarrer() »
    this.volume = 0.7;
    this.volumeMusique = 0.5;
    this.musique = null;   // créée au premier « demarrer() » (voir musique.js)
    this.attenuation = 1; // < 1 pendant un son lointain (voir auLoin)
    this.pasAlterne = false; // pied gauche / pied droit : son légèrement différent
  }

  /** Vrai si le son est disponible et démarré. */
  get actif() {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  /**
   * Démarre (ou relance) l'audio. À appeler pendant un clic du joueur.
   * Sans audio disponible, ne fait rien : le jeu reste jouable en silence.
   */
  demarrer() {
    if (!this.ContexteAudio) return;
    if (!this.ctx) {
      try {
        this.ctx = new this.ContexteAudio();
      } catch {
        this.ContexteAudio = undefined; // audio refusé : on n'insistera plus
        return;
      }
      this.sortie = this.ctx.createGain();       // le bouton de volume général
      this.sortie.gain.value = gainPourVolume(this.volume);
      this.sortie.connect(this.ctx.destination);
      this.bruit = this._creerBruit(2);           // 2 s de souffle, réutilisé partout
      this._creerAmbianceMer();
      this._creerGrondement();
      this.musique = new Musique(this.ctx, this.sortie, this.bruit);
      this.musique.reglerVolume(this.volumeMusique);
      this.musique.demarrer();
    }
    this.ctx.resume();
  }

  /**
   * Intensité de la musique (voir musique.js → intensiteMusique).
   * @param {-1|0|1|2} intensite
   */
  reglerMusique(intensite) {
    if (this.musique) this.musique.regler(intensite);
  }

  /** Volume de la musique (0 = muette, 1 = maximum), à part du volume général. */
  reglerVolumeMusique(volume) {
    this.volumeMusique = borner(volume, 0, 1);
    if (this.musique) this.musique.reglerVolume(this.volumeMusique);
  }

  /** Coupe le son (pause). */
  suspendre() {
    if (this.ctx) this.ctx.suspend();
  }

  /**
   * Change le volume général.
   * @param {number} volume - de 0 (muet) à 1
   */
  reglerVolume(volume) {
    this.volume = borner(volume, 0, 1);
    if (this.sortie) this.sortie.gain.setTargetAtTime(gainPourVolume(this.volume), this.ctx.currentTime, 0.03);
  }

  /**
   * Bruit d'un pas.
   * @param {'sable'|'herbe'|'rocher'} sol
   * @param {number} [facteur] - volume relatif (pas des bots : plus discrets)
   */
  pas(sol, facteur = 1) {
    if (!this.actif) return;
    const p = PAS[sol] || PAS.herbe;
    this.pasAlterne = !this.pasAlterne;
    // Petite variation à chaque pas : sinon l'oreille repère la répétition.
    const variation = (this.pasAlterne ? 1.08 : 0.94) * (0.95 + Math.random() * 0.1);
    this._souffle({
      filtre: p.filtre,
      frequence: p.frequence * variation,
      q: p.q,
      duree: p.duree,
      volume: REGLAGES.sons.volumePas * p.volume * facteur,
    });
  }

  /** « Whoop » du saut : une note qui glisse vers l'aigu, plus un petit souffle. */
  saut() {
    if (!this.actif) return;
    this._note({ type: 'triangle', de: 240, a: 560, duree: 0.13, volume: REGLAGES.sons.volumeSaut });
    this._souffle({ filtre: 'highpass', frequence: 1400, q: 0.7, duree: 0.08, volume: REGLAGES.sons.volumeSaut * 0.5 });
  }

  /**
   * « Boum » de l'atterrissage, plus fort après une grosse chute.
   * @param {number} force - de 0 (petit saut) à 1 (grosse chute)
   */
  atterrissage(force) {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeAtterrissage * (0.3 + 0.7 * borner(force, 0, 1));
    this._note({ type: 'sine', de: 150, a: 45, duree: 0.16, volume: v });
    this._souffle({ filtre: 'lowpass', frequence: 520, q: 0.8, duree: 0.13, volume: v * 0.6 });
  }

  /** « Fouit » de la pioche qui fend l'air (au début de chaque geste). */
  geste() {
    if (!this.actif) return;
    this._souffle({ filtre: 'bandpass', frequence: 1300, q: 1.1, duree: 0.12, volume: REGLAGES.sons.volumeFrappe * 0.35 });
  }

  /**
   * Coup de pioche qui touche un objet.
   * @param {'bois'|'pierre'|'metal'|'aucun'} materiau
   */
  frappe(materiau) {
    if (!this.actif) return;
    const f = FRAPPES[materiau] || FRAPPES.aucun;
    const v = REGLAGES.sons.volumeFrappe;
    for (const [de, a, duree] of f.notes) this._note({ type: 'triangle', de, a, duree, volume: v * 0.7 });
    const [filtre, frequence, q, duree] = f.souffle;
    this._souffle({ filtre, frequence: frequence * (0.93 + Math.random() * 0.14), q, duree, volume: v });
  }

  /**
   * Pose d'une pièce construite : deux coups rapides (« toc-toc » pour le
   * bois, « clac » pour la pierre, « clong » pour le métal) et un petit
   * « pop » qui monte.
   * @param {'bois'|'pierre'|'metal'} materiau
   */
  construction(materiau) {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeConstruction;
    const f = FRAPPES[materiau] || FRAPPES.bois;
    const [filtre, frequence, q, duree] = f.souffle;
    this._souffle({ filtre, frequence, q, duree, volume: v * 0.8 });
    const [de, a, dureeNote] = f.notes[0];
    this._note({ type: 'triangle', de, a, duree: Math.min(0.2, dureeNote), volume: v * 0.5 });
    this._note({ type: 'sine', de: 330, a: 660, duree: 0.09, volume: v * 0.35 });
  }

  /**
   * Tir d'un lanceur d'eau : un « pschht » de jet sous pression, plus ou
   * moins grave selon l'arme.
   * @param {'clapotis'|'bourrasque'|'harpon'} type
   */
  tir(type) {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeTir;
    if (type === 'clapotis') {
      this._souffle({ filtre: 'bandpass', frequence: 2200, q: 1.2, duree: 0.09, volume: v * 0.8 });
      this._note({ type: 'sine', de: 700, a: 260, duree: 0.07, volume: v * 0.45 });
    } else if (type === 'bourrasque') {
      this._souffle({ filtre: 'lowpass', frequence: 1400, q: 0.7, duree: 0.22, volume: v });
      this._note({ type: 'triangle', de: 160, a: 60, duree: 0.16, volume: v * 0.6 });
    } else {
      // Harpon : « twang » de corde et sifflement.
      this._note({ type: 'triangle', de: 320, a: 140, duree: 0.28, volume: v * 0.6 });
      this._souffle({ filtre: 'highpass', frequence: 2600, q: 0.7, duree: 0.18, volume: v * 0.5 });
    }
  }

  /** Recharge : deux déclics et un gargouillis d'eau qui remplit le réservoir. */
  recharge() {
    if (!this.actif) return;
    this._note({ type: 'square', de: 900, a: 700, duree: 0.03, volume: 0.06 });
    this._souffle({ filtre: 'bandpass', frequence: 700, q: 3, duree: 0.25, volume: 0.18 });
  }

  /** Chargeur vide et plus de munitions : petit clic sec. */
  vide() {
    if (!this.actif) return;
    this._note({ type: 'square', de: 1200, a: 1100, duree: 0.025, volume: 0.07 });
  }

  /**
   * Cible touchée : « tic » clair (double et plus aigu pour un tir à la tête).
   * @param {boolean} tete
   */
  touche(tete) {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeTouche;
    this._note({ type: 'sine', de: tete ? 2400 : 1600, a: tete ? 2600 : 1500, duree: 0.06, volume: v });
    if (tete) this._note({ type: 'sine', de: 3200, a: 3300, duree: 0.08, volume: v * 0.7 });
  }

  /**
   * Le joueur est touché : un « boum » sourd et étouffé, bien différent du
   * « tic » aigu quand c'est lui qui touche.
   */
  blesse() {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeBlesse;
    this._note({ type: 'sine', de: 180, a: 70, duree: 0.18, volume: v });
    this._souffle({ filtre: 'lowpass', frequence: 420, q: 0.9, duree: 0.14, volume: v * 0.8 });
  }

  /** Le joueur vient d'éliminer un bot : deux notes claires qui montent. */
  elimination() {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeTouche;
    this._note({ type: 'triangle', de: 880, a: 880, duree: 0.09, volume: v });
    this._note({ type: 'triangle', de: 1320, a: 1320, duree: 0.16, volume: v, retard: 0.08 });
  }

  /** Potion de bouclier bue : petites bulles qui montent, puis un « ting ». */
  potion() {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeSaut;
    for (let n = 0; n < 4; n++) {
      const f = 500 + n * 140;
      this._note({ type: 'sine', de: f, a: f * 1.5, duree: 0.07, volume: v * 0.6, retard: n * 0.07 });
    }
    this._note({ type: 'sine', de: 1760, a: 1760, duree: 0.3, volume: v * 0.5, retard: 0.3 });
  }

  /**
   * Tension de la marée finale : un grondement grave continu, plus fort à
   * mesure que l'eau monte.
   * @param {number} niveau - 0 (rien) à 1 (au plus fort)
   */
  tension(niveau) {
    if (!this.grondement) return;
    this.grondement.gain.setTargetAtTime(REGLAGES.sons.volumeTension * borner(niveau, 0, 1), this.ctx.currentTime, 0.8);
  }

  /** Une pièce construite casse : craquement, puis « pouf ». */
  casse() {
    if (!this.actif) return;
    this._souffle({ filtre: 'bandpass', frequence: 900, q: 0.9, duree: 0.2, volume: 0.4 });
    this.destruction();
  }

  /** Objet ramassé : petite montée joyeuse de deux notes. */
  ramassage() {
    if (!this.actif) return;
    this._note({ type: 'triangle', de: 520, a: 540, duree: 0.07, volume: 0.15 });
    setTimeout(() => this._note({ type: 'triangle', de: 780, a: 800, duree: 0.09, volume: 0.15 }), 70);
  }

  /** Alerte de marée (10 s avant une montée) : gong grave à deux notes. */
  alerte() {
    if (!this.actif) return;
    this._note({ type: 'sine', de: 220, a: 218, duree: 1.4, volume: 0.35 });
    this._note({ type: 'sine', de: 330, a: 327, duree: 1.1, volume: 0.2 });
  }

  /** Début d'une montée : grondement sourd de la mer qui gonfle. */
  montee() {
    if (!this.actif) return;
    this._note({ type: 'sine', de: 70, a: 45, duree: 2.5, volume: 0.35 });
    this._souffle({ filtre: 'lowpass', frequence: 260, q: 0.7, duree: 1.9, volume: 0.45 });
  }

  /** Entrée dans l'eau profonde : « plouf ». */
  plouf() {
    if (!this.actif) return;
    this._note({ type: 'sine', de: 420, a: 90, duree: 0.25, volume: 0.3 });
    this._souffle({ filtre: 'lowpass', frequence: 900, q: 0.8, duree: 0.35, volume: 0.35 });
  }

  /** Une brassée de nage : petit clapotis. */
  brasse() {
    if (!this.actif) return;
    this._souffle({ filtre: 'bandpass', frequence: 800 + Math.random() * 300, q: 1.4, duree: 0.18, volume: 0.16 });
  }

  /** Pose refusée (pas assez de matériaux, place prise) : petit « bip » grave. */
  refus() {
    if (!this.actif) return;
    this._note({ type: 'square', de: 180, a: 140, duree: 0.12, volume: 0.08 });
  }

  /** « Pouf » cartoon : l'objet disparaît dans un nuage de fumée. */
  destruction() {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeDestruction;
    this._note({ type: 'sine', de: 520, a: 130, duree: 0.22, volume: v * 0.6 });
    this._souffle({ filtre: 'lowpass', frequence: 1200, q: 0.6, duree: 0.35, volume: v });
  }

  /**
   * Petit air joyeux de victoire : arpège montant (do, mi, sol, do aigu),
   * puis un accord tenu. Composé pour le jeu.
   */
  victoire() {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeFin;
    [523, 659, 784, 1047].forEach((f, n) => {
      this._note({ type: 'triangle', de: f, a: f, duree: 0.16, volume: v, retard: n * 0.12 });
    });
    for (const f of [523, 659, 784]) this._note({ type: 'sine', de: f, a: f * 1.01, duree: 0.9, volume: v * 0.6, retard: 0.5 });
  }

  /**
   * Parapluie : « fwoup » qui s'ouvre (souffle qui monte), ou « pop » quand
   * il se referme à l'atterrissage.
   * @param {boolean} ouverture
   */
  parapluie(ouverture) {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeSaut;
    if (ouverture) {
      this._souffle({ filtre: 'bandpass', frequence: 700, q: 0.8, duree: 0.35, volume: v });
      this._note({ type: 'sine', de: 220, a: 440, duree: 0.25, volume: v * 0.5 });
    } else {
      this._note({ type: 'triangle', de: 660, a: 330, duree: 0.08, volume: v });
    }
  }

  /** Petit air de défaite : trois notes qui descendent, sans dramatiser. */
  defaite() {
    if (!this.actif) return;
    const v = REGLAGES.sons.volumeFin;
    [392, 330, 262].forEach((f, n) => {
      this._note({ type: 'triangle', de: f, a: f * 0.98, duree: 0.28, volume: v * 0.8, retard: n * 0.22 });
    });
  }

  /**
   * Adapte le ressac à la position : fort sur la plage, discret au sommet.
   * @param {number} altitude - altitude du joueur (m)
   */
  ambiance(altitude) {
    if (!this.mer) return;
    const proche = borner(1 - (altitude - 1) / 22, 0.25, 1);
    this.mer.gain.setTargetAtTime(REGLAGES.sons.volumeMer * proche, this.ctx.currentTime, 0.5);
  }

  /* --- Fabrication des sons ------------------------------------------- */

  /** Crée un morceau de souffle (bruit blanc) de la durée voulue. */
  _creerBruit(secondes) {
    const taille = Math.floor(this.ctx.sampleRate * secondes);
    const tampon = this.ctx.createBuffer(1, taille, this.ctx.sampleRate);
    const donnees = tampon.getChannelData(0);
    for (let i = 0; i < taille; i++) donnees[i] = Math.random() * 2 - 1;
    return tampon;
  }

  /**
   * Joue un souffle filtré bref (pas, bouffée d'air…), avec une attaque
   * nette et une chute rapide.
   */
  /**
   * Joue un son produit par quelqu'un d'autre (un bot), moins fort avec la
   * distance, et pas du tout au-delà de REGLAGES.bots.distanceSons.
   * @param {number} distance - mètres entre le joueur et la source
   * @param {() => void} jouer - le son à jouer (ex. () => sons.frappe('bois'))
   */
  auLoin(distance, jouer) {
    const facteur = 1 - distance / REGLAGES.bots.distanceSons;
    if (!this.actif || facteur <= 0.05) return;
    this.attenuation = facteur * facteur; // décroissance plus naturelle qu'en ligne droite
    try {
      jouer();
    } finally {
      this.attenuation = 1;
    }
  }

  _souffle({ filtre, frequence, q, duree, volume }) {
    const t = this.ctx.currentTime;
    const source = this.ctx.createBufferSource();
    source.buffer = this.bruit;
    const f = this.ctx.createBiquadFilter();
    f.type = filtre;
    f.frequency.value = frequence;
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * this.attenuation), t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    source.connect(f).connect(g).connect(this.sortie);
    // On part d'un endroit au hasard du souffle : chaque pas est unique.
    source.start(t, Math.random() * (this.bruit.duration - duree - 0.01), duree + 0.02);
  }

  /** Joue une note dont la hauteur glisse de « de » à « a » (en hertz). */
  _note({ type, de, a, duree, volume, retard = 0 }) {
    const t = this.ctx.currentTime + retard; // « retard » : pour enchaîner les notes d'un petit air
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(de, t);
    osc.frequency.exponentialRampToValueAtTime(a, t + duree);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * this.attenuation), t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duree);
    osc.connect(g).connect(this.sortie);
    osc.start(t);
    osc.stop(t + duree + 0.02);
  }

  /**
   * Le ressac : un souffle grave en boucle dont le volume monte et descend
   * lentement (une vague toutes les 7 secondes environ), plus une couche
   * d'écume plus aiguë et décalée.
   */
  /** Grondement de la marée finale : souffle très grave en boucle, muet au départ. */
  _creerGrondement() {
    this.grondement = this.ctx.createGain();
    this.grondement.gain.value = 0;
    this.grondement.connect(this.sortie);
    const source = this.ctx.createBufferSource();
    source.buffer = this.bruit;
    source.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 110;
    f.Q.value = 2;
    source.connect(f).connect(this.grondement);
    source.start();
  }

  _creerAmbianceMer() {
    this.mer = this.ctx.createGain();
    this.mer.gain.value = REGLAGES.sons.volumeMer;
    this.mer.connect(this.sortie);

    const couches = [
      { filtre: 'lowpass', frequence: 380, rythme: 0.14, profondeur: 0.55, volume: 1 },
      { filtre: 'bandpass', frequence: 2200, rythme: 0.19, profondeur: 0.7, volume: 0.25 },
    ];
    for (const c of couches) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.bruit;
      source.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = c.filtre;
      f.frequency.value = c.frequence;
      // La vague : un oscillateur très lent fait varier le volume.
      const vague = this.ctx.createGain();
      vague.gain.value = c.volume;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = c.rythme;
      const amplitude = this.ctx.createGain();
      amplitude.gain.value = c.volume * c.profondeur;
      lfo.connect(amplitude).connect(vague.gain);
      source.connect(f).connect(vague).connect(this.mer);
      source.start();
      lfo.start();
    }
  }
}
