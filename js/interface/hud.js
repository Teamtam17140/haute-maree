/**
 * hud.js — Les informations affichées pendant la partie (en HTML, par-dessus
 * la 3D) : objet en main, matériaux, objet visé, « +8 » qui s'envolent,
 * construction, vie et bouclier, armes et munitions, viseur d'arme, marque
 * de touche, chiffres de dégâts, invitation à ramasser, annonces des
 * éliminations, liseré rouge quand on est touché.
 *
 * Pour rester rapide, on ne modifie la page que lorsqu'une valeur change
 * réellement (pas à chaque image).
 */

import { REGLAGES } from '../reglages.js';
import { formaterDuree } from '../maree.js';

export class Hud {
  /** @param {Document} [doc] */
  constructor(doc = document) {
    this.doc = doc;
    this.viseur = doc.getElementById('viseur');
    this.cibleZone = doc.getElementById('cible');
    this.cibleNom = doc.getElementById('cible-nom');
    this.cibleReste = doc.getElementById('cible-reste');
    this.gains = doc.getElementById('gains');
    this.cases = [...doc.querySelectorAll('[data-emplacement]')];
    this.nombres = {};
    this.lignes = {};
    for (const el of doc.querySelectorAll('[data-nombre]')) this.nombres[el.dataset.nombre] = el;
    for (const el of doc.querySelectorAll('[data-materiau]')) {
      if (el.tagName === 'LI') this.lignes[el.dataset.materiau] = el;
    }
    this.affiche = { bois: 0, pierre: 0, metal: 0 }; // valeurs déjà écrites dans la page
    this.cibleAffichee = null;                         // texte de la cible déjà écrit
    this.casesConstruction = [...doc.querySelectorAll('[data-piece]')];
    this.titreConstruction = doc.getElementById('materiau-construction');
    this.messageJeu = doc.getElementById('message-jeu');
    this.constructionAffichee = null;
    this.minuterieMessage = 0;
    this.annonces = doc.getElementById('annonces');
    this.alerte = doc.getElementById('alerte-tir');
  }

  /**
   * Rappel du défi en cours, à côté du nombre de restants (null : partie normale).
   * @param {string|null} code
   */
  defi(code) {
    const el = this.doc.getElementById('defi-hud');
    if (!el) return;
    el.hidden = !code;
    el.textContent = code ? `· Défi ${code}` : '';
  }

  /**
   * Nombre de personnages encore en jeu (le joueur compris).
   * @param {number} nombre
   */
  restants(nombre) {
    this._texte('restants-nombre', String(nombre));
  }

  /**
   * Annonce d'une élimination, en haut à droite (3 lignes au plus ; chacune
   * s'efface au bout de 5 s).
   * @param {string} texte
   * @param {boolean} [moi] - vrai si le joueur est concerné (en couleur)
   */
  annonce(texte, moi = false) {
    if (!this.annonces) return;
    const li = this.doc.createElement('li');
    li.textContent = texte;
    li.classList.toggle('moi', moi);
    li.addEventListener('animationend', () => li.remove());
    this.annonces.append(li);
    while (this.annonces.childElementCount > 3) this.annonces.firstElementChild.remove();
  }

  /**
   * Liseré rouge autour du viseur, du côté d'où vient le tir qui touche le
   * joueur.
   * @param {number} angle - radians : 0 = devant, π/2 = à droite, π = derrière
   */
  alerteTir(angle) {
    if (!this.alerte) return;
    this.alerte.style.transform = `rotate(${angle}rad)`;
    this.alerte.classList.remove('visible');
    void this.alerte.offsetWidth; // relance l'animation
    this.alerte.classList.add('visible');
  }

  /** Noms affichés des matériaux. */
  static NOMS = { bois: 'Bois', pierre: 'Pierre', metal: 'Métal' };

  /** Petites icônes des armes pour la barre d'objets (dessins originaux). */
  static ICONES_ARMES = {
    clapotis: '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="5" y="12" width="17" height="8" rx="4" fill="#f5f0e6"/><circle cx="13" cy="10" r="4" fill="#4fc3f7"/><rect x="22" y="14" width="6" height="4" rx="1.5" fill="#ffb347"/><rect x="8" y="19" width="4" height="7" rx="2" fill="#3a3f4a"/></svg>',
    bourrasque: '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="3" y="12" width="19" height="9" rx="4.5" fill="#f5f0e6"/><path d="M22 11 L29 8 L29 25 L22 22 Z" fill="#ffb347"/><circle cx="10" cy="10" r="3.5" fill="#4fc3f7"/><circle cx="16" cy="10" r="3.5" fill="#4fc3f7"/><rect x="7" y="20" width="4" height="7" rx="2" fill="#3a3f4a"/></svg>',
    harpon: '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="14" width="23" height="5" rx="2.5" fill="#f5f0e6"/><path d="M25 12.5 L31 16.5 L25 20.5 Z" fill="#b8c2cc"/><rect x="9" y="10" width="9" height="3" rx="1.5" fill="#3a3f4a"/><rect x="3" y="18" width="4" height="7" rx="2" fill="#3a3f4a"/></svg>',
  };

