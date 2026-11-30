/**
 * bot.js — Un adversaire : un vrai personnage (même physique, mêmes
 * collisions que le joueur : il ne triche pas), plus un cerveau
 * (cerveau.js) et un GPS (navigation.js).
 *
 * Deux rythmes :
 *  - penser() : quelques fois par seconde, il regarde autour de lui et
 *    décide de son activité et de son but ;
 *  - pas()    : 120 fois par seconde, il avance vers son but (comme si
 *    quelqu'un tenait la manette), frappe, ramasse, construit, et tire sur
 *    l'adversaire qu'il voit (avec une visée volontairement imparfaite,
 *    réglée par la difficulté).
 *
 * Il ne dessine rien (voir monde/modele-bot.js) : il renvoie des
 * « événements » (coup de pioche, pièce posée…) que main.js transforme en
 * images et en sons, exactement comme pour le joueur.
 */

import { REGLAGES } from '../reglages.js';
import { Joueur } from '../joueur.js';
import { Inventaire, Recolte } from '../recolte.js';
import { Arsenal, trajetDuJet, ecarter, degatsDUnJet } from '../armes.js';
import { Sante } from '../sante.js';
import { ExpositionEau } from '../maree.js';
import { voit, choisirCible, erreurVisee, directionVisee, personnageTouche, pointVise, yeux } from './combat.js';
import { Construction } from '../construction.js';
import { proches, distanceBoite } from '../collisions.js';
import { MAISONS } from '../monde/plan-ile.js';
import { melanger } from '../outils.js';
import { decider } from './cerveau.js';

/**
 * Tension de la partie, de 0 (avant la 1re montée) à 1 (dernier palier) :
 * elle grandit avec chaque palier de la marée.
 * @param {object} maree - Maree.etat()
 */
export function tension(maree) {
  if (!maree) return 1;
  if (maree.phase === 'fin') return 1;
  const fait = maree.palier - 1 + (maree.phase === 'montee' ? 0.5 : 0);
  return Math.min(1, fait / Math.max(1, maree.nombrePaliers - 1));
}

/** Tire un nombre au hasard entre deux bornes [min, max]. */
const entre = ([min, max], aleatoire) => melanger(min, max, aleatoire());

