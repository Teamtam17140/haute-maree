/**
 * modele-bot.js — L'apparence des bots et leur nom au-dessus de la tête.
 *
 * Même silhouette arrondie que le personnage du joueur (pour que tout le
 * monde ait l'air de venir du même jeu), mais chaque bot a sa veste, son
 * pantalon, sa couleur de peau et son couvre-chef (voir bots/equipage.js).
 *
 * Pour rester fluide avec dix bots, chaque bot n'est fait que de 5 formes
 * (buste + tête + chapeau, deux jambes, deux bras), chacune fusionnée en
 * un seul bloc coloré, toutes avec le MÊME matériau : 5 dessins par bot au
 * lieu d'une quarantaine pour le joueur. Les animations sont exactement
 * celles du joueur (voir joueur-modele.js → animerSilhouette).
 */

import * as THREE from 'three';
import { REGLAGES } from '../reglages.js';
import { fusionner, materiauLisse } from './geometrie.js';
import { creerModeleArme } from './modeles-armes.js';
import { nouvelleAnimation, animerSilhouette, animerPioche, animerArme } from '../joueur-modele.js';
import { creerParapluie } from './parapluie.js';

/** Matériau commun à tous les bots (les couleurs sont dans les formes). */
const MATERIAU = materiauLisse();
const HANCHE = 0.78;

