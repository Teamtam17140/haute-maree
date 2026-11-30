/**
 * collisions.js — Empêcher le personnage (et la caméra) de traverser le
 * décor, et trouver ce que vise le joueur. Fait maison, sans moteur
 * physique, comme prévu dans CLAUDE.md.
 *
 * Le décor est fait de quatre sortes de formes :
 *  1. le terrain : on ne descend jamais sous sa hauteur ;
 *  2. des CYLINDRES verticaux (rochers, troncs d'arbres, tonneaux) ;
 *  3. des BOÎTES, éventuellement tournées (murs, sols et plafonds des
 *     maisons, coques d'épaves, murs et plateformes construits) ;
 *  4. des RAMPES construites : une dalle inclinée sur une case carrée.
 * Contre ces formes, on est repoussé hors du flanc, on peut se tenir sur
 * le dessus (et gravir une rampe), et on se cogne la tête au-dessous.
 *
 * Toutes les positions sont des objets simples { x, y, z } ; « y » est
 * l'altitude des PIEDS du personnage.
 *
 * RANGEMENT PAR ZONES (grille) : l'île compte des centaines d'obstacles.
 * Plutôt que de tous les examiner à chaque calcul (120 fois par seconde,
 * et bientôt pour chaque bot), on les range dans une grille de cases de
 * 8 m : on n'examine que ceux des cases voisines du personnage. C'est
 * comme chercher un livre au bon rayon d'une bibliothèque plutôt que dans
 * toute la bibliothèque. Les tests peuvent s'en passer : sans grille, on
 * parcourt simplement toutes les listes (même résultat, plus lent).
 */

import { borner } from './outils.js';

/**
 * @typedef {object} Cylindre
 * @property {number} x
 * @property {number} z
 * @property {number} rayon
 * @property {number} base - altitude du bas
 * @property {number} sommet - altitude du dessus
 * @property {string} [surface] - nature du dessus pour les bruits de pas
 * @property {object} [ressource] - présent si l'objet se récolte (voir recolte.js)
 */

/**
 * @typedef {object} Boite
 * @property {number} x - centre
 * @property {number} z
 * @property {number} demiX - demi-largeur (dans le repère de la boîte)
 * @property {number} demiZ - demi-profondeur
 * @property {number} cos - cosinus de la rotation (précalculé)
 * @property {number} sin - sinus de la rotation
 * @property {number} base
 * @property {number} sommet
 * @property {string} [surface]
 * @property {object} [ressource]
 */

/**
 * @typedef {object} Rampe - dalle inclinée sur une case carrée ; elle
 *   monte vers l'axe +z de son repère (« l'amont »)
 * @property {number} x - centre de la case
 * @property {number} z
 * @property {number} demi - demi-côté de la case
 * @property {number} cos - cosinus de la rotation
 * @property {number} sin - sinus de la rotation
 * @property {number} base - altitude du bas de la pente
 * @property {number} hauteur - dénivelé total (m)
 * @property {string} [surface]
 */

/**
 * @typedef {object} Monde
 * @property {import('./monde/ile.js').Terrain} terrain
 * @property {Cylindre[]} cylindres
 * @property {Boite[]} boites
 * @property {Rampe[]} rampes
 * @property {number} niveauMer
 * @property {GrilleObstacles} [grille] - rangement par zones (voir indexerMonde)
 * @property {(objet:object) => void} [surModification] - appelée quand un
 *           obstacle est ajouté ou retiré (la carte des bots se met à jour)
 */

/**
 * @typedef {object} GrilleObstacles
 * @property {Map<number, Cylindre[]>} cylindres - case → obstacles qui la touchent
 * @property {Map<number, Boite[]>} boites
 * @property {Map<number, Rampe[]>} rampes
 */

/** Côté d'une case de la grille de rangement (m). */
const TAILLE_CASE = 8;

/** Genres d'obstacles (noms des listes du monde). */
const GENRES = ['cylindres', 'boites', 'rampes'];

/**
 * Rayon de l'emprise au sol d'un obstacle (cercle qui le contient, vu de
 * dessus). Les cylindres sont comptés 10 % plus larges : la caméra garde
 * cette marge (voir pointDansDecor).
 */
