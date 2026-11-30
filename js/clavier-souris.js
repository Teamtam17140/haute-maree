/**
 * clavier-souris.js — Lit le clavier et la souris (mouvement, clic gauche,
 * molette).
 *
 * Clavier : on lit la POSITION physique des touches (KeyboardEvent.code),
 * pas la lettre imprimée dessus. La touche « KeyW » est le Z d'un clavier
 * AZERTY et le W d'un clavier QWERTY : c'est la même place sous les doigts.
 * Ainsi ZQSD fonctionne partout. L'interface, elle, affiche les lettres
 * AZERTY.
 *
 * Souris : pendant la partie, elle est « capturée » (Pointer Lock) : le
 * curseur disparaît et chaque mouvement fait tourner la caméra, sans
 * jamais buter sur le bord de l'écran.
 */

/** Rôle de chaque touche, par position physique. */
const TOUCHES = {
  avant: ['KeyW', 'ArrowUp'],      // Z sur AZERTY
  arriere: ['KeyS', 'ArrowDown'],  // S
  gauche: ['KeyA', 'ArrowLeft'],   // Q sur AZERTY
  droite: ['KeyD', 'ArrowRight'],  // D
  saut: ['Space'],
  emplacement1: ['Digit1', 'Numpad1'], // pioche
  emplacement2: ['Digit2', 'Numpad2'], // (armes au lot 4)
  emplacement3: ['Digit3', 'Numpad3'],
  // Construction : A, E, R sur AZERTY (voisines de ZQSD). Attention : le
  // « A » AZERTY est à la place du « Q » QWERTY, d'où le code KeyQ.
  mur: ['KeyQ'],
  rampe: ['KeyE'],
  plateforme: ['KeyR'],
  ramasser: ['KeyF'],
  recharger: ['KeyX'],
};

export class Entrees {
  /**
   * @param {EventTarget} cible - où écouter le clavier (la fenêtre ; les
   *        tests fournissent un faux objet)
   */
  constructor(cible) {
    this.enfoncees = new Set();   // codes des touches actuellement enfoncées
    this.sourisX = 0;             // mouvement de souris accumulé (pixels)
    this.sourisY = 0;
    this.actif = false;           // n'écoute la souris que pendant la partie
    this.boutonGauche = false;    // clic gauche maintenu (pioche, tir, pose)
    this.boutonDroit = false;     // clic droit maintenu (viser)
    /** Appelée au moment précis où la touche de saut est enfoncée. */
    this.surSaut = () => {};
    /** Appelée quand le joueur choisit un objet en main : 1, 2, 3 ou ±1 (molette). */
    this.surEmplacement = (numero, relatif) => {};
    /** Appelée quand le joueur choisit une pièce à construire (A, E, R). */
    this.surConstruction = (piece) => {};
    /** Appelée sur F (ramasser) et X (recharger). */
    this.surRamasser = () => {};
    this.surRecharger = () => {};

    cible.addEventListener('keydown', (e) => this._touche(e, true));
    cible.addEventListener('keyup', (e) => this._touche(e, false));
    // Si la fenêtre perd la main (Alt+Tab…), on relâche tout : sinon le
    // personnage continuerait à courir tout seul.
    cible.addEventListener('blur', () => this.toutRelacher());
    cible.addEventListener('mousedown', (e) => {
      if (!this.actif) return;
      if (e.button === 0) this.boutonGauche = true;
      if (e.button === 2) this.boutonDroit = true;
    });
    cible.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.boutonGauche = false;
      if (e.button === 2) this.boutonDroit = false;
    });
    // Le clic droit sert à viser : pas de menu contextuel du navigateur.
    cible.addEventListener('contextmenu', (e) => { if (this.actif && e.preventDefault) e.preventDefault(); });
    // Molette : objet suivant / précédent.
    cible.addEventListener('wheel', (e) => {
      if (this.actif && e.deltaY !== 0) this.surEmplacement(Math.sign(e.deltaY), true);
    }, { passive: true });
    cible.addEventListener('mousemove', (e) => {
      if (!this.actif) return;
      this.sourisX += e.movementX || 0;
      this.sourisY += e.movementY || 0;
    });
  }

  /** Gère l'appui ou le relâchement d'une touche. */
  _touche(evenement, enfoncee) {
    const code = evenement.code;
    const connue = Object.values(TOUCHES).some((liste) => liste.includes(code));
    if (!connue) return;
    // Empêche la page de défiler avec Espace ou les flèches.
    if (this.actif && evenement.preventDefault) evenement.preventDefault();
    if (enfoncee) {
      // « repeat » = la touche reste enfoncée et l'ordinateur répète l'appui :
      // on ne doit pas relancer un saut pour autant.
      if (TOUCHES.saut.includes(code) && !evenement.repeat && this.actif) this.surSaut();
      for (const numero of [1, 2, 3]) {
        if (TOUCHES[`emplacement${numero}`].includes(code) && this.actif) this.surEmplacement(numero, false);
      }
      for (const piece of ['mur', 'rampe', 'plateforme']) {
        if (TOUCHES[piece].includes(code) && this.actif && !evenement.repeat) this.surConstruction(piece);
      }
      if (TOUCHES.ramasser.includes(code) && this.actif && !evenement.repeat) this.surRamasser();
      if (TOUCHES.recharger.includes(code) && this.actif && !evenement.repeat) this.surRecharger();
      this.enfoncees.add(code);
    } else {
      this.enfoncees.delete(code);
    }
  }

  /** Vrai si au moins une des touches de ce rôle est enfoncée. */
  _role(role) {
    return TOUCHES[role].some((code) => this.enfoncees.has(code));
  }

  /** Direction demandée : avant (1/-1/0) et côté (1 = droite, -1 = gauche). */
  direction() {
    return {
      avant: (this._role('avant') ? 1 : 0) - (this._role('arriere') ? 1 : 0),
      lateral: (this._role('droite') ? 1 : 0) - (this._role('gauche') ? 1 : 0),
    };
  }

  /** Récupère le mouvement de souris depuis le dernier appel, puis le remet à zéro. */
  prendreSouris() {
    const mouvement = { dx: this.sourisX, dy: this.sourisY };
    this.sourisX = 0;
    this.sourisY = 0;
    return mouvement;
  }

  /** Relâche toutes les touches et oublie la souris (pause, perte de focus). */
  toutRelacher() {
    this.enfoncees.clear();
    this.boutonGauche = false;
    this.boutonDroit = false;
    this.sourisX = 0;
    this.sourisY = 0;
  }
}

/**
 * Demande au navigateur de capturer la souris.
 * On essaie d'abord le mode « brut » (sans l'accélération de Windows :
 * même geste = même angle, toujours) ; s'il n'est pas disponible, on se
 * rabat sur le mode normal.
 *
 * @param {HTMLElement} element - la zone de jeu
 * @returns {Promise<void>} échoue si le navigateur refuse (voir l'écran de pause)
 */
export async function capturerSouris(element) {
  if (!element.requestPointerLock) throw new Error('capture-impossible');
  try {
    await element.requestPointerLock({ unadjustedMovement: true });
  } catch (erreur) {
    // Mode brut non pris en charge : on retente normalement. Si le refus
    // vient d'une autre cause (clic trop rapide après Échap), on le relaie.
    if (erreur && erreur.name === 'NotSupportedError') await element.requestPointerLock();
    else throw erreur;
  }
}