/** Couvre-chef, posé sur le haut de la tête (repère de la tête). */
function chapeau(type, couleur) {
  const fonce = new THREE.Color(couleur).multiplyScalar(0.7);
  const calotte = (rayon, aplati) => ({
    forme: new THREE.SphereGeometry(rayon, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    couleur, echelle: [1, aplati, 1], position: [0, 0.06, 0],
  });
  if (type === 'casquette') {
    return [
      calotte(0.285, 0.85),
      // Visière : disque aplati qui dépasse devant (l'avant est -z).
      { forme: new THREE.CylinderGeometry(0.2, 0.2, 0.03, 16), couleur: fonce, echelle: [1, 1, 0.75], position: [0, 0.07, -0.27] },
      { forme: new THREE.SphereGeometry(0.035, 8, 6), couleur: fonce, position: [0, 0.3, 0] },
    ];
  }
  if (type === 'bonnet') {
    return [
      calotte(0.29, 1.15),
      { forme: new THREE.CylinderGeometry(0.3, 0.3, 0.1, 16), couleur: fonce, position: [0, 0.08, 0] }, // revers
      { forme: new THREE.SphereGeometry(0.08, 10, 8), couleur: '#ffffff', position: [0, 0.4, 0] },     // pompon
    ];
  }
  if (type === 'bandana') {
    return [
      calotte(0.282, 0.8),
      // Nœud à l'arrière et ses deux pans.
      { forme: new THREE.SphereGeometry(0.06, 10, 8), couleur, position: [0, 0.07, 0.28] },
      { forme: new THREE.SphereGeometry(1, 8, 6), couleur, echelle: [0.04, 0.1, 0.03], position: [0.05, -0.04, 0.3], rotation: [0, 0, 0.4] },
      { forme: new THREE.SphereGeometry(1, 8, 6), couleur, echelle: [0.04, 0.1, 0.03], position: [-0.05, -0.04, 0.3], rotation: [0, 0, -0.4] },
    ];
  }
  // Tricorne : large bord à trois pointes arrondies, relevé, et calotte.
  return [
    { forme: new THREE.CylinderGeometry(0.48, 0.44, 0.1, 3), couleur, position: [0, 0.14, 0.02], rotation: [0, Math.PI, 0], echelle: [1, 1, 1] },
    calotte(0.27, 1),
    { forme: new THREE.TorusGeometry(0.27, 0.025, 6, 20), couleur: '#d9b44a', position: [0, 0.1, 0], rotation: [Math.PI / 2, 0, 0] },
  ];
}

/**
 * Fabrique les formes d'un bot.
 * @param {import('../bots/equipage.js').Membre} m
 */
function formes(m) {
  const profil = [[0, 0], [0.3, 0.0], [0.34, 0.1], [0.34, 0.32], [0.31, 0.5], [0.24, 0.62], [0.13, 0.68], [0, 0.69]]
    .map(([x, y]) => new THREE.Vector2(x, y));
  const tete = HANCHE + 0.86;
  const visage = [];
  for (const cote of [-1, 1]) {
    visage.push(
      { forme: new THREE.SphereGeometry(1, 10, 8), couleur: '#ffffff', echelle: [0.062, 0.078, 0.035], position: [cote * 0.095, tete + 0.03, -0.235] },
      { forme: new THREE.SphereGeometry(0.036, 8, 6), couleur: '#1d2633', position: [cote * 0.093, tete + 0.025, -0.262] },
      { forme: new THREE.SphereGeometry(0.06, 8, 6), couleur: m.peau, echelle: [0.6, 1, 0.9], position: [cote * 0.265, tete - 0.01, 0] },
    );
  }
  const corps = fusionner([
    { forme: new THREE.LatheGeometry(profil, 16), couleur: m.veste, position: [0, HANCHE - 0.04, 0] },
    { forme: new THREE.CylinderGeometry(0.315, 0.315, 0.07, 16), couleur: m.pantalon, position: [0, HANCHE + 0.02, 0] },
    { forme: new THREE.SphereGeometry(0.27, 18, 14), couleur: m.peau, echelle: [1, 0.96, 0.98], position: [0, tete, 0] },
    { forme: new THREE.SphereGeometry(0.04, 8, 6), couleur: m.peau, position: [0, tete - 0.04, -0.27] }, // nez
    ...visage,
    ...chapeau(m.chapeau, m.couleurChapeau).map((c) => ({ ...c, position: [c.position[0], c.position[1] + tete + 0.1, c.position[2]] })),
  ]);
  // Jambe (repère de la hanche : elle pend vers le bas), chaussure au bout.
  const jambe = fusionner([
    { forme: new THREE.CapsuleGeometry(0.105, 0.68 - 0.21, 4, 10), couleur: m.pantalon, position: [0, -0.34, 0] },
    { forme: new THREE.SphereGeometry(1, 12, 8), couleur: '#3b2a24', echelle: [0.12, 0.075, 0.19], position: [0, -0.68, -0.05] },
  ]);
  // Bras (repère de l'épaule), main au bout.
  const bras = fusionner([
    { forme: new THREE.CapsuleGeometry(0.075, 0.5 - 0.15, 4, 10), couleur: m.veste, position: [0, -0.25, 0] },
    { forme: new THREE.SphereGeometry(0.088, 10, 8), couleur: m.peau, position: [0, -0.55, 0] },
  ]);
  return { corps, jambe, bras };
}

/** Pioche simplifiée (manche et fer), commune à tous les bots. */
const FORME_PIOCHE = fusionner([
  { forme: new THREE.CylinderGeometry(0.03, 0.036, 0.95, 8), couleur: '#3b2a24', position: [0, 0.3, 0] },
  { forme: new THREE.CylinderGeometry(0.045, 0.045, 0.6, 8), couleur: '#aab4be', position: [0, 0.76, 0], rotation: [Math.PI / 2, 0, 0] },
]);

/**
 * Étiquette du nom (texte dessiné par le code dans une petite image).
 * @param {string} nom
 * @param {string} couleur - rappel de la couleur de la veste
 */
function etiquette(nom, couleur) {
  const toile = document.createElement('canvas');
  toile.width = 512;
  toile.height = 96;
  const c = toile.getContext('2d');
  c.font = '700 44px system-ui, "Segoe UI", sans-serif';
  const largeur = Math.min(500, c.measureText(nom).width + 56);
  const x0 = (512 - largeur) / 2;
  c.fillStyle = 'rgba(11, 61, 92, 0.78)';
  c.beginPath();
  c.roundRect(x0, 14, largeur, 68, 34);
  c.fill();
  c.fillStyle = couleur; // pastille de la couleur du bot
  c.beginPath();
  c.arc(x0 + 30, 48, 11, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = '#ffffff';
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillText(nom, x0 + 48, 50);
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
  sprite.scale.set(2.4, 0.45, 1);
  sprite.renderOrder = 4;
  return sprite;
}

/**
 * Petite barre de vie (vert) et de bouclier (bleu) sous le nom, montrée
 * quelques secondes quand le bot est touché.
 */
function creerBarreVie() {
  const toile = document.createElement('canvas');
  toile.width = 128;
  toile.height = 20;
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthWrite: false }));
  sprite.scale.set(1.1, 0.17, 1);
  sprite.renderOrder = 4;
  sprite.visible = false;
  /** Redessine la barre (seulement quand la santé change). */
  sprite.userData.dessiner = (vie, bouclier) => {
    const c = toile.getContext('2d');
    const { vieMax, bouclierMax } = REGLAGES.sante;
    c.clearRect(0, 0, 128, 20);
    c.fillStyle = 'rgba(11, 61, 92, 0.85)';
    c.fillRect(0, 0, 128, 20);
    c.fillStyle = '#5fd35a';
    c.fillRect(3, 3, 122 * (vie / vieMax), bouclier > 0 ? 8 : 14);
    if (bouclier > 0) {
      c.fillStyle = '#58b8ff';
      c.fillRect(3, 12, 122 * (bouclier / bouclierMax), 5);
    }
    texture.needsUpdate = true;
  };
  return sprite;
}

/**
 * Crée le dessin d'un bot.
 * @param {import('../bots/equipage.js').Membre} membre
 */