function emprise(objet, genre) {
  if (genre === 'cylindres') return objet.rayon * 1.1;
  return Math.hypot(objet.demiX, objet.demiZ);
}

/**
 * Numéro d'une case (colonne i, ligne j) : un simple nombre, plus rapide
 * à retrouver qu'un texte. Valable pour |i|, |j| < 500 (4 km : large).
 */
const numeroCase = (i, j) => i * 1000 + j;

/**
 * Appelle « action » pour chaque case de la grille touchée par le carré
 * de centre (x, z) et de demi-côté r.
 */
function pourChaqueCase(x, z, r, action) {
  const i0 = Math.floor((x - r) / TAILLE_CASE), i1 = Math.floor((x + r) / TAILLE_CASE);
  const j0 = Math.floor((z - r) / TAILLE_CASE), j1 = Math.floor((z + r) / TAILLE_CASE);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) action(numeroCase(i, j));
  }
}

/** Range un obstacle dans les cases de la grille que couvre son emprise. */
function inscrire(grille, genre, objet) {
  const cases = grille[genre];
  pourChaqueCase(objet.x, objet.z, emprise(objet, genre), (cle) => {
    if (!cases.has(cle)) cases.set(cle, []);
    cases.get(cle).push(objet);
  });
}

/** Retire un obstacle des cases de la grille. */
function desinscrire(grille, genre, objet) {
  const cases = grille[genre];
  pourChaqueCase(objet.x, objet.z, emprise(objet, genre), (cle) => {
    const liste = cases.get(cle);
    const i = liste ? liste.indexOf(objet) : -1;
    if (i >= 0) liste.splice(i, 1);
  });
}

/**
 * Crée la grille de rangement du monde à partir de ses listes. Ensuite,
 * ajouter ou retirer un obstacle doit passer par ajouterObstacle() et
 * retirerObstacle(), qui tiennent les listes et la grille à jour.
 * @param {Monde} monde
 */
export function indexerMonde(monde) {
  monde.grille = { cylindres: new Map(), boites: new Map(), rampes: new Map() };
  for (const genre of GENRES) {
    for (const objet of monde[genre]) inscrire(monde.grille, genre, objet);
  }
}

/**
 * Ajoute un obstacle au monde (pièce construite, mannequin qui réapparaît).
 * @param {Monde} monde
 * @param {Cylindre|Boite|Rampe} objet
 * @param {'cylindres'|'boites'|'rampes'} genre
 */
export function ajouterObstacle(monde, objet, genre) {
  monde[genre].push(objet);
  if (monde.grille) inscrire(monde.grille, genre, objet);
  // Prévient qui veut le savoir (la carte de navigation des bots).
  if (monde.surModification) monde.surModification(objet);
}

/** Liste vide partagée (à ne jamais remplir). */
const AUCUN = Object.freeze([]);
/** Réservoirs réutilisés par proches() : aucune création d'objet par appel. */
const _trouves = { cylindres: [], boites: [], rampes: [] };
const _dejaVu = new Set();

/**
 * Les obstacles d'un genre qui peuvent toucher le carré de centre (x, z)
 * et de demi-côté « portee ». Sans grille : la liste complète.
 *
 * Attention : le tableau renvoyé peut être réutilisé (ou être celui de la
 * grille) : il faut le parcourir sans le modifier, et avant de redemander.
 * @param {Monde} monde
 * @param {'cylindres'|'boites'|'rampes'} genre
 * @returns {Array<Cylindre|Boite|Rampe>}
 */
export function proches(monde, genre, x, z, portee) {
  if (!monde.grille) return monde[genre];
  const cases = monde.grille[genre];
  const i0 = Math.floor((x - portee) / TAILLE_CASE), i1 = Math.floor((x + portee) / TAILLE_CASE);
  const j0 = Math.floor((z - portee) / TAILLE_CASE), j1 = Math.floor((z + portee) / TAILLE_CASE);
  // Cas le plus fréquent : une seule case → sa liste telle quelle.
  if (i0 === i1 && j0 === j1) return cases.get(numeroCase(i0, j0)) || AUCUN;
  const trouves = _trouves[genre];
  trouves.length = 0;
  _dejaVu.clear();
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      const liste = cases.get(numeroCase(i, j));
      if (!liste) continue;
      for (const objet of liste) {
        // Un grand obstacle peut toucher plusieurs cases : on ne le compte qu'une fois.
        if (_dejaVu.has(objet)) continue;
        _dejaVu.add(objet);
        trouves.push(objet);
      }
    }
  }
  return trouves;
}

