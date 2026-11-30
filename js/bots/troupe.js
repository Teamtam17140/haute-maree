/**
 * troupe.js — L'ensemble des bots : création, placement au départ, et ce
 * qu'ils partagent (la carte, les « refuges » au sec, les jetons de calcul
 * de chemin).
 *
 * Rythme, chaque image :
 *   troupe.penser(dt, ctx)  → chaque bot décide (quelques fois par seconde) ;
 *   troupe.pas(dt, ctx)     → 120 fois par seconde, chaque bot avance, puis
 *                              les personnages qui se chevauchent sont écartés.
 *
 * Pour que le jeu reste fluide, UN SEUL calcul de chemin est autorisé par
 * image pour toute la troupe (« jeton ») : un bot qui doit attendre son tour
 * patiente une image (1/60 s), ce qui ne se voit pas.
 *
 * Combat : la troupe fournit à chaque bot la liste des « personnages »
 * (le joueur et les bots encore en jeu), fait entendre les tirs aux bots
 * proches, et gère les éliminations (le bot disparaît, ses armes et
 * munitions tombent au sol, un événement « elimination » est émis).
 */

import { REGLAGES } from '../reglages.js';
import { creerArme } from '../armes.js';
import { chevaucheObstacle } from '../collisions.js';
import { presDUneMaison } from '../monde/plan-ile.js';
import { EQUIPAGE } from './equipage.js';
import { Bot, tension } from './bot.js';

/** Écart entre deux points de la liste des « endroits » de l'île (m). */
const ECHANTILLON = 3;

/**
 * Relève des endroits praticables de l'île (un tous les 3 m), avec leur
 * hauteur. Servent de buts : refuges au sec, promenades.
 * @param {import('./navigation.js').CarteNavigation} carte
 * @returns {{x:number, z:number, h:number}[]}
 */
export function releverEndroits(carte) {
  const endroits = [];
  for (let j = 0; j < carte.cotes; j += ECHANTILLON) {
    for (let i = 0; i < carte.cotes; i += ECHANTILLON) {
      const c = j * carte.cotes + i;
      if (!carte.libre[c] || carte.hauteurs[c] < 0.3) continue;
      endroits.push({ ...carte.centre(c), h: carte.hauteurs[c] });
    }
  }
  return endroits;
}

/**
 * Choisit les points de départ des bots : sur la terre ferme, hors des
 * maisons, loin du joueur et loin les uns des autres.
 * @returns {{x:number, z:number}[]}
 */
export function placerBots(endroits, departJoueur, nombre, aleatoire) {
  const B = REGLAGES.bots;
  const choisis = [];
  // Si l'île est trop encombrée, on relâche peu à peu l'écart demandé.
  for (let ecart = B.ecartDepart; choisis.length < nombre && ecart > 2; ecart *= 0.7) {
    for (let essai = 0; essai < 400 && choisis.length < nombre; essai++) {
      const e = endroits[Math.floor(aleatoire() * endroits.length)];
      if (e.h < 1.5 || e.h > 18 || presDUneMaison(e.x, e.z, 1)) continue;
      if (Math.hypot(e.x - departJoueur.x, e.z - departJoueur.z) < B.distanceDepart) continue;
      if (choisis.some((c) => Math.hypot(c.x - e.x, c.z - e.z) < ecart)) continue;
      choisis.push({ x: e.x, z: e.z });
    }
  }
  return choisis;
}

/**
 * Écarte les personnages qui se chevauchent (bots et joueur ne se
 * traversent pas). Chacun recule de la moitié du chevauchement, sauf si
 * cela le pousserait dans un mur.
 * @param {import('../joueur.js').Joueur[]} corps
 */
export function separer(corps) {
  const { rayon, taille, hauteurMarche } = REGLAGES.joueur;
  const distanceMin = rayon * 2;
  for (let a = 0; a < corps.length; a++) {
    for (let b = a + 1; b < corps.length; b++) {
      const pa = corps[a].position, pb = corps[b].position;
      if (Math.abs(pa.y - pb.y) > taille) continue; // l'un est au-dessus de l'autre
      const dx = pb.x - pa.x, dz = pb.z - pa.z;
      const d = Math.hypot(dx, dz);
      if (d >= distanceMin) continue;
      const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
      const recul = (distanceMin - d) / 2;
      for (const [p, sens] of [[pa, -1], [pb, 1]]) {
        const x = p.x + nx * recul * sens, z = p.z + nz * recul * sens;
        if (!chevaucheObstacle(corps[0].monde, { x, y: p.y, z }, rayon, taille, hauteurMarche)) {
          p.x = x;
          p.z = z;
        }
      }
    }
  }
}

