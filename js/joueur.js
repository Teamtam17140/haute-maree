/**
 * joueur.js — Les mouvements du personnage : courir, sauter, tomber, monter
 * les pentes, buter contre les rochers, les arbres et les murs.
 *
 * Ce fichier ne dessine rien (voir joueur-modele.js) : il ne fait que des
 * calculs. On peut donc le tester sans écran (voir tests/joueur.test.js).
 *
 * Les secrets d'un déplacement « nerveux » :
 *  - accélération et freinage très forts : la vitesse voulue est atteinte
 *    en quelques centièmes de seconde, sans effet savonnette ;
 *  - tolérance de bord : on peut sauter juste après avoir quitté un bord ;
 *  - mémoire du saut : un appui juste avant d'atterrir déclenche le saut
 *    dès que les pieds touchent le sol ;
 *  - le personnage « colle » au sol en descente au lieu de sautiller.
 */

import { REGLAGES } from './reglages.js';
import { enRadians } from './outils.js';
import { solSous, repousserDesObstacles, plafondAuDessus, chevaucheObstacle } from './collisions.js';

/**
 * @typedef {object} Entree - ce que le joueur demande pendant un pas
 * @property {number} avant - 1 = avancer, -1 = reculer, 0 = rien
 * @property {number} lateral - 1 = droite, -1 = gauche, 0 = rien
 * @property {number} lacet - orientation de la caméra (radians, 0 = vers -z)
 */

export class Joueur {
  /**
   * @param {import('./collisions.js').Monde} monde - le décor à respecter
   * @param {{x:number, z:number}} depart - point de départ
   * @param {object} [reglages] - valeurs d'équilibrage (les tests peuvent
   *        en fournir d'autres)
   */
  constructor(monde, depart, reglages = REGLAGES.joueur) {
    this.monde = monde;
    this.reglages = reglages;
    this.depart = depart;
    // Vitesse de départ du saut, calculée pour atteindre exactement la
    // hauteur voulue (formule de physique : v = √(2 × g × h)).
    this.vitesseSaut = Math.sqrt(2 * reglages.gravite * reglages.hauteurSaut);
    this.cosPenteMax = Math.cos(enRadians(reglages.penteMax));

    this.position = { x: 0, y: 0, z: 0 };
    this.positionPrecedente = { x: 0, y: 0, z: 0 };
    this.vitesse = { x: 0, y: 0, z: 0 };
    this.replacer(depart.x, depart.z);
  }

  /**
   * Pose le personnage au sol à l'endroit indiqué, immobile.
   * @param {number} x
   * @param {number} z
   */
  replacer(x, z) {
    const y = this.monde.terrain.hauteur(x, z);
    Object.assign(this.position, { x, y, z });
    Object.assign(this.positionPrecedente, this.position);
    Object.assign(this.vitesse, { x: 0, y: 0, z: 0 });
    this.auSol = true;
    this.tempsHorsSol = 0;  // depuis quand les pieds ont quitté le sol
    this.sautDemande = 0;   // temps restant pendant lequel l'appui compte
    this.aSaute = false;    // vrai entre le saut et l'atterrissage
    this.objetSousLesPieds = null; // rocher, plancher… sur lequel on se tient
    // Compteurs d'événements : l'affichage et les sons comparent ces
    // nombres d'une image à l'autre pour savoir s'il s'est passé quelque
    // chose (un saut, un atterrissage, un pas), sans rien manquer même si
    // plusieurs pas de calcul ont lieu pendant une seule image.
    // Ils ne sont jamais remis à zéro (« ??= » : seulement s'ils n'existent pas).
    this.nombreSauts ??= 0;
    this.nombreAtterrissages ??= 0;
    this.forceAtterrissage ??= 0; // 0 = petit saut, 1 = grosse chute
    this.distanceParcourue ??= 0; // mètres marchés au sol depuis le début
    this.distanceNagee ??= 0;     // mètres nagés (bruit des brassées)
    this.nombrePlongeons ??= 0;   // entrées dans l'eau profonde (« plouf »)
    this.nombreFermetures ??= 0;  // atterrissages en parapluie (« pop » du parapluie qui se ferme)
    this.nage = false;            // vrai quand on flotte en eau profonde
    this.parapluie = false;       // vrai pendant la descente du début de partie
  }

  /**
   * Début de partie : le personnage apparaît en l'air, au-dessus de (x, z),
   * accroché à un parapluie. Il descendra lentement jusqu'au sol.
   * @param {number} x
   * @param {number} z
   * @param {number} [hauteur] - m au-dessus du sol (réglage par défaut : 45)
   */
  sauterEnParapluie(x, z, hauteur = REGLAGES.parapluie.hauteur) {
    this.replacer(x, z);
    this.position.y += hauteur;
    Object.assign(this.positionPrecedente, this.position);
    this.auSol = false;
    this.parapluie = true;
  }