/** Épaisseur de la dalle d'une rampe pour les collisions (m). */
const EPAISSEUR_RAMPE = 0.35;

/**
 * Crée une rampe de collision.
 * @param {object} p
 * @param {number} p.x - centre de la case
 * @param {number} p.z
 * @param {number} p.cote - côté de la case (m)
 * @param {number} p.angle - orientation : la rampe monte vers (sin angle, cos angle)
 * @param {number} p.base - altitude du bas
 * @param {number} p.hauteur - dénivelé
 * @returns {Rampe}
 */
export function creerRampe({ x, z, cote, angle, base, hauteur, ...reste }) {
  return {
    ...reste, x, z, base, hauteur, angle, demi: cote / 2, cos: Math.cos(angle), sin: Math.sin(angle),
    // Une rampe se comporte comme une boîte pour trouver le point le plus proche.
    demiX: cote / 2, demiZ: cote / 2, sommet: base + hauteur,
  };
}

/**
 * Hauteur de la surface d'une rampe à l'aplomb de (x, z), et distance
 * horizontale à sa case (0 si on est au-dessus). Au-delà des bords, on
 * prend la hauteur du bord le plus proche.
 * @param {Rampe} r
 * @returns {{hauteur:number, distance:number}}
 */
export function surfaceRampe(r, x, z) {
  const p = procheBoite(r, x, z);
  const t = (p.qz + r.demi) / (2 * r.demi); // 0 en bas de la pente, 1 en haut
  return { hauteur: r.base + t * r.hauteur, distance: p.distance };
}

/**
 * La dalle d'une rampe, à l'aplomb du personnage, vue comme un obstacle
 * horizontal de « base » à « sommet » : sert aux murs et aux plafonds.
 */
function dalleRampe(r, x, z) {
  const s = surfaceRampe(r, x, z);
  return { base: s.hauteur - EPAISSEUR_RAMPE, sommet: s.hauteur, distance: s.distance };
}

/**
 * Crée une boîte de collision.
 * @param {object} p
 * @param {number} p.x - centre
 * @param {number} p.z
 * @param {number} p.largeur - taille selon l'axe x de la boîte (m)
 * @param {number} p.profondeur - taille selon l'axe z de la boîte (m)
 * @param {number} [p.angle] - rotation autour de la verticale (radians)
 * @param {number} p.base - altitude du bas
 * @param {number} p.sommet - altitude du haut
 * @returns {Boite}
 */
export function creerBoite({ x, z, largeur, profondeur, angle = 0, base, sommet, ...reste }) {
  return {
    ...reste, x, z, base, sommet, angle,
    demiX: largeur / 2, demiZ: profondeur / 2,
    cos: Math.cos(angle), sin: Math.sin(angle),
  };
}

/**
 * Point le plus proche d'une boîte (vue de dessus), dans le repère de la
 * boîte. Renvoie aussi la position locale du point testé.
 * @param {Boite} b
 */
function procheBoite(b, x, z) {
  const dx = x - b.x;
  const dz = z - b.z;
  const lx = dx * b.cos - dz * b.sin; // position dans le repère de la boîte
  const lz = dx * b.sin + dz * b.cos;
  const qx = borner(lx, -b.demiX, b.demiX);
  const qz = borner(lz, -b.demiZ, b.demiZ);
  return { lx, lz, qx, qz, distance: Math.hypot(lx - qx, lz - qz) };
}

/**
 * Distance horizontale d'un point à une boîte, et point de la boîte le
 * plus proche (repère du monde).
 * @param {Boite} b
 * @returns {{distance:number, x:number, z:number}}
 */
export function distanceBoite(b, x, z) {
  const p = procheBoite(b, x, z);
  return { distance: p.distance, ...versMonde(b, p.qx, p.qz) };
}