  /**
   * Affiche les armes rangées (cases 2 et 3) et les munitions de l'arme en main.
   * @param {import('../armes.js').Arsenal} arsenal
   * @param {number} emplacement - objet en main
   */
  armes(arsenal, emplacement) {
    for (const numero of [2, 3]) {
      const arme = arsenal.armeEn(numero);
      const cle = arme ? `${arme.type}:${arme.rarete}` : '';
      const caseArme = this.cases.find((c) => Number(c.dataset.emplacement) === numero);
      if (!caseArme || caseArme.dataset.arme === cle) continue;
      caseArme.dataset.arme = cle;
      caseArme.classList.toggle('arme', Boolean(arme));
      caseArme.innerHTML = `<span class="touche">${numero}</span>${arme ? Hud.ICONES_ARMES[arme.type] : ''}`;
      if (arme) caseArme.style.setProperty('--rarete', REGLAGES.raretes[arme.rarete].couleur);
    }
    const arme = arsenal.armeEn(emplacement);
    const zone = this.doc.getElementById('munitions');
    if (!zone) return;
    zone.hidden = !arme;
    if (!arme) return;
    const def = REGLAGES.armes[arme.type];
    this._texte('munitions-chargeur', String(arme.chargeur));
    this._texte('munitions-reserve', `/ ${arsenal.munitions[def.munition]}`);
    zone.classList.toggle('vide', arme.chargeur === 0);
    const recharge = this.doc.getElementById('recharge');
    recharge.hidden = !arsenal.recharge;
    if (arsenal.recharge) {
      const fait = 1 - arsenal.recharge.reste / arsenal.recharge.duree;
      this.doc.getElementById('recharge-progres').style.width = `${Math.round(fait * 100)}%`;
    }
  }

  /** Écrit un texte dans un élément, seulement s'il a changé. */
  _texte(id, texte) {
    const el = this.doc.getElementById(id);
    if (el && el.textContent !== texte) el.textContent = texte;
  }

  /**
   * Met à jour les jauges de vie et de bouclier.
   * @param {import('../sante.js').Sante} sante
   */
  sante(sante) {
    const vie = this.doc.getElementById('barre-vie');
    if (!vie) return;
    vie.style.width = `${(100 * sante.vie) / sante.vieMax}%`;
    this.doc.getElementById('barre-bouclier').style.width = `${(100 * sante.bouclier) / sante.bouclierMax}%`;
    this._texte('valeur-vie', String(Math.ceil(sante.vie)));
    this._texte('valeur-bouclier', String(Math.ceil(sante.bouclier)));
  }

  /**
   * Viseur : point simple (pioche, mains vides) ou cercle dont le rayon suit
   * l'écart du tir.
   * @param {number|null} ecartPixels - null sans arme
   */
  viseurArme(ecartPixels) {
    this.viseur.classList.toggle('arme', ecartPixels !== null);
    if (ecartPixels !== null) this.viseur.style.setProperty('--ecart', `${Math.max(6, Math.round(ecartPixels))}px`);
  }

  /**
   * Fait apparaître la marque de touche sur le viseur.
   * @param {boolean} tete
   */
  touche(tete) {
    const marque = this.doc.getElementById('marque-touche');
    if (!marque) return;
    marque.classList.remove('visible', 'tete');
    void marque.offsetWidth; // relance l'animation
    marque.classList.add('visible');
    marque.classList.toggle('tete', tete);
  }

  /**
   * Chiffre de dégâts qui s'envole de la cible.
   * @param {number} valeur
   * @param {'vie'|'bouclier'|'tete'} genre
   * @param {number} x - position à l'écran (pixels)
   * @param {number} y
   */
  degats(valeur, genre, x, y) {
    const el = this.doc.createElement('div');
    el.className = `gain degats ${genre}`;
    el.textContent = String(valeur);
    el.style.left = `${x + (Math.random() - 0.5) * 30}px`;
    el.style.top = `${y}px`;
    el.addEventListener('animationend', () => el.remove());
    this.gains.append(el);
    while (this.gains.childElementCount > 12) this.gains.firstElementChild.remove();
  }

  /**
   * Compte à rebours de la marée (toujours visible), orange à l'approche
   * d'une montée, rouge pendant la montée.
   * @param {import('../maree.js').EtatMaree} etat
   * @param {number} alerte - secondes : en dessous, le bandeau passe à l'orange
   */
  maree(etat, alerte) {
    const zone = this.doc.getElementById('maree');
    if (!zone) return;
    let texte;
    if (etat.phase === 'attente') texte = `La marée monte dans ${formaterDuree(etat.restant)}`;
    else if (etat.phase === 'montee') texte = 'La marée monte !';
    else if (etat.finale === 'repit') texte = `Marée finale dans ${formaterDuree(etat.restant)}`;
    else texte = 'Marée finale : construis vers le haut !';
    this._texte('maree-texte', texte);
    this._texte('maree-palier', etat.phase === 'fin' ? 'Dernier palier' : `Palier ${etat.palier} / ${etat.nombrePaliers}`);
    const monte = etat.phase === 'montee' || etat.finale === 'montee';
    zone.classList.toggle('montee', monte);
    zone.classList.toggle('alerte', !monte && (etat.phase === 'attente' || etat.finale === 'repit') && etat.restant <= alerte);
  }