/**
 * Un bot éliminé laisse tomber ses armes et ses munitions autour de lui.
 * @param {import('./bot.js').Bot} bot
 * @param {{ajouter: (objet:object) => void}} butin
 */
export function lacherButin(bot, butin) {
  const p = bot.corps.position;
  // Au sol sous lui, ou au-dessus de l'eau s'il se noyait.
  const y = Math.max(p.y, bot.monde.terrain.hauteur(p.x, p.z));
  const objets = [];
  for (const n of [2, 3]) {
    const arme = bot.arsenal.armes[n];
    if (arme) objets.push({ genre: 'arme', arme: creerArme(arme.type, arme.rarete) });
  }
  for (const [munition, quantite] of Object.entries(bot.arsenal.munitions)) {
    if (quantite > 0) objets.push({ genre: 'munitions', munition, quantite });
  }
  objets.forEach((o, k) => {
    const angle = (k / Math.max(1, objets.length)) * Math.PI * 2;
    butin.ajouter({ ...o, x: p.x + Math.sin(angle) * 0.9, y, z: p.z + Math.cos(angle) * 0.9 });
  });
}

/**
 * Crée la troupe.
 * @param {object} p
 * @param {import('../collisions.js').Monde} p.monde
 * @param {import('./navigation.js').CarteNavigation} p.carte
 * @param {{x:number, z:number}} p.departJoueur
 * @param {() => number} p.aleatoire
 * @param {object} [p.chantier] - registre des constructions partagé avec le joueur
 * @param {number} [p.nombre]
 */