/** Convertit un point du repère d'une boîte vers le repère du monde. */
function versMonde(b, lx, lz) {
  return { x: b.x + lx * b.cos + lz * b.sin, z: b.z - lx * b.sin + lz * b.cos };
}

/**
 * Hauteur du sol sous le personnage : le terrain, ou le dessus d'un objet
 * s'il se trouve dessus (ou s'il peut y monter d'une simple enjambée).
 *
 * @param {Monde} monde
 * @param {number} x
 * @param {number} z
 * @param {number} piedsY - altitude actuelle des pieds
 * @param {number} rayon - rayon du personnage
 * @param {number} marche - hauteur franchissable sans sauter
 * @returns {{hauteur:number, objet: Cylindre|Boite|null}}
 */
export function solSous(monde, x, z, piedsY, rayon, marche) {
  let hauteur = monde.terrain.hauteur(x, z);
  let objet = null;
  for (const c of proches(monde, 'cylindres', x, z, rayon)) {
    const dx = x - c.x;
    const dz = z - c.z;
    const portee = c.rayon + rayon * 0.5; // on tient debout même sur le bord
    if (dx * dx + dz * dz > portee * portee) continue;
    if (c.sommet <= piedsY + marche && c.sommet > hauteur) { hauteur = c.sommet; objet = c; }
  }
  for (const b of proches(monde, 'boites', x, z, rayon)) {
    if (b.sommet > piedsY + marche || b.sommet <= hauteur) continue;
    if (procheBoite(b, x, z).distance < rayon * 0.5) { hauteur = b.sommet; objet = b; }
  }
  for (const r of proches(monde, 'rampes', x, z, rayon)) {
    const s = surfaceRampe(r, x, z);
    if (s.distance >= rayon * 0.5 || s.hauteur > piedsY + marche || s.hauteur <= hauteur) continue;
    hauteur = s.hauteur;
    objet = r;
  }
  return { hauteur, objet };
}

/**
 * Plafond au-dessus de la tête : la plus basse des boîtes situées au-dessus
 * du personnage. Sert à se cogner la tête en sautant sous un plafond.
 *
 * @param {Monde} monde
 * @param {number} x
 * @param {number} z
 * @param {number} teteY - altitude du haut de la tête AVANT le mouvement
 * @param {number} rayon
 * @returns {number} altitude du plafond (Infinity s'il n'y en a pas)
 */
export function plafondAuDessus(monde, x, z, teteY, rayon) {
  let plafond = Infinity;
  for (const b of proches(monde, 'boites', x, z, rayon)) {
    if (b.base < teteY - 0.01 || b.base >= plafond) continue;
    // Même seuil que pour les murs : tout ce qui touche la tête l'arrête.
    if (procheBoite(b, x, z).distance < rayon) plafond = b.base;
  }
  for (const r of proches(monde, 'rampes', x, z, rayon)) {
    const d = dalleRampe(r, x, z);
    if (d.distance < rayon && d.base >= teteY - 0.01 && d.base < plafond) plafond = d.base;
  }
  return plafond;
}

/**
 * Vrai si le personnage chevauche encore un obstacle à hauteur du corps
 * (par exemple coincé dans un interstice trop étroit entre deux objets).
 * @param {Monde} monde
 * @param {{x:number,y:number,z:number}} position
 * @param {number} rayon
 * @param {number} taille
 * @param {number} marche
 */
export function chevaucheObstacle(monde, position, rayon, taille, marche) {
  const aHauteurDuCorps = (o) => position.y < o.sommet - marche && position.y + taille > o.base;
  const marge = 0.01; // tolérance : un frôlement n'est pas un chevauchement
  const { x, z } = position;
  for (const c of proches(monde, 'cylindres', x, z, rayon)) {
    if (!aHauteurDuCorps(c)) continue;
    if (Math.hypot(position.x - c.x, position.z - c.z) < c.rayon + rayon - marge) return true;
  }
  for (const b of proches(monde, 'boites', x, z, rayon)) {
    if (aHauteurDuCorps(b) && procheBoite(b, position.x, position.z).distance < rayon - marge) return true;
  }
  for (const r of proches(monde, 'rampes', x, z, rayon)) {
    const d = dalleRampe(r, position.x, position.z);
    if (aHauteurDuCorps(d) && d.distance < rayon - marge) return true;
  }
  return false;
}