  /**
   * Nature du sol sous les pieds, pour choisir le bruit de pas.
   * @returns {'sable'|'herbe'|'rocher'|'bois'|'metal'}
   */
  natureDuSol() {
    // Debout sur un objet : sa surface (plancher en bois, coque en métal…).
    if (this.objetSousLesPieds) return this.objetSousLesPieds.surface || 'rocher';
    const altitude = this.monde.terrain.hauteur(this.position.x, this.position.z);
    if (altitude < 1.8) return 'sable';   // mêmes limites que les couleurs de l'île
    if (altitude >= 17) return 'rocher';
    return 'herbe';
  }

  /** À appeler quand la touche de saut est enfoncée. */
  demanderSaut() {
    this.sautDemande = this.reglages.memoireSaut;
  }

  /** Vrai si les pieds sont sous la surface de l'eau (on perd de la vie). */
  get dansLEau() {
    return this.position.y < this.monde.niveauMer - 0.05;
  }

  /**
   * Fait avancer le personnage d'un pas de temps.
   * @param {number} dt - durée du pas (s), en principe 1/120
   * @param {Entree} entree
   */
  pas(dt, entree) {
    const r = this.reglages;
    const p = this.position;
    const v = this.vitesse;
    Object.assign(this.positionPrecedente, p);

    // 1. Direction voulue, selon l'orientation de la caméra.
    //    « Avant » = là où regarde la caméra, à plat.
    const sin = Math.sin(entree.lacet);
    const cos = Math.cos(entree.lacet);
    let dirX = -sin * entree.avant + cos * entree.lateral;
    let dirZ = -cos * entree.avant - sin * entree.lateral;
    const longueur = Math.hypot(dirX, dirZ);
    if (longueur > 1) { dirX /= longueur; dirZ /= longueur; } // diagonale pas plus rapide
    const veutBouger = longueur > 0.01;

    // 2. On rapproche la vitesse actuelle de la vitesse voulue, d'un écart
    //    limité par l'accélération (ou le freinage) disponible.
    //    À la nage : plus lent, mais toujours réactif (on « s'arrête » vite dans l'eau).
    const eau = REGLAGES.eau;
    let acceleration;
    if (this.auSol || this.nage) acceleration = veutBouger ? r.accelerationSol : r.freinageSol;
    else acceleration = veutBouger ? r.accelerationAir : 0; // en l'air, sans touche : on garde son élan
    let vitesseVoulue = this.nage ? eau.vitesseNage : r.vitesseCourse;
    // Sous le parapluie : on dirige plus lentement et plus en douceur.
    const P = REGLAGES.parapluie;
    if (this.parapluie) {
      vitesseVoulue = P.vitesse;
      acceleration = veutBouger ? P.acceleration : P.acceleration * 0.5;
    }
    const ecartX = dirX * vitesseVoulue - v.x;
    const ecartZ = dirZ * vitesseVoulue - v.z;
    const ecart = Math.hypot(ecartX, ecartZ);
    const maxi = acceleration * dt;
    if (ecart <= maxi) { v.x += ecartX; v.z += ecartZ; }
    else if (ecart > 0) { v.x += (ecartX / ecart) * maxi; v.z += (ecartZ / ecart) * maxi; }

    // 3. Saut (avec tolérance de bord et mémoire de l'appui).
    //    À la nage, un petit bond permet de remonter sur une rive ou une construction.
    this.tempsHorsSol = this.auSol ? 0 : this.tempsHorsSol + dt;
    if (this.parapluie) this.sautDemande = 0; // pas de saut pendant la descente
    if (this.sautDemande > 0 && this.nage) {
      v.y = eau.sautNage;
      this.nage = false;
      this.sautDemande = 0;
      this.nombreSauts++;
    } else if (this.sautDemande > 0) {
      this.sautDemande -= dt;
      if (!this.aSaute && this.tempsHorsSol <= r.toleranceBord) {
        v.y = this.vitesseSaut;
        this.auSol = false;
        this.aSaute = true;
        this.sautDemande = 0;
        this.nombreSauts++;
      }
    }

    // 4. Gravité (à la nage, l'eau nous porte : pas de gravité ; sous le
    //    parapluie, on descend à vitesse constante).
    if (this.parapluie) v.y = -P.chute;
    else if (!this.auSol && !this.nage) v.y = Math.max(v.y - r.gravite * dt, -r.vitesseChuteMax);

    // 5. Déplacement horizontal, en respectant le décor.
    let nx = p.x + v.x * dt;
    let nz = p.z + v.z * dt;
    const monde = this.monde;

    //   a. Très au large, une limite invisible empêche de quitter l'île.
    const distanceCentre = Math.hypot(nx, nz);
    if (distanceCentre > eau.limiteLarge) {
      nx *= eau.limiteLarge / distanceCentre;
      nz *= eau.limiteLarge / distanceCentre;
      const radial = (v.x * nx + v.z * nz) / eau.limiteLarge;
      if (radial > 0) { v.x -= (radial * nx) / eau.limiteLarge; v.z -= (radial * nz) / eau.limiteLarge; }
    }

    //   b. Pente trop raide : on ne peut pas la gravir, on glisse vers le bas.
    if (this.auSol && !this.objetSousLesPieds) {
      const n = monde.terrain.normale(nx, nz);
      if (n.y < this.cosPenteMax) {
        const horiz = Math.hypot(n.x, n.z);
        const montX = -n.x / horiz; // direction qui monte la pente
        const montZ = -n.z / horiz;
        const montee = (nx - p.x) * montX + (nz - p.z) * montZ;
        if (montee > 0) { nx -= montee * montX; nz -= montee * montZ; }
        const vMontee = v.x * montX + v.z * montZ;
        if (vMontee > 0) { v.x -= vMontee * montX; v.z -= vMontee * montZ; }
        // Glissade : la gravité entraîne vers le bas de la pente.
        v.x -= montX * r.gravite * horiz * dt;
        v.z -= montZ * r.gravite * horiz * dt;
      }
    }
    p.x = nx;
    p.z = nz;

    //   c. Rochers, troncs, murs… repoussent le personnage hors de leur flanc.
    repousserDesObstacles(monde, p, v, r.rayon, r.taille, r.hauteurMarche);
    //   d. Encore dans un obstacle ? (Coincé dans un passage trop étroit, ou
    //      contre la dalle d'une rampe, qui ne repousse pas.) On garde la
    //      part du mouvement qui est permise : d'abord en ne gardant que le
    //      déplacement nord-sud, puis que l'est-ouest (on glisse le long),
    //      sinon on revient à la dernière position sûre.
    if (chevaucheObstacle(monde, p, r.rayon, r.taille, r.hauteurMarche)) {
      const a = this.positionPrecedente;
      const essais = [[a.x, p.z], [p.x, a.z], [a.x, a.z]];
      for (const [x, z] of essais) {
        if (chevaucheObstacle(monde, { x, y: p.y, z }, r.rayon, r.taille, r.hauteurMarche)) continue;
        if (x === a.x) v.x = 0;
        if (z === a.z) v.z = 0;
        p.x = x;
        p.z = z;
        break;
      }
    }

    // 6. Déplacement vertical : on se cogne la tête au plafond en montant…
    const piedsAvant = p.y;
    p.y += v.y * dt;
    if (v.y > 0) {
      const plafond = plafondAuDessus(monde, p.x, p.z, piedsAvant + r.taille, r.rayon);
      if (p.y + r.taille > plafond) {
        p.y = plafond - r.taille;
        v.y = 0;
      }
    }
    //    … et l'on se pose sur le sol (terrain ou dessus d'un objet).
    const sol = solSous(monde, p.x, p.z, p.y, r.rayon, r.hauteurMarche);
    const etaitAuSol = this.auSol;
    const vitesseChute = -v.y;
    if (p.y <= sol.hauteur) {
      // Sous le sol (ou pile dessus) : on remonte à la surface.
      p.y = sol.hauteur;
      if (v.y < 0) v.y = 0;
      this.auSol = true;
    } else if (etaitAuSol && v.y <= 0 && p.y - sol.hauteur <= r.accrocheSol) {
      // Petite descente : on reste collé au sol au lieu de décoller.
      p.y = sol.hauteur;
      v.y = 0;
      this.auSol = true;
    } else {
      this.auSol = false;
    }
    //    … sauf en eau profonde : on flotte, la tête hors de l'eau.
    const ligneNage = monde.niveauMer - eau.profondeurNage;
    const etaitNage = this.nage;
    if (sol.hauteur < ligneNage && p.y <= ligneNage && v.y <= 0) {
      p.y = ligneNage;
      v.y = 0;
      this.auSol = false;
      this.nage = true;
      if (!etaitNage) this.nombrePlongeons++;
    } else if (this.auSol || p.y > ligneNage + 0.01) {
      this.nage = false;
    }
    if (this.nage) {
      const a = this.positionPrecedente;
      this.distanceNagee += Math.hypot(p.x - a.x, p.z - a.z);
      this.aSaute = false;
    }
    this.objetSousLesPieds = this.auSol ? sol.objet : null;
    // Posé (ou tombé à l'eau) : le parapluie se referme.
    if (this.parapluie && (this.auSol || this.nage)) {
      this.parapluie = false;
      this.nombreFermetures++;
    }
    if (this.auSol && !etaitAuSol) {
      this.aSaute = false;
      this.nombreAtterrissages++;
      this.forceAtterrissage = Math.min(1, vitesseChute / 20);
    }
    if (this.auSol) {
      const a = this.positionPrecedente;
      this.distanceParcourue += Math.hypot(p.x - a.x, p.z - a.z);
    }

    // Filet de sécurité : si l'on tombe hors du monde, retour au départ.
    if (p.y < -30) this.replacer(this.depart.x, this.depart.z);
  }

  /**
   * Position à afficher entre le dernier pas de calcul et le suivant
   * (rend le mouvement fluide même sur un écran à 144 images/s).
   *
   * @param {number} alpha - 0 = pas précédent, 1 = dernier pas
   * @param {{x:number,y:number,z:number}} cible - objet à remplir
   */
  positionAffichee(alpha, cible) {
    const a = this.positionPrecedente;
    const b = this.position;
    cible.x = a.x + (b.x - a.x) * alpha;
    cible.y = a.y + (b.y - a.y) * alpha;
    cible.z = a.z + (b.z - a.z) * alpha;
    return cible;
  }
}