export function creerTroupe({ monde, carte, departJoueur, aleatoire, chantier, nombre = REGLAGES.bots.nombre }) {
  const endroits = releverEndroits(carte);
  // Les plus hauts d'abord : sert à trouver vite le sommet.
  const parHauteur = [...endroits].sort((a, b) => b.h - a.h);
  const departs = placerBots(endroits, departJoueur, Math.min(nombre, EQUIPAGE.length), aleatoire);
  const bots = departs.map((depart, n) => new Bot({ membre: EQUIPAGE[n], monde, carte, depart, aleatoire, chantier }));

  /** Vrai si un autre bot vise déjà un point à moins de 3 m de e. */
  function dejaPris(e, demandeur) {
    return bots.some((b) => b !== demandeur && b.but && Math.hypot(b.but.x - e.x, b.but.z - e.z) < 3);
  }

  /**
   * Refuge : un endroit au sec (plus haut que « seuil ») proche de p, ou
   * null s'il n'y en a plus.
   *
   * Sans « hasard », c'est simplement le plus proche (pour savoir s'il en
   * existe un). Avec, on tire au sort parmi ceux à peine plus loin que le
   * plus proche (12 m de plus au maximum), en évitant ceux qu'un autre bot
   * a déjà choisis : les bots d'un même coin ne s'entassent pas au même
   * endroit.
   * @param {{x:number, z:number}} p
   * @param {number} seuil - hauteur minimale (m)
   * @param {() => number} [hasard]
   * @param {object} [demandeur] - le bot qui demande
   */
  function refuge(p, seuil, hasard, demandeur) {
    let distanceMin = Infinity, plusProche = null;
    const candidats = [];
    for (const e of parHauteur) {
      if (e.h < seuil) break; // la liste est triée : les suivants sont plus bas
      const d = Math.hypot(e.x - p.x, e.z - p.z);
      if (d < distanceMin) { distanceMin = d; plusProche = e; }
      if (hasard) candidats.push({ e, d });
    }
    if (!hasard || !plusProche) return plusProche;
    const proches = candidats.filter((c) => c.d <= distanceMin + 12 && !dejaPris(c.e, demandeur));
    return proches.length ? proches[Math.floor(hasard() * proches.length)].e : plusProche;
  }

  /** Un des points les plus hauts de l'île (au hasard parmi les 20 premiers). */
  function pointLePlusHaut(p, hasard) {
    return parHauteur[Math.floor(hasard() * Math.min(20, parHauteur.length))];
  }

  /** Un endroit au hasard, plus haut que « seuil », à moins de 60 m de p. */
  function pointAuHasard(p, seuil, hasard, demandeur) {
    for (let essai = 0; essai < 40; essai++) {
      const e = endroits[Math.floor(hasard() * endroits.length)];
      if (e.h > seuil && Math.hypot(e.x - p.x, e.z - p.z) < 60 && !dejaPris(e, demandeur)) return e;
    }
    return refuge(p, seuil, hasard, demandeur);
  }

  const horloge = { temps: 0 }; // secondes de jeu écoulées (pour « ignorer un moment »)

  return {
    bots,

    /** Bots encore en jeu. */
    get vivants() {
      return bots.filter((b) => !b.elimine);
    },

    /**
     * Prépare le contexte partagé d'une image.
     * @param {object} maree - Maree.etat()
     * @param {object} butin - objets au sol (monde/butin.js)
     * @param {object} [options]
     * @param {object} [options.joueur] - le joueur vu comme un personnage
     *        (corps, nom, elimine, recevoir) ; absent dans certains tests
     * @param {'facile'|'normal'|'difficile'} [options.difficulte]
     */
    contexte(maree, butin, { joueur = null, difficulte = 'normal' } = {}) {
      const personnages = bots.filter((b) => !b.elimine);
      if (joueur && !joueur.elimine) personnages.unshift(joueur);
      // Rythme des éliminations (voir reglages.js → survivantsVises).
      const elimines = bots.length - personnages.filter((p) => p !== joueur).length;
      const quota = Math.floor(tension(maree) * (bots.length - REGLAGES.bots.survivantsVises));
      return {
        maree, butin, difficulte, personnages, evenements: [], bruits: [], jetonsChemin: 1,
        horloge: horloge.temps, quotaAtteint: elimines >= quota, refuge, pointLePlusHaut, pointAuHasard,
      };
    },

    /**
     * Un tir a retenti : les bots assez proches l'entendent.
     * @param {object} source - personnage qui a tiré
     */
    entendre(source) {
      const p = source.corps.position;
      for (const b of bots) {
        if (b.elimine || b === source) continue;
        const q = b.corps.position;
        if (Math.hypot(p.x - q.x, p.z - q.z) < REGLAGES.bots.combat.ouie) b.entendre(source);
      }
    },

    /**
     * Début de partie : chaque bot saute en parapluie vers un point de
     * l'île (loin du point choisi par le joueur et des autres bots).
     * @param {{x:number, z:number}} pointJoueur
     */
    sauter(pointJoueur) {
      const points = placerBots(endroits, pointJoueur, bots.length, aleatoire);
      bots.forEach((bot, n) => bot.sauter(points[n] || bot.corps.position));
    },

    /** Chaque bot réfléchit (s'il en a le temps). */
    penser(dt, ctx) {
      horloge.temps += dt;
      for (const bot of bots) bot.penser(dt, ctx);
    },

    /**
     * Un pas de calcul pour tous les bots.
     * @param {number} dt - 1/120 s
     * @param {object} ctx
     * @param {import('../joueur.js').Joueur} [joueur] - pour ne pas le traverser
     */
    pas(dt, ctx, joueur) {
      for (const bot of bots) bot.pas(dt, ctx);
      // Tirs entendus, puis éliminations survenues pendant ce pas.
      for (const tireur of ctx.bruits) this.entendre(tireur);
      ctx.bruits.length = 0;
      this.ramasserEliminations(ctx);
      const corps = bots.filter((b) => !b.elimine).map((b) => b.corps);
      separer(joueur ? [joueur, ...corps] : corps);
    },

    /**
     * Les bots éliminés depuis le dernier pas (par un tir, par l'eau, ou par
     * le joueur) : leurs armes et munitions tombent au sol, et un événement
     * « elimination » est émis (fumée, annonce).
     */
    ramasserEliminations(ctx) {
      for (const bot of bots) {
        if (!bot.elimine || bot.retire) continue;
        bot.retire = true;
        lacherButin(bot, ctx.butin);
        ctx.evenements.push({ type: 'elimination', victime: bot, auteur: bot.eliminePar });
      }
    },
  };
}