/** Retire de « vitesse » la part dirigée vers l'obstacle (normale nx, nz). */
function annulerVitesseVers(vitesse, nx, nz) {
  const versObstacle = vitesse.x * nx + vitesse.z * nz;
  if (versObstacle < 0) {
    vitesse.x -= versObstacle * nx;
    vitesse.z -= versObstacle * nz;
  }
}

/**
 * Repousse le personnage hors du flanc des cylindres et des boîtes.
 * Modifie « position » et annule la partie de la vitesse qui fonce dans
 * l'obstacle (on glisse le long, au lieu de rester collé).
 *
 * @param {Monde} monde
 * @param {{x:number,y:number,z:number}} position - modifiée sur place
 * @param {{x:number,y:number,z:number}} vitesse - modifiée sur place
 * @param {number} rayon - rayon du personnage
 * @param {number} taille - hauteur du personnage
 * @param {number} marche - hauteur franchissable sans sauter
 * @returns {boolean} vrai si un obstacle a été touché
 */
export function repousserDesObstacles(monde, position, vitesse, rayon, taille, marche) {
  let touche = false;
  /** Vrai si l'obstacle est à hauteur du corps (ni sous les pieds, ni au-dessus de la tête). */
  const aHauteurDuCorps = (o) => position.y < o.sommet - marche && position.y + taille > o.base;

  // Deux passes : dans un coin (deux murs qui se touchent), la première
  // correction peut pousser dans l'autre mur ; la seconde règle ce cas.
  // Candidats cherchés une seule fois, avec 1 m de marge : la position bouge
  // un peu pendant les corrections. (Copies : proches() réutilise ses tableaux.)
  const cylindres = [...proches(monde, 'cylindres', position.x, position.z, rayon + 1)];
  const boites = [...proches(monde, 'boites', position.x, position.z, rayon + 1)];
  for (let passe = 0; passe < 2; passe++) {
    for (const c of cylindres) {
      if (!aHauteurDuCorps(c)) continue;
      const dx = position.x - c.x;
      const dz = position.z - c.z;
      const distMin = c.rayon + rayon;
      const dist2 = dx * dx + dz * dz;
      if (dist2 >= distMin * distMin) continue;
      const dist = Math.sqrt(dist2);
      const nx = dist > 1e-6 ? dx / dist : 1;
      const nz = dist > 1e-6 ? dz / dist : 0;
      position.x = c.x + nx * distMin;
      position.z = c.z + nz * distMin;
      annulerVitesseVers(vitesse, nx, nz);
      touche = true;
    }

    // (Les rampes ne sont pas ici : leur dalle est large, « repousser vers le
    // bord le plus proche » ferait sauter le personnage d'un mètre. Elles
    // l'arrêtent simplement : voir chevaucheObstacle() et joueur.js.)
    for (const b of boites) {
      if (!aHauteurDuCorps(b)) continue;
      const p = procheBoite(b, position.x, position.z);
      if (p.distance >= rayon) continue;
      let lx, lz, nlx, nlz; // nouvelle position et direction de sortie (repère de la boîte)
      if (p.distance > 1e-6) {
        nlx = (p.lx - p.qx) / p.distance;
        nlz = (p.lz - p.qz) / p.distance;
        lx = p.qx + nlx * rayon;
        lz = p.qz + nlz * rayon;
      } else if (b.demiX - Math.abs(p.lx) < b.demiZ - Math.abs(p.lz)) {
        // Centre à l'intérieur de la boîte : on sort par le côté le plus proche.
        nlx = Math.sign(p.lx) || 1; nlz = 0;
        lx = nlx * (b.demiX + rayon); lz = p.lz;
      } else {
        nlx = 0; nlz = Math.sign(p.lz) || 1;
        lx = p.lx; lz = nlz * (b.demiZ + rayon);
      }
      const sortie = versMonde(b, lx, lz);
      position.x = sortie.x;
      position.z = sortie.z;
      // Direction de sortie dans le repère du monde.
      annulerVitesseVers(vitesse, nlx * b.cos + nlz * b.sin, -nlx * b.sin + nlz * b.cos);
      touche = true;
    }
  }
  return touche;
}