  /**
   * Voile bleu au bord de l'écran quand le joueur est dans l'eau.
   * @param {boolean} actif
   */
  voileEau(actif) {
    const voile = this.doc.getElementById('voile-eau');
    if (voile && voile.classList.contains('actif') !== actif) voile.classList.toggle('actif', actif);
  }

  /**
   * Invitation à ramasser (ou rien).
   * @param {null|{texte:string, couleur?:string}} objet
   */
  ramasser(objet) {
    const zone = this.doc.getElementById('ramasser');
    if (!zone) return;
    const cle = objet ? objet.texte : '';
    if (zone.dataset.cle === cle) return;
    zone.dataset.cle = cle;
    zone.hidden = !objet;
    if (!objet) return;
    const texte = this.doc.getElementById('ramasser-texte');
    texte.textContent = objet.texte;
    texte.style.color = objet.couleur || '';
  }

  /**
   * Met en évidence la pièce choisie et le matériau qui sera utilisé.
   * @param {null|'mur'|'rampe'|'plateforme'} piece
   * @param {null|'bois'|'pierre'|'metal'} materiau - null : pas assez de matériaux
   */
  construction(piece, materiau) {
    const texte = `${piece}|${materiau}`;
    if (texte === this.constructionAffichee) return;
    this.constructionAffichee = texte;
    for (const c of this.casesConstruction) c.classList.toggle('choisi', c.dataset.piece === piece);
    if (!this.titreConstruction) return;
    this.titreConstruction.textContent = materiau ? Hud.NOMS[materiau] : 'Pas assez';
    // Le bandeau ne passe au rouge que si l'on essaie de construire.
    this.titreConstruction.parentElement.classList.toggle('manque', !materiau && Boolean(piece));
  }

  /**
   * Affiche un message bref au centre de l'écran (2,5 secondes).
   * @param {string} texte
   */
  message(texte) {
    if (!this.messageJeu) return;
    this.messageJeu.textContent = texte;
    this.messageJeu.hidden = false;
    clearTimeout(this.minuterieMessage);
    this.minuterieMessage = setTimeout(() => { this.messageJeu.hidden = true; }, 2500);
  }

  /**
   * Met en évidence la case de l'objet en main.
   * @param {number} numero - 1, 2 ou 3
   */
  emplacement(numero) {
    for (const c of this.cases) c.classList.toggle('choisi', Number(c.dataset.emplacement) === numero);
  }

  /**
   * Met à jour les compteurs de matériaux ; celui qui augmente « saute ».
   * @param {{bois:number, pierre:number, metal:number}} stock
   */
  materiaux(stock) {
    for (const [materiau, nombre] of Object.entries(stock)) {
      if (this.affiche[materiau] === nombre) continue;
      const augmente = nombre > this.affiche[materiau];
      this.affiche[materiau] = nombre;
      this.nombres[materiau].textContent = String(nombre);
      if (augmente) {
        const ligne = this.lignes[materiau];
        // Relancer l'animation : on retire la classe, on force le
        // navigateur à recalculer, puis on la remet.
        ligne.classList.remove('gagne');
        void ligne.offsetWidth;
        ligne.classList.add('gagne');
      }
    }
  }

  /**
   * Affiche l'objet visé sous le viseur (ou rien).
   * @param {null | {nom:string, pv:number, pvMax:number}} ressource - objet récoltable visé, à portée
   */
  cible(ressource) {
    const texte = ressource ? `${ressource.nom}|${ressource.pv}|${ressource.pvMax}` : null;
    if (texte === this.cibleAffichee) return;
    this.cibleAffichee = texte;
    this.viseur.classList.toggle('a-portee', Boolean(ressource));
    this.cibleZone.hidden = !ressource;
    if (ressource) {
      this.cibleNom.textContent = ressource.nom;
      this.cibleReste.style.width = `${Math.round((100 * ressource.pv) / ressource.pvMax)}%`;
    }
  }

  /**
   * Fait s'envoler un « +8 » depuis un point de l'écran.
   * @param {'bois'|'pierre'|'metal'} materiau
   * @param {number} quantite
   * @param {number} x - position à l'écran (pixels)
   * @param {number} y
   */
  gain(materiau, quantite, x, y) {
    const el = this.doc.createElement('div');
    el.className = 'gain';
    el.dataset.materiau = materiau;
    el.textContent = quantite > 0 ? `+${quantite}` : 'Plein !';
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.addEventListener('animationend', () => el.remove());
    this.gains.append(el);
    // Sécurité : jamais plus de 8 textes à la fois.
    while (this.gains.childElementCount > 8) this.gains.firstElementChild.remove();
  }
}