function creerModeleBot(membre) {
  const f = formes(membre);
  const pivot = new THREE.Group();
  pivot.rotation.order = 'YXZ';
  const corps = new THREE.Group();
  pivot.add(corps);
  corps.add(new THREE.Mesh(f.corps, MATERIAU));
  const jambes = [-1, 1].map((cote) => {
    const j = new THREE.Group();
    j.position.set(cote * 0.13, HANCHE, 0);
    j.add(new THREE.Mesh(f.jambe, MATERIAU));
    pivot.add(j);
    return j;
  });
  const bras = [-1, 1].map((cote) => {
    const b = new THREE.Group();
    b.position.set(cote * 0.39, HANCHE + 0.53, 0);
    b.add(new THREE.Mesh(f.bras, MATERIAU));
    corps.add(b);
    return b;
  });
  const pioche = new THREE.Mesh(FORME_PIOCHE, MATERIAU);
  pioche.position.set(0, -0.55, 0);
  pioche.rotation.x = -Math.PI / 2;
  pioche.visible = false;
  bras[1].add(pioche);
  const main = new THREE.Group();
  main.position.set(0, -0.5, 0);
  bras[1].add(main);
  pivot.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  const nom = etiquette(membre.nom, membre.veste);
  const barre = creerBarreVie();
  // Parapluie de la descente du début (aux couleurs de sa veste).
  const parapluie = creerParapluie(membre.veste);
  pivot.add(parapluie);
  return {
    pivot, corps, jambes, bras, pioche, main, nom, barre, parapluie, arme: null, cleArme: '', anim: nouvelleAnimation(),
    vieVisible: 0, santeDessinee: '',
  };
}

/**
 * Crée le dessin de toute la troupe.
 * @param {import('../bots/bot.js').Bot[]} bots
 * @returns {{objet: THREE.Group, animer: (alpha:number, dt:number, oeil:{x:number,y:number,z:number}) => void,
 *            frapper: (bot:object) => void, tirer: (bot:object) => void, montrerVie: (bot:object) => void}}
 */
export function creerDessinTroupe(bots) {
  const groupe = new THREE.Group();
  const modeles = new Map();
  for (const bot of bots) {
    const m = creerModeleBot(bot.membre);
    modeles.set(bot, m);
    groupe.add(m.pivot, m.nom, m.barre);
  }
  const position = { x: 0, y: 0, z: 0 };
  const distanceNom = REGLAGES.bots.distanceNom;

  return {
    objet: groupe,

    /** Lance l'animation d'un coup de pioche. */
    frapper(bot) {
      const m = modeles.get(bot);
      if (m) m.anim.geste = 0;
    },

    /** Petit recul des bras : le bot vient de tirer. */
    tirer(bot) {
      const m = modeles.get(bot);
      if (m) m.anim.recul = 1;
    },

    /** Montre la barre de vie du bot pendant 4 secondes (il vient d'être touché). */
    montrerVie(bot) {
      const m = modeles.get(bot);
      if (m) m.vieVisible = 4;
    },

    /**
     * Place et anime chaque bot pour l'image en cours.
     * @param {number} alpha - fraction du pas de calcul (position interpolée, voir joueur.js)
     * @param {number} dt
     * @param {{x:number,y:number,z:number}} oeil - position de la caméra (distance d'affichage du nom)
     */
    animer(alpha, dt, oeil) {
      for (const [bot, m] of modeles) {
        // Éliminé : il a disparu dans un nuage de fumée (voir main.js).
        if (bot.elimine) {
          m.pivot.visible = m.nom.visible = m.barre.visible = false;
          continue;
        }
        bot.corps.positionAffichee(alpha, position);
        m.parapluie.visible = bot.corps.parapluie;
        // Objet en main : pioche pendant la récolte, sinon son arme.
        const enMain = bot.enMain;
        m.pioche.visible = enMain === 'pioche';
        const arme = enMain && enMain !== 'pioche' ? enMain : null;
        const cle = arme ? `${arme.type}:${arme.rarete}` : '';
        if (cle !== m.cleArme) {
          m.cleArme = cle;
          if (m.arme) m.main.remove(m.arme);
          m.arme = arme ? creerModeleArme(arme.type, arme.rarete) : null;
          if (m.arme) m.main.add(m.arme);
        }
        const { balancement, sol } = animerSilhouette(m, m.anim, bot.corps, position, bot.lacet, dt);
        if (m.pioche.visible) animerPioche(m.bras, m.anim, dt);
        else if (m.arme) animerArme(m.bras, m.anim, balancement, sol, dt);
        // Nom au-dessus de la tête, seulement d'assez près.
        const loin = Math.hypot(position.x - oeil.x, position.y - oeil.y, position.z - oeil.z);
        m.nom.visible = loin < distanceNom;
        m.nom.position.set(position.x, position.y + 2.45, position.z);
        // Barre de vie, quelques secondes après une touche.
        m.vieVisible = Math.max(0, m.vieVisible - dt);
        m.barre.visible = m.vieVisible > 0 && loin < distanceNom;
        if (m.barre.visible) {
          const cle = `${Math.round(bot.sante.vie)}|${Math.round(bot.sante.bouclier)}`;
          if (cle !== m.santeDessinee) {
            m.santeDessinee = cle;
            m.barre.userData.dessiner(bot.sante.vie, bot.sante.bouclier);
          }
          m.barre.position.set(position.x, position.y + 2.18, position.z);
        }
      }
    },
  };
}
