/**
 * ecrans.js — Les écrans posés par-dessus la 3D : accueil, pause, message
 * « clavier et souris requis », et erreur.
 *
 * Ils sont écrits en HTML dans index.html ; ce fichier se contente de
 * montrer le bon au bon moment et d'y afficher des messages.
 */

/**
 * Vrai si l'appareil n'a qu'un écran tactile (téléphone, tablette sans
 * clavier ni souris). Une tablette avec un pavé tactile ou une souris
 * branchée a un « pointeur précis » : elle est acceptée.
 *
 * @param {(requete:string) => {matches:boolean}} [media] - window.matchMedia
 *        (les tests en fournissent un faux)
 */
export function appareilTactileSeul(media = (q) => window.matchMedia(q)) {
  const pointeurGrossier = media('(pointer: coarse)').matches;
  const pointeurPrecis = media('(any-pointer: fine)').matches;
  return pointeurGrossier && !pointeurPrecis;
}

export class Ecrans {
  /** @param {Document} doc */
  constructor(doc = document) {
    this.doc = doc;
    this.ecrans = {
      accueil: doc.getElementById('ecran-accueil'),
      pause: doc.getElementById('ecran-pause'),
      tactile: doc.getElementById('ecran-tactile'),
      fin: doc.getElementById('ecran-fin'),
      carte: doc.getElementById('ecran-carte'),
      erreur: doc.getElementById('ecran-erreur'),
    };
    this.hud = doc.getElementById('hud');
    this.courant = null; // nom de l'écran affiché

    // La liste des commandes est écrite une seule fois (dans un modèle) et
    // recopiée dans chaque écran qui la montre.
    const modele = doc.getElementById('modele-commandes');
    for (const zone of doc.querySelectorAll('[data-commandes]')) {
      zone.replaceChildren(modele.content.cloneNode(true));
    }
  }

  /**
   * Montre un seul écran (ou aucun avec null) ; le HUD n'apparaît que
   * pendant la partie, quand aucun écran n'est affiché.
   * @param {'accueil'|'carte'|'pause'|'tactile'|'erreur'|'fin'|null} nom
   */
  afficher(nom) {
    for (const [cle, element] of Object.entries(this.ecrans)) if (element) element.hidden = cle !== nom;
    this.hud.hidden = nom !== null;
    this.courant = nom;
    this.informer(''); // un ancien message n'a plus lieu d'être
    // Le bouton principal reçoit le focus : Entrée suffit pour continuer.
    const bouton = nom && this.ecrans[nom].querySelector('[data-principal]');
    if (bouton) bouton.focus({ preventScroll: true });
  }

  /**
   * Affiche l'écran d'erreur avec une explication de ce qu'il faut faire.
   * @param {string} message
   */
  erreur(message) {
    this.doc.getElementById('message-erreur').textContent = message;
    this.afficher('erreur');
  }

  /**
   * Affiche (ou efface avec '') un message sous le bouton principal de
   * l'écran affiché (accueil ou pause).
   * @param {string} texte
   */
  informer(texte) {
    const zone = this.courant && this.ecrans[this.courant].querySelector('[data-message]');
    if (!zone) return;
    zone.textContent = texte;
    zone.hidden = texte === '';
  }
}
