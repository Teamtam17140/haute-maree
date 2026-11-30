/**
 * sante.js — La vie et le bouclier (du joueur, des mannequins, et plus
 * tard des bots).
 *
 * Règle : le bouclier encaisse les dégâts en premier ; ce qui dépasse
 * entame la vie. À 0 point de vie, on est éliminé.
 */

export class Sante {
  /**
   * @param {number} vieMax
   * @param {number} bouclierMax
   * @param {number} [bouclier] - bouclier au départ
   */
  constructor(vieMax, bouclierMax, bouclier = bouclierMax) {
    this.vieMax = vieMax;
    this.bouclierMax = bouclierMax;
    this.vie = vieMax;
    this.bouclier = Math.min(bouclier, bouclierMax);
  }

  /** Vrai si la vie est tombée à 0. */
  get elimine() {
    return this.vie <= 0;
  }

  /**
   * Encaisse des dégâts : d'abord le bouclier, puis la vie.
   * @param {number} degats
   * @returns {{surBouclier:number, surVie:number, elimine:boolean}} répartition
   *          (sert aux chiffres de dégâts : bleus pour le bouclier, blancs pour la vie)
   */
  recevoir(degats) {
    if (this.elimine || degats <= 0) return { surBouclier: 0, surVie: 0, elimine: this.elimine };
    const surBouclier = Math.min(this.bouclier, degats);
    this.bouclier -= surBouclier;
    const surVie = Math.min(this.vie, degats - surBouclier);
    this.vie -= surVie;
    return { surBouclier, surVie, elimine: this.elimine };
  }

  /**
   * Ajoute du bouclier (potion), sans dépasser le maximum.
   * @param {number} quantite
   * @returns {number} bouclier réellement ajouté
   */
  ajouterBouclier(quantite) {
    if (this.elimine) return 0;
    const avant = this.bouclier;
    this.bouclier = Math.min(this.bouclierMax, this.bouclier + quantite);
    return this.bouclier - avant;
  }

  /** Remet tout au maximum (réapparition d'un mannequin). */
  restaurer() {
    this.vie = this.vieMax;
    this.bouclier = this.bouclierMax;
  }
}