/** Ramène un angle entre -π et π (pour tourner du plus court côté). */
function angleNormalise(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

/**
 * Angle de regard (lacet) pour aller de a vers b. Même convention que la
 * caméra du joueur : 0 = vers -z, et « avancer » suit (-sin, -cos).
 */
export function lacetVers(a, b) {
  return Math.atan2(-(b.x - a.x), -(b.z - a.z));
}

export class Bot {
  /**
   * @param {object} p
   * @param {import('./equipage.js').Membre} p.membre - nom et tenue
   * @param {import('../collisions.js').Monde} p.monde
   * @param {import('./navigation.js').CarteNavigation} p.carte
   * @param {{x:number, z:number}} p.depart
   * @param {() => number} p.aleatoire - tirage au hasard (reproductible dans les tests)
   * @param {object} [p.chantier] - registre des constructions partagé (voir Construction)
   */
  constructor({ membre, monde, carte, depart, aleatoire, chantier }) {
    const B = REGLAGES.bots;
    this.nom = membre.nom;
    this.membre = membre;
    this.monde = monde;
    this.carte = carte;
    this.aleatoire = aleatoire;
    this.corps = new Joueur(monde, depart);
    this.inventaire = new Inventaire();
    this.arsenal = new Arsenal();
    this.construction = new Construction(monde, this.inventaire, chantier);
    this.recolte = new Recolte(monde, this.inventaire);
    /** @type {import('./cerveau.js').Personnalite} */
    this.personnalite = {
      prudence: entre(B.prudence, aleatoire),
      objectifMateriaux: entre(B.objectifMateriaux, aleatoire),
      curiosite: entre(B.curiosite, aleatoire),
      agressivite: entre(B.agressivite, aleatoire),
    };
    this.lacet = aleatoire() * Math.PI * 2;
    /** @type {import('./cerveau.js').Etat} */
    this.etat = 'explorer';
    this.but = null;            // point visé {x, z}
    this.cible = null;          // objet visé (butin ou ressource), s'il y en a un
    this.chemin = null;         // points de passage vers le but
    this.indice = 0;            // prochain point de passage
    this.cheminAFaire = false;  // un calcul de chemin est attendu
    this.refugeAccessible = true;
    this.attenteReflexion = aleatoire() * B.reflexion; // les bots ne pensent pas tous en même temps
    this.pause = 0;             // temps d'arrêt restant (il regarde autour de lui)
    this.lacetTour = 0;         // direction de sa tour de rampes
    this.coup = { attente: 0, impactDans: -1 }; // rythme des coups de pioche
    this.verification = { x: depart.x, z: depart.z, temps: 0, blocages: 0 }; // anti-blocage
    this.enMouvement = false;
    this.minuteurRaccourci = 0; // prochaine recherche de raccourci sur le chemin
    this.palierVu = 0;          // pour retenter un refuge à chaque nouveau palier

    // --- Combat ---
    const S = REGLAGES.sante;
    this.sante = new Sante(S.vieMax, S.bouclierMax, S.bouclierDepart);
    this.exposition = new ExpositionEau();
    this.elimine = false;
    this.eliminePar = null;     // personnage qui l'a éliminé (null : la marée)
    this.diff = B.difficultes.normal;
    this.adversaire = null;     // personnage qu'il combat
    this.adversaireVisible = false;
    this.vuIlYa = Infinity;     // secondes depuis qu'il a vu son adversaire
    this.derniereVue = null;    // où il l'a vu pour la dernière fois
    this.minuteurVue = aleatoire() * 0.2;
    this.tempsVisee = 0;        // secondes passées à viser cet adversaire
    this.reaction = 0;          // temps restant avant son premier tir
    this.rafale = { tir: true, reste: 0 };
    this.viseTete = false;
    this.emplacement = 2;       // arme en main
    this.decalage = { sens: 1, reste: 0 }; // pas de côté en combat
    this.veutAbri = false;      // touché et affaibli : il veut poser un mur
    this.attaquant = null;      // dernier personnage qui l'a touché
    this.finAbri = 0;           // temps restant derrière son mur
    this.alerte = null;         // tir entendu : il se tourne vers ce point
    this.ignores = new Map();   // adversaires épargnés → heure jusqu'à laquelle il les ignore
  }

  /**
   * Encaisse un jet d'eau (ou l'eau de la marée, auteur = null).
   * @param {number} degats
   * @param {object|null} auteur - personnage qui a tiré
   * @returns {{surBouclier:number, surVie:number, elimine:boolean}}
   */
  recevoir(degats, auteur) {
    if (this.elimine) return { surBouclier: 0, surVie: 0, elimine: false };
    const r = this.sante.recevoir(degats);
    if (auteur && auteur !== this) {
      this.attaquant = auteur;
      // Il riposte : celui qui lui tire dessus devient son adversaire.
      if (!this.adversaire || this.adversaire.elimine || !this.adversaireVisible) this.viser(auteur);
      const reste = this.sante.vie + this.sante.bouclier;
      if (!this.veutAbri && reste < REGLAGES.bots.combat.vieAbri && this.aleatoire() < this.diff.abri) this.veutAbri = true;
    }
    if (r.elimine) {
      this.elimine = true;
      this.eliminePar = auteur;
    }
    return r;
  }

  /**
   * Début de partie : il saute en parapluie au-dessus d'un point de départ
   * (décalé), et se dirige vers son point d'atterrissage.
   * @param {{x:number, z:number}} point
   */
  sauter(point) {
    const angle = this.aleatoire() * Math.PI * 2;
    const ecart = 6 + this.aleatoire() * 8; // il part un peu à côté, et plane jusqu'au point
    this.pointAtterrissage = { x: point.x, z: point.z };
    this.corps.sauterEnParapluie(point.x + Math.sin(angle) * ecart, point.z + Math.cos(angle) * ecart,
      REGLAGES.parapluie.hauteur + this.aleatoire() * 10);
    this.etat = 'explorer';
    this.but = null;
    this.chemin = null;
    this.attenteReflexion = 0;
  }

  /** Prend un personnage pour adversaire (il lui faut un temps de réaction). */
  viser(personnage) {
    if (personnage === this.adversaire) return;
    this.adversaire = personnage;
    this.tempsVisee = 0;
    this.reaction = this.diff.reaction;
    this.vuIlYa = 0;
    this.derniereVue = { ...personnage.corps.position };
  }

  /** Un tir a retenti près de lui : s'il n'a personne en vue, il se tourne vers le bruit. */
  entendre(source) {
    if (this.elimine || source === this || (this.adversaire && this.adversaireVisible)) return;
    this.alerte = { x: source.corps.position.x, z: source.corps.position.z, reste: 1.5 };
  }

  /** Numéro de l'arme utilisable la mieux adaptée à la distance (2 ou 3), ou null. */
  armeUtilisable(distance = 15) {
    const a = this.arsenal;
    const pretes = [2, 3].filter((n) => {
      const arme = a.armes[n];
      return arme && (arme.chargeur > 0 || a.munitions[REGLAGES.armes[arme.type].munition] > 0);
    });
    if (pretes.length === 0) return null;
    const bandes = REGLAGES.bots.combat.distance;
    const adaptee = pretes.find((n) => {
      const [min, max] = bandes[a.armes[n].type];
      return distance >= min * 0.7 && distance <= max * 1.3;
    });
    return adaptee || pretes[0];
  }

  /** Total des matériaux. */
  get materiaux() {
    const s = this.inventaire.stock;
    return s.bois + s.pierre + s.metal;
  }

  /** Ce qu'il tient en main : 'pioche' pendant la récolte, sinon son arme (ou rien). */
  get enMain() {
    if (this.corps.parapluie) return null; // les mains tiennent le parapluie
    if (this.etat === 'recolter') return 'pioche';
    return this.arsenal.armeEn(this.emplacement) || this.arsenal.armeEn(2) || this.arsenal.armeEn(3) || null;
  }

  // --------------------------------------------------------------------------
  // PENSER : regarder autour de soi et choisir son activité
  // --------------------------------------------------------------------------

  /**
   * @param {number} dt - secondes depuis l'appel précédent
   * @param {object} ctx - contexte partagé (voir troupe.js)
   */
  penser(dt, ctx) {
    if (this.corps.parapluie) return; // en pleine descente : il pensera une fois posé
    this.attenteReflexion -= dt;
    if (this.attenteReflexion > 0) return;
    this.attenteReflexion = REGLAGES.bots.reflexion;
    const perception = this.percevoir(ctx);
    const nouvel = decider(this.etat, perception, this.personnalite, REGLAGES.bots.margeEau);
    if (nouvel !== this.etat || this.butPerime(ctx)) this.changerActivite(nouvel, ctx, perception);
  }

  /**
   * Hauteur au-dessus de laquelle on est à l'abri de la prochaine montée.
   * @param {object} maree - Maree.etat()
   */
  static niveauMenace(maree) {
    const niveaux = REGLAGES.maree.niveaux;
    if (maree.phase !== 'fin') return niveaux[maree.palier - 1];
    // Marée finale : l'eau monte sans cesse, on vise 3 m au-dessus d'elle.
    return maree.finale === 'montee' ? Math.max(niveaux.at(-1), maree.niveau + 3) : niveaux.at(-1);
  }

  /**
   * Rassemble ce que le bot sait du monde, et retient les objets
   * intéressants qu'il a repérés.
   * @returns {import('./cerveau.js').Perception}
   */
  percevoir(ctx) {
    const { maree } = ctx;
    const p = this.corps.position;
    const niveauMenace = Bot.niveauMenace(maree);
    if (maree.palier !== this.palierVu) {
      // Nouveau palier : un refuge introuvable avant l'est peut-être devenu.
      this.palierVu = maree.palier;
      this.refugeAccessible = true;
    }
    const bientot = maree.phase !== 'attente' || maree.restant < this.personnalite.prudence * 1.5;
    // Pas question d'aller chercher un objet que la marée va engloutir.
    const niveauSur = (bientot ? niveauMenace : this.monde.niveauMer) + 0.5;
    this.butinRepere = this.chercherButin(ctx.butin, niveauSur);
    this.ressourceReperee = this.chercherRessource(niveauSur);
    return {
      phase: maree.phase,
      restant: maree.restant,
      niveauMenace,
      dernierPalier: maree.palier === maree.nombrePaliers,
      hauteurPieds: p.y,
      dansLEau: this.corps.dansLEau,
      refugeAccessible: this.refugeAccessible && ctx.refuge(p, niveauMenace + REGLAGES.bots.margeEau) !== null,
      materiaux: this.materiaux,
      butinInteressant: this.butinRepere !== null,
      ressourceProche: this.ressourceReperee !== null,
      ennemi: this.adversaire !== null,
      arme: this.armeUtilisable() !== null,
      veutAbri: this.veutAbri,
      abriEnCours: this.finAbri > 0,
    };
  }

  /** Vrai si l'objet au sol l'intéresse (une arme s'il en a moins de deux, des munitions pour ses armes, une potion s'il manque de bouclier). */
  interesse(objet) {
    const a = this.arsenal;
    if (objet.genre === 'potion') return this.sante.bouclier < this.sante.bouclierMax - 20;
    if (objet.genre === 'arme') return !a.armes[2] || !a.armes[3];
    const utile = [a.armes[2], a.armes[3]].some((arme) => arme && REGLAGES.armes[arme.type].munition === objet.munition);
    return utile && a.munitions[objet.munition] < REGLAGES.combat.munitionsMax[objet.munition] / 2;
  }

  /** L'objet au sol intéressant le plus proche, ou null. */
  chercherButin(butin, niveauSur) {
    const p = this.corps.position;
    let meilleur = null, distanceMin = REGLAGES.bots.distanceButin;
    for (const o of butin.objets) {
      if (o.y < niveauSur || !this.interesse(o)) continue;
      const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < distanceMin) { distanceMin = d; meilleur = o; }
    }
    return meilleur;
  }

  /** L'arbre, le rocher ou l'épave le plus proche, ou null. */
  chercherRessource(niveauSur) {
    const p = this.corps.position;
    const portee = REGLAGES.bots.distanceRessource;
    let meilleur = null, distanceMin = portee;
    for (const genre of ['cylindres', 'boites']) {
      for (const o of proches(this.monde, genre, p.x, p.z, portee)) {
        if (!o.ressource || o.ressource.pv <= 0 || o.base < niveauSur - 0.5) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z);
        if (d < distanceMin) { distanceMin = d; meilleur = o; }
      }
    }
    return meilleur;
  }

  /** Vrai si le but actuel n'a plus de sens (objet ramassé par un autre, arbre abattu…). */
  butPerime(ctx) {
    if (this.etat === 'ramasser') return this.cible !== this.butinRepere || !ctx.butin.objets.includes(this.cible);
    if (this.etat === 'recolter') {
      return !this.cible || this.cible.ressource.pv <= 0 || (this.cible !== this.ressourceReperee && !this.prochDeCible());
    }
    if (this.etat === 'explorer' || this.etat === 'fuir') return !this.but && this.pause <= 0;
    return false;
  }

  /** Change d'activité et choisit le but qui va avec. */
  changerActivite(etat, ctx, perception) {
    this.etat = etat;
    this.cible = null;
    this.pause = 0;
    const p = this.corps.position;
    if (etat === 'ramasser') {
      this.cible = this.butinRepere;
      this.allerA(this.cible);
    } else if (etat === 'recolter') {
      this.cible = this.ressourceReperee;
      this.allerA(this.cible);
    } else if (etat === 'fuir') {
      // Un refuge nettement au sec (1,5 m de plus que nécessaire : sur une
      // pente, on s'arrête un peu avant le point visé), et toujours plus
      // haut que là où il est déjà ; à défaut, le point le plus haut de l'île.
      const seuil = Math.max(perception.niveauMenace + REGLAGES.bots.margeEau + 1.5, p.y + 1);
      this.allerA(ctx.refuge(p, seuil, this.aleatoire, this) || ctx.pointLePlusHaut(p, this.aleatoire));
    } else if (etat === 'explorer') {
      this.allerA(this.choisirExploration(ctx, perception));
    } else if (etat === 'combattre') {
      this.allerA(null); // ses déplacements suivent le combat (voir mouvementCombat)
    } else if (etat === 'abriter') {
      this.poserAbri(ctx);
    } else if (etat === 'tour') {
      // Il construit vers l'intérieur de l'île (il y a souvent de la place),
      // dans l'une des 4 directions de la grille de construction : sinon il
      // courrait en biais et sortirait de ses propres rampes.
      this.lacetTour = Math.round(lacetVers(p, { x: 0, z: 0 }) / (Math.PI / 2)) * (Math.PI / 2);
      this.but = null;
    } else {
      this.but = null;
    }
  }

  /** Un but de promenade : une maison (on y trouve des armes) ou un coin de l'île au sec. */
  choisirExploration(ctx, perception) {
    const p = this.corps.position;
    const bientot = perception.phase !== 'attente' || perception.restant < this.personnalite.prudence * 2;
    const seuil = (bientot ? perception.niveauMenace : this.monde.niveauMer) + 1;
    if (this.aleatoire() < this.personnalite.curiosite) {
      const maisons = MAISONS.filter((m) => this.monde.terrain.hauteur(m.x, m.z) > seuil && Math.hypot(m.x - p.x, m.z - p.z) > 6);
      if (maisons.length) return maisons[Math.floor(this.aleatoire() * maisons.length)];
    }
    return ctx.pointAuHasard(p, seuil, this.aleatoire, this) || { x: p.x, z: p.z };
  }

  /** Fixe un nouveau but ; le chemin sera calculé dès qu'un « jeton » de calcul est libre. */
  allerA(point) {
    this.but = point ? { x: point.x, z: point.z } : null;
    this.chemin = null;
    this.indice = 0;
    this.cheminAFaire = Boolean(point);
  }

  // --------------------------------------------------------------------------
  // AGIR : avancer d'un pas de temps
  // --------------------------------------------------------------------------

  /**
   * @param {number} dt - durée du pas (1/120 s)
   * @param {object} ctx - contexte partagé : jetons de calcul, butin,
   *        personnages, difficulté, événements
   */
  pas(dt, ctx) {
    if (this.elimine) return;
    if (this.corps.parapluie) {
      // Descente en parapluie : il se dirige vers son point d'atterrissage.
      const p = this.corps.position, cible = this.pointAtterrissage || p;
      const d = Math.hypot(cible.x - p.x, cible.z - p.z);
      if (d > 0.5) this.lacet = lacetVers(p, cible);
      this.corps.pas(dt, { avant: d > 0.5 ? Math.min(1, d / 3) : 0, lateral: 0, lacet: this.lacet });
      if (!this.corps.parapluie) this.verification = { x: p.x, z: p.z, temps: 0, blocages: 0 }; // posé
      return;
    }
    this.diff = REGLAGES.bots.difficultes[ctx.difficulte] || REGLAGES.bots.difficultes.normal;
    // L'eau fait mal aux bots comme au joueur.
    const noyade = this.exposition.mettreAJour(dt, this.corps.dansLEau);
    if (noyade > 0) this.recevoir(noyade, null);
    if (this.elimine) return;

    this.observer(dt, ctx);
    if (this.corps.nage) {
      // À la nage, un petit bond régulier aide à remonter sur la rive.
      if (this.aleatoire() < dt * 1.5) this.corps.demanderSaut();
    }

    // 1. Où aller (direction dans le monde, ou null pour rester sur place).
    let mouvement = null;
    let lacetVoulu = this.lacet;
    if (this.etat === 'tour') {
      if (this.construireTour(ctx)) mouvement = { x: -Math.sin(this.lacetTour), z: -Math.cos(this.lacetTour) };
      lacetVoulu = this.lacetTour;
    } else if (this.etat === 'combattre') {
      mouvement = this.mouvementCombat(dt, ctx);
    } else if (this.etat === 'abriter') {
      this.finAbri = Math.max(0, this.finAbri - dt);
    } else if (this.etat !== 'attendre' && this.pause <= 0) {
      const direction = this.suivreChemin(ctx, dt);
      if (direction !== null) mouvement = { x: -Math.sin(direction), z: -Math.cos(direction) };
      this.agirAuBut(dt, ctx);
    } else {
      this.pause = Math.max(0, this.pause - dt);
    }

    // 2. Où regarder : son adversaire, sinon un bruit de tir, sinon là où il va.
    const p = this.corps.position;
    if (this.adversaire && this.etat !== 'tour') {
      lacetVoulu = lacetVers(p, this.adversaireVisible ? this.adversaire.corps.position : this.derniereVue);
    } else if (this.alerte) {
      lacetVoulu = lacetVers(p, this.alerte);
      this.alerte.reste -= dt;
      if (this.alerte.reste <= 0) this.alerte = null;
    } else if (mouvement) {
      lacetVoulu = Math.atan2(-mouvement.x, -mouvement.z);
    }

    // Il se tourne vite, mais pas instantanément (plus naturel).
    const ecart = angleNormalise(lacetVoulu - this.lacet);
    const maxi = REGLAGES.bots.vitesseRotation * dt;
    this.lacet += Math.abs(ecart) <= maxi ? ecart : Math.sign(ecart) * maxi;

    // 3. Commandes « manette » : la direction voulue, exprimée par rapport
    //    à son regard (avancer / pas de côté), comme le fait le joueur.
    let avant = 0, lateral = 0;
    if (mouvement) {
      const sin = Math.sin(this.lacet), cos = Math.cos(this.lacet);
      avant = -(sin * mouvement.x + cos * mouvement.z);
      lateral = cos * mouvement.x - sin * mouvement.z;
      // Demi-tour hors combat : il ralentit d'abord au lieu de décrire un grand arc.
      if (!this.adversaire && Math.abs(ecart) > 1.2) { avant *= 0.25; lateral *= 0.25; }
    }
    this.enMouvement = Math.hypot(avant, lateral) > 0.1;

    this.corps.pas(dt, { avant, lateral, lacet: this.lacet });
    this.surveillerBlocage(dt);
    this.gererTir(dt, ctx);
  }

  // --------------------------------------------------------------------------
  // COMBAT
  // --------------------------------------------------------------------------

  /**
   * Toutes les 0,2 s : voit-il toujours son adversaire ? Sinon, en voit-il
   * un autre ? Une cible perdue de vue est oubliée au bout de quelques
   * secondes.
   */
  observer(dt, ctx) {
    if (this.adversaire && this.adversaire.elimine) { this.adversaire = null; this.adversaireVisible = false; }
    this.minuteurVue -= dt;
    if (this.minuteurVue <= 0) {
      this.minuteurVue = 0.2;
      const vue = this.diff.vue;
      if (this.adversaire && voit(this.monde, this.corps, this.lacet, this.adversaire.corps, vue * 1.2, true)) {
        this.adversaireVisible = true;
      } else {
        // Il n'attaque de lui-même qu'assez près (selon son agressivité et la
        // tension de la partie), et pas du tout pendant le calme du début.
        const B = REGLAGES.bots;
        const calme = ctx.maree && ctx.maree.phase === 'attente' && ctx.maree.palier === 1;
        const pacifique = calme && B.calmePacifique;
        const portee = vue * this.personnalite.agressivite * (B.tensionDepart + (1 - B.tensionDepart) * tension(ctx.maree));
        // En pleine fuite, il ne cherche pas la bagarre ; et entre bots, pas
        // d'attaque si le rythme d'éliminations est déjà atteint.
        const candidats = (ctx.personnages || []).filter((q) =>
          !(this.ignores.get(q) > ctx.horloge) && !(ctx.quotaAtteint && q instanceof Bot));
        let autre = pacifique || this.etat === 'fuir' ? null : choisirCible(this, candidats, this.monde, portee);
        // Repéré, mais pas forcément attaqué : selon son tempérament, il peut
        // le laisser passer un moment.
        if (autre && autre !== this.adversaire && this.aleatoire() > this.personnalite.agressivite) {
          this.ignores.set(autre, (ctx.horloge || 0) + B.ignorer);
          autre = null;
        }
        if (autre) this.viser(autre);
        this.adversaireVisible = autre !== null;
      }
      if (this.adversaireVisible) {
        this.vuIlYa = 0;
        this.derniereVue = { ...this.adversaire.corps.position };
        this.alerte = null;
      }
    }
    if (!this.adversaireVisible) {
      this.vuIlYa += dt;
      if (this.vuIlYa > REGLAGES.bots.combat.oubli) this.adversaire = null;
    }
  }

  /**
   * Déplacement pendant un combat : garder la bonne distance pour son arme,
   * se décaler de côté (plus dur à toucher), sauter de temps en temps.
   * Adversaire perdu de vue : il va voir là où il l'a vu en dernier.
   * @returns {{x:number, z:number}|null} direction dans le monde
   */
  mouvementCombat(dt, ctx) {
    const C = REGLAGES.bots.combat;
    const p = this.corps.position;
    if (!this.adversaire) return null;
    if (!this.adversaireVisible) {
      if (!this.but && this.derniereVue && Math.hypot(this.derniereVue.x - p.x, this.derniereVue.z - p.z) > 1.5) this.allerA(this.derniereVue);
      const direction = this.suivreChemin(ctx, dt);
      return direction === null ? null : { x: -Math.sin(direction), z: -Math.cos(direction) };
    }
    this.but = null;
    this.chemin = null;
    const q = this.adversaire.corps.position;
    const dx = q.x - p.x, dz = q.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const vers = { x: dx / d, z: dz / d };
    const arme = this.arsenal.armeEn(this.emplacement);
    const [min, max] = arme ? C.distance[arme.type] : [6, 20];
    // Pas de côté : il change de sens de temps en temps.
    this.decalage.reste -= dt;
    if (this.decalage.reste <= 0) {
      this.decalage.reste = entre(C.pas, this.aleatoire);
      this.decalage.sens = this.aleatoire() < 0.5 ? -1 : 1;
    }
    if (this.corps.auSol && this.aleatoire() < C.sauts * dt) this.corps.demanderSaut();
    const cote = { x: -vers.z * this.decalage.sens, z: vers.x * this.decalage.sens };
    let avance = 0;
    if (d > max) avance = 1;          // trop loin : il s'approche
    else if (d < min) avance = -1;    // trop près : il recule
    const x = vers.x * avance + cote.x * 0.8, z = vers.z * avance + cote.z * 0.8;
    const l = Math.hypot(x, z) || 1;
    return { x: x / l, z: z / l };
  }

  /**
   * Gâchette : il tire sur l'adversaire visible, par rafales, après son
   * temps de réaction, s'il est à portée et bien tourné vers lui.
   */
  gererTir(dt, ctx) {
    const C = REGLAGES.bots.combat;
    let gachette = false;
    const cible = this.adversaire;
    if (cible && this.adversaireVisible && this.etat !== 'recolter' && this.etat !== 'tour') {
      const p = this.corps.position, q = cible.corps.position;
      const distance = Math.hypot(q.x - p.x, q.z - p.z);
      const emplacement = this.armeUtilisable(distance);
      if (emplacement !== null) {
        this.emplacement = emplacement;
        this.tempsVisee += dt;
        this.reaction -= dt;
        this.rafale.reste -= dt;
        if (this.rafale.reste <= 0) {
          this.rafale.tir = !this.rafale.tir;
          this.rafale.reste = entre(this.rafale.tir ? C.rafale : C.pauseRafale, this.aleatoire);
          if (this.rafale.tir) this.viseTete = this.aleatoire() < this.diff.tete;
        }
        const arme = this.arsenal.armeEn(emplacement);
        const portee = REGLAGES.armes[arme.type].portee;
        const tourne = Math.abs(angleNormalise(lacetVers(p, q) - this.lacet)) < 0.3;
        gachette = this.reaction <= 0 && this.rafale.tir && distance <= portee && tourne;
      }
    } else {
      this.tempsVisee = 0;
    }
    const etat = { vise: !this.enMouvement, enMouvement: this.enMouvement, enLAir: !this.corps.auSol };
    for (const ev of this.arsenal.mettreAJour(dt, this.emplacement, gachette, etat)) {
      if (ev.type === 'tir') this.tirer(ev.arme, ev.dispersion, ctx);
      else if (ev.type === 'rechargeDebut') ctx.evenements.push({ type: 'recharge', bot: this });
    }
  }

  /**
   * Un tir : chaque jet part de ses yeux vers l'adversaire, avec l'erreur
   * de visée de la difficulté (qui diminue s'il vise longtemps) et la
   * dispersion de l'arme. Les dégâts sont additionnés par cible.
   */
  tirer(arme, dispersion, ctx) {
    const def = REGLAGES.armes[arme.type];
    const oeil = yeux(this.corps);
    const vise = pointVise(this.adversaire.corps, this.viseTete);
    const direction = directionVisee(oeil, vise, erreurVisee(this.diff.erreur, this.tempsVisee), this.aleatoire);
    const cibles = { liste: ctx.personnages || [], tireur: this, toucher: personnageTouche };
    const jets = [];
    const touches = new Map(); // cible → { degats, tete, point }
    for (let n = 0; n < def.plombs; n++) {
      const jet = trajetDuJet(this.monde, oeil, ecarter(direction, dispersion, this.aleatoire), 0, this.corps.position, def.portee, cibles);
      jets.push(jet);
      const cible = jet.personnage || (jet.objet && jet.objet.piece) || null;
      if (!cible) continue;
      const t = touches.get(cible) || { degats: 0, tete: false, point: jet.point };
      t.degats += degatsDUnJet(arme, jet.distance, jet.tete);
      t.tete = t.tete || jet.tete;
      touches.set(cible, t);
    }
    ctx.evenements.push({ type: 'tir', bot: this, arme, depart: oeil, jets });
    for (const [cible, t] of touches) {
      if (cible.corps) {
        // Entre bots, dégâts réduits (voir reglages.js → degatsEntreBots).
        if (cible instanceof Bot) t.degats *= REGLAGES.bots.degatsEntreBots;
        const r = cible.recevoir(t.degats, this, t.tete);
        ctx.evenements.push({ type: 'touche', bot: this, cible, degats: t.degats, tete: t.tete, point: t.point, resultat: r });
      } else {
        // Une pièce construite (la sienne, celle d'un autre bot ou du joueur).
        const p = this.corps.position;
        const dx = p.x - t.point.x, dz = p.z - t.point.z, l = Math.hypot(dx, dz) || 1;
        const casse = this.construction.endommager(cible, t.degats);
        ctx.evenements.push({ type: 'piece', bot: this, piece: cible, casse, degats: t.degats, point: t.point, versTireur: { x: dx / l, z: dz / l } });
      }
    }
    if (ctx.bruits) ctx.bruits.push(this);
  }

  /** S'abriter : un mur entre lui et son attaquant, puis il reste derrière un moment. */
  poserAbri(ctx) {
    this.veutAbri = false;
    this.allerA(null);
    const menace = this.attaquant || this.adversaire;
    if (!menace) return;
    const lacet = lacetVers(this.corps.position, menace.corps.position);
    const cible = this.construction.cible(this.corps.position, lacet, 'mur', this.corps.objetSousLesPieds);
    if (cible && cible.valide) {
      const piece = this.construction.poser(cible);
      ctx.evenements.push({ type: 'pose', bot: this, piece });
    }
    this.finAbri = REGLAGES.bots.combat.dureeAbri;
  }

  /**
   * Suit le chemin vers le but.
   * @returns {number|null} direction à prendre (lacet), ou null s'il est arrivé
   */
  suivreChemin(ctx, dt) {
    if (!this.but) return null;
    const p = this.corps.position;
    if (this.cheminAFaire) {
      if (ctx.jetonsChemin <= 0) return null; // il attend son tour (une image au plus)
      ctx.jetonsChemin--;
      this.cheminAFaire = false;
      this.chemin = this.carte.chemin(p, this.but);
      this.indice = 0;
      if (!this.chemin) {
        // Inaccessible : pour une fuite, on le note (le cerveau pensera
        // à la tour) ; sinon, on abandonne ce but.
        if (this.etat === 'fuir') this.refugeAccessible = false;
        this.but = null;
        this.attenteReflexion = 0;
        return null;
      }
    }
    if (!this.chemin) return null;
    // Raccourci : si le point suivant est visible en ligne droite, on saute
    // le point actuel (le chemin suit les cases « en escalier »).
    this.minuteurRaccourci -= dt;
    if (this.minuteurRaccourci <= 0) {
      this.minuteurRaccourci = 0.25;
      let sauts = 0;
      while (sauts < 4 && this.indice + 1 < this.chemin.length && this.carte.ligneLibre(p, this.chemin[this.indice + 1])) {
        this.indice++;
        sauts++;
      }
    }
    let point = this.chemin[this.indice];
    while (point && Math.hypot(point.x - p.x, point.z - p.z) < 0.6) point = this.chemin[++this.indice];
    if (!point) {
      this.chemin = null;
      return null;
    }
    // À la nage vers une rive plus haute : un bond pour s'y hisser.
    if (this.corps.nage) {
      const c = this.carte.caseEn(point.x, point.z);
      if (c >= 0 && this.carte.hauteurs[c] > p.y + 0.3) this.corps.demanderSaut();
    }
    return lacetVers(p, point);
  }

  /** Arrivé (ou presque) au but : ramasser, frapper, ou faire une pause. */
  agirAuBut(dt, ctx) {
    const p = this.corps.position;
    this.coup.attente = Math.max(0, this.coup.attente - dt);
    if (this.etat === 'ramasser' && this.cible) {
      const o = this.cible;
      if (Math.hypot(o.x - p.x, o.z - p.z) < REGLAGES.combat.porteeRamassage * 0.8 && Math.abs(o.y - p.y) < 2) this.ramasser(o, ctx);
      return;
    }
    if (this.etat === 'recolter' && this.cible) {
      if (this.prochDeCible()) {
        this.but = null;   // il s'arrête…
        this.chemin = null;
        this.lacet = lacetVers(p, this.cible); // … face à l'objet
        this.frapper(dt, ctx);
      }
      return;
    }
    // Explorer ou fuir : arrivé au but, il regarde un peu autour de lui.
    if (this.but && !this.chemin && !this.cheminAFaire) {
      this.but = null;
      this.pause = entre(REGLAGES.bots.pause, this.aleatoire);
      this.attenteReflexion = Math.min(this.attenteReflexion, this.pause);
    }
  }

  /** Vrai si l'objet à récolter est à portée de pioche. */
  prochDeCible() {
    const o = this.cible;
    if (!o) return false;
    const p = this.corps.position;
    const surface = o.rayon !== undefined
      ? Math.hypot(o.x - p.x, o.z - p.z) - o.rayon
      : distanceBoite(o, p.x, p.z).distance;
    return surface < REGLAGES.recolte.portee - 0.8 && p.y + 1.2 > o.base && p.y < o.sommet + 0.5;
  }

  /** Coups de pioche au même rythme que le joueur. */
  frapper(dt, ctx) {
    const r = REGLAGES.recolte;
    if (this.coup.impactDans < 0 && this.coup.attente === 0) {
      this.coup.attente = r.cadence;
      this.coup.impactDans = r.delaiImpact;
      ctx.evenements.push({ type: 'geste', bot: this });
    }
    if (this.coup.impactDans >= 0) {
      this.coup.impactDans -= dt;
      if (this.coup.impactDans < 0) {
        const o = this.cible;
        const p = this.corps.position;
        const d = Math.hypot(p.x - o.x, p.z - o.z) || 1;
        const rayon = o.rayon ?? 0;
        const point = { x: o.x + ((p.x - o.x) / d) * rayon, y: Math.min(Math.max(p.y + 1.2, o.base), o.sommet), z: o.z + ((p.z - o.z) / d) * rayon };
        const coup = this.recolte.frapper({ aPortee: true, objet: o, point });
        ctx.evenements.push({ ...coup, bot: this });
        if (coup.detruit) this.attenteReflexion = 0;
      }
    }
  }

  /** Ramasse un objet au sol. */
  ramasser(objet, ctx) {
    if (objet.genre === 'potion') {
      if (this.sante.ajouterBouclier(objet.quantite) === 0) return;
    } else if (objet.genre === 'arme') {
      this.arsenal.ramasserArme(objet.arme, 1); // jamais d'arme lâchée : il n'en prend que s'il a une place libre
    } else if (this.arsenal.ramasserMunitions(objet.munition, objet.quantite) === 0) {
      return;
    }
    ctx.butin.retirer(objet);
    ctx.evenements.push({ type: 'ramasse', bot: this, objet });
    this.cible = null;
    this.but = null;
    this.attenteReflexion = 0;
  }

  /**
   * Tour de rampes : il court droit devant et pose une rampe dès que la
   * case devant lui est libre (comme un joueur qui construit en courant).
   * @returns {boolean} vrai pour avancer
   */
  construireTour(ctx) {
    if (this.corps.nage) this.corps.demanderSaut();
    const cible = this.construction.cible(this.corps.position, this.lacetTour, 'rampe', this.corps.objetSousLesPieds);
    if (cible && cible.valide) {
      const piece = this.construction.poser(cible);
      ctx.evenements.push({ type: 'pose', bot: this, piece });
    }
    return this.materiaux >= 10 || Boolean(this.corps.objetSousLesPieds);
  }

  /**
   * Anti-blocage : chaque seconde, on vérifie qu'il a avancé. Sinon :
   * 1re fois il saute, 2e fois il recalcule son chemin, ensuite il change
   * de but.
   */
  surveillerBlocage(dt) {
    const v = this.verification;
    v.temps += dt;
    if (v.temps < 1) return;
    const p = this.corps.position;
    const deplacement = Math.hypot(p.x - v.x, p.z - v.z);
    const coince = this.enMouvement && !['tour', 'combattre'].includes(this.etat) && deplacement < 0.6;
    v.blocages = coince ? v.blocages + 1 : 0;
    if (v.blocages === 1) {
      this.corps.demanderSaut();
    } else if (v.blocages === 2 && this.but) {
      this.cheminAFaire = true;
    } else if (v.blocages >= 3) {
      this.but = null;
      this.chemin = null;
      this.cible = null;
      this.etat = 'explorer';
      this.attenteReflexion = 0;
      v.blocages = 0;
    }
    v.x = p.x;
    v.z = p.z;
    v.temps = 0;
  }
}
