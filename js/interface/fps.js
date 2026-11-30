/**
 * fps.js — Le compteur d'images par seconde (« i/s »), discret, dans un coin.
 *
 * Il compte les images affichées pendant une demi-seconde, puis met à jour
 * le texte. On n'écrit dans la page que deux fois par seconde : modifier la
 * page à chaque image coûterait du temps pour rien.
 *
 * Couleur : vert si c'est fluide (55 i/s et plus), orange si c'est moyen,
 * rouge si ça saccade (moins de 30).
 */

export class CompteurImages {
  /**
   * @param {HTMLElement} element - la zone où afficher le nombre
   */
  constructor(element) {
    this.element = element;
    this.debut = 0;      // début de la période de mesure (ms)
    this.images = 0;     // images comptées depuis ce début
    this.valeur = 0;     // dernière mesure (i/s)
  }

  /**
   * À appeler une fois par image affichée.
   * @param {number} maintenant - horloge en millisecondes
   */
  compter(maintenant) {
    if (this.debut === 0) this.debut = maintenant;
    this.images++;
    const duree = maintenant - this.debut;
    if (duree < 500) return;
    this.valeur = (this.images * 1000) / duree;
    this.images = 0;
    this.debut = maintenant;
    this.element.textContent = `${Math.round(this.valeur)} i/s`;
    this.element.dataset.niveau = this.valeur >= 55 ? 'bon' : this.valeur >= 30 ? 'moyen' : 'faible';
  }

  /** Affiche ou masque le compteur. */
  afficher(visible) {
    this.element.hidden = !visible;
  }
}