/**
 * Vrai si le point (x, y, z) est à l'intérieur du décor (sous le sol, dans
 * un cylindre ou une boîte), avec une marge de sécurité. Sert à la caméra.
 *
 * @param {Monde} monde
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} marge - distance à garder avec le décor (m)
 */
export function pointDansDecor(monde, x, y, z, marge) {
  if (y < monde.terrain.hauteur(x, z) + marge) return true;
  for (const c of proches(monde, 'cylindres', x, z, marge)) {
    if (y > c.sommet + marge || y < c.base) continue;
    const portee = c.rayon * 1.1 + marge; // le dessin déborde un peu du cylindre
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz < portee * portee) return true;
  }
  for (const b of proches(monde, 'boites', x, z, marge)) {
    if (y > b.sommet + marge || y < b.base - marge) continue;
    if (procheBoite(b, x, z).distance < marge) return true;
  }
  for (const r of proches(monde, 'rampes', x, z, marge)) {
    const d = dalleRampe(r, x, z);
    if (d.distance < marge && y <= d.sommet + marge && y >= d.base - marge) return true;
  }
  return false;
}

/**
 * Lance un rayon (comme un laser) et renvoie le premier obstacle touché :
 * c'est ainsi qu'on sait ce que vise le viseur.
 *
 * @param {Monde} monde
 * @param {{x:number,y:number,z:number}} origine
 * @param {{x:number,y:number,z:number}} direction - de longueur 1
 * @param {number} distanceMax
 * @returns {null | {distance:number, objet: Cylindre|Boite, point:{x:number,y:number,z:number}}}
 */
export function lancerRayon(monde, origine, direction, distanceMax) {
  let meilleur = distanceMax;
  let objet = null;
  for (const c of monde.cylindres) {
    const t = rayonCylindre(c, origine, direction);
    if (t !== null && t < meilleur) { meilleur = t; objet = c; }
  }
  for (const b of monde.boites) {
    const t = rayonBoite(b, origine, direction);
    if (t !== null && t < meilleur) { meilleur = t; objet = b; }
  }
  for (const r of monde.rampes) {
    const t = rayonRampe(r, origine, direction);
    if (t !== null && t < meilleur) { meilleur = t; objet = r; }
  }
  if (!objet) return null;
  return {
    distance: meilleur,
    objet,
    point: {
      x: origine.x + direction.x * meilleur,
      y: origine.y + direction.y * meilleur,
      z: origine.z + direction.z * meilleur,
    },
  };
}

/**
 * Distance à laquelle un rayon traverse la surface inclinée d'une rampe
 * (dans les limites de sa case), ou null.
 */
function rayonRampe(r, o, d) {
  // Rayon exprimé dans le repère de la rampe (l'axe z monte la pente).
  const dx = o.x - r.x;
  const dz = o.z - r.z;
  const ox = dx * r.cos - dz * r.sin, oz = dx * r.sin + dz * r.cos;
  const sx = d.x * r.cos - d.z * r.sin, sz = d.x * r.sin + d.z * r.cos;
  // Surface : y = base + (z + demi) × pente. On cherche t tel que le rayon y soit.
  const pente = r.hauteur / (2 * r.demi);
  const denominateur = d.y - pente * sz;
  if (Math.abs(denominateur) < 1e-9) return null; // rayon parallèle à la pente
  const t = (r.base + pente * (oz + r.demi) - o.y) / denominateur;
  if (t < 0) return null;
  const x = ox + sx * t, z = oz + sz * t;
  return Math.abs(x) <= r.demi && Math.abs(z) <= r.demi ? t : null;
}

/**
 * Distance à laquelle un rayon touche le terrain (une colline entre le
 * tireur et sa cible), ou null s'il ne le touche pas avant distanceMax.
 * On avance par petits bonds, puis on affine par dichotomie (on coupe
 * l'intervalle en deux, plusieurs fois, pour trouver le point exact).
 *
 * @param {import('./monde/ile.js').Terrain} terrain
 * @param {{x:number,y:number,z:number}} o - origine
 * @param {{x:number,y:number,z:number}} d - direction (longueur 1)
 * @param {number} distanceMax
 */
