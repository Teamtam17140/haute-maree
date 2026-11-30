/**
 * boucle.js — Découpe le temps qui passe en petits pas fixes.
 *
 * Pourquoi : l'écran affiche 60, 75, 144… images par seconde selon
 * l'ordinateur, et ce rythme varie. Si l'on calculait les mouvements
 * « à chaque image », le saut serait un peu plus haut sur un PC et plus
 * bas sur un autre, et un gros ralentissement pourrait faire traverser un
 * rocher. On calcule donc toujours par pas de 1/120 s, quel que soit
 * l'écran, et on affiche la position « entre deux pas » pour rester fluide.
 */

export class BouclePasFixe {
  /**
   * @param {number} pas - durée d'un pas de calcul (s)
   * @param {number} pasMax - nombre maximum de pas par image (sécurité)
   */
  constructor(pas, pasMax) {
    this.pas = pas;
    this.pasMax = pasMax;
    this.reserve = 0; // temps écoulé pas encore calculé
  }

  /**
   * Indique combien de pas de calcul faire pour une image donnée.
   *
   * @param {number} dureeImage - temps réel écoulé depuis l'image précédente (s)
   * @returns {{nombrePas:number, alpha:number}} alpha (0 à 1) dit où l'on se
   *          trouve entre le dernier pas et le suivant, pour l'affichage
   */
  avancer(dureeImage) {
    this.reserve += Math.max(0, dureeImage);
    let nombrePas = Math.floor(this.reserve / this.pas);
    if (nombrePas > this.pasMax) {
      // L'ordinateur a « décroché » (onglet en arrière-plan, gros ralenti) :
      // on oublie le retard plutôt que de tout rattraper d'un coup.
      nombrePas = this.pasMax;
      this.reserve = 0;
    } else {
      this.reserve -= nombrePas * this.pas;
    }
    return { nombrePas, alpha: this.reserve / this.pas };
  }

  /** Oublie le temps en réserve (à la reprise après une pause). */
  reinitialiser() {
    this.reserve = 0;
  }
}