export function rayonTerrain(terrain, o, d, distanceMax) {
  const dessous = (t) => o.y + d.y * t < terrain.hauteur(o.x + d.x * t, o.z + d.z * t);
  const bond = 0.75;
  for (let t = bond; t <= distanceMax + bond; t += bond) {
    const tt = Math.min(t, distanceMax);
    if (!dessous(tt)) continue;
    let avant = tt - bond, apres = tt;
    for (let n = 0; n < 10; n++) {
      const milieu = (avant + apres) / 2;
      if (dessous(milieu)) apres = milieu; else avant = milieu;
    }
    return Math.max(0, avant);
  }
  return null;
}

/**
 * Distance à laquelle un rayon entre dans un cylindre vertical (flanc ou
 * dessus), ou null s'il le manque.
 */
export function rayonCylindre(c, o, d) {
  const ox = o.x - c.x;
  const oz = o.z - c.z;
  let meilleur = null;
  // Flanc : équation du second degré (intersection droite / cercle).
  const a = d.x * d.x + d.z * d.z;
  if (a > 1e-9) {
    const b = 2 * (ox * d.x + oz * d.z);
    const cc = ox * ox + oz * oz - c.rayon * c.rayon;
    const discriminant = b * b - 4 * a * cc;
    if (discriminant >= 0) {
      const t = (-b - Math.sqrt(discriminant)) / (2 * a);
      const y = o.y + d.y * t;
      if (t >= 0 && y >= c.base && y <= c.sommet) meilleur = t;
    }
  }
  // Dessus : le rayon descend et traverse le disque du sommet.
  if (d.y < -1e-9) {
    const t = (c.sommet - o.y) / d.y;
    if (t >= 0 && (meilleur === null || t < meilleur)) {
      const x = ox + d.x * t;
      const z = oz + d.z * t;
      if (x * x + z * z <= c.rayon * c.rayon) meilleur = t;
    }
  }
  return meilleur;
}

/**
 * Distance à laquelle un rayon entre dans une boîte tournée, ou null.
 * Méthode des « tranches » : on calcule quand le rayon entre et sort de
 * chaque paire de faces opposées ; il touche la boîte si ces intervalles
 * se chevauchent.
 */
function rayonBoite(b, o, d) {
  // Rayon exprimé dans le repère de la boîte.
  const dx = o.x - b.x;
  const dz = o.z - b.z;
  const origine = [dx * b.cos - dz * b.sin, o.y, dx * b.sin + dz * b.cos];
  const sens = [d.x * b.cos - d.z * b.sin, d.y, d.x * b.sin + d.z * b.cos];
  const mini = [-b.demiX, b.base, -b.demiZ];
  const maxi = [b.demiX, b.sommet, b.demiZ];
  let entree = 0;
  let sortie = Infinity;
  for (let axe = 0; axe < 3; axe++) {
    if (Math.abs(sens[axe]) < 1e-9) {
      if (origine[axe] < mini[axe] || origine[axe] > maxi[axe]) return null; // parallèle et dehors
      continue;
    }
    let t1 = (mini[axe] - origine[axe]) / sens[axe];
    let t2 = (maxi[axe] - origine[axe]) / sens[axe];
    if (t1 > t2) [t1, t2] = [t2, t1];
    entree = Math.max(entree, t1);
    sortie = Math.min(sortie, t2);
    if (entree > sortie) return null;
  }
  return entree;
}

/**
 * Retire un obstacle du monde (objet récolté jusqu'au bout, pièce cassée,
 * mannequin éliminé), de sa liste et de la grille de rangement.
 * @param {Monde} monde
 * @param {Cylindre|Boite|Rampe} objet
 */
export function retirerObstacle(monde, objet) {
  for (const genre of GENRES) {
    const liste = monde[genre];
    const i = liste.indexOf(objet);
    if (i < 0) continue;
    liste.splice(i, 1);
    if (monde.grille) desinscrire(monde.grille, genre, objet);
    if (monde.surModification) monde.surModification(objet);
  }
}
