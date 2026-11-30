/**
 * reglages.js — Toutes les valeurs d'équilibrage du jeu, au même endroit.
 *
 * Pourquoi : pour ajuster les sensations (vitesse, saut, sensibilité de la
 * souris…) sans fouiller dans le code. On change un nombre ici, on recharge
 * la page, et on ressent la différence.
 *
 * Unités : distances en mètres, durées en secondes, vitesses en mètres par
 * seconde, angles en degrés (convertis en radians là où on les utilise).
 */

export const REGLAGES = {
  /** Le personnage du joueur. */
  joueur: {
    vitesseCourse: 7,        // vitesse maximale au sol (m/s)
    accelerationSol: 90,     // m/s² : vitesse max atteinte en ~0,08 s → réactif
    freinageSol: 110,        // m/s² : arrêt en ~0,06 s → pas d'effet savonnette
    accelerationAir: 28,     // m/s² : on peut corriger sa trajectoire en l'air
    gravite: 30,             // m/s² : plus fort que la réalité, pour un saut vif
    hauteurSaut: 1.5,        // hauteur atteinte au sommet du saut (m)
    vitesseChuteMax: 40,     // on ne tombe jamais plus vite que ça (m/s)
    toleranceBord: 0.1,      // s : on peut encore sauter juste après le bord
    memoireSaut: 0.12,       // s : un appui juste avant l'atterrissage compte
    rayon: 0.4,              // largeur du personnage pour les collisions (m)
    taille: 1.8,             // hauteur du personnage (m)
    hauteurMarche: 0.35,     // petit obstacle franchi sans sauter (m)
    accrocheSol: 0.3,        // colle au sol en descente jusqu'à cet écart (m)
    penteMax: 46,            // degrés : au-delà, on glisse au lieu de monter
    longueurPas: 1.05,       // m parcourus entre deux bruits de pas (et le
                             //     balancement des jambes suit ce rythme)
  },

  /** La descente en parapluie, au début de la partie. */
  parapluie: {
    hauteur: 45,             // m au-dessus du point choisi au moment du saut
    chute: 4.5,              // m/s : vitesse de descente (45 m en 10 s)
    vitesse: 6,              // m/s : déplacement horizontal (ZQSD) pendant la descente
    acceleration: 14,        // m/s² : on dirige en douceur, comme sous un parapluie
  },

  /** La récolte à la pioche. */
  recolte: {
    cadence: 0.45,           // s entre deux coups (bouton maintenu = coups en rafale)
    delaiImpact: 0.11,       // s entre le clic et l'impact (le temps du geste)
    portee: 2.7,             // m entre la poitrine du personnage et l'objet frappé
    maxParMateriau: 999,     // stock maximal de chaque matériau
    // Pour chaque sorte d'objet : matériau obtenu, nombre de coups pour
    // le faire disparaître, quantité gagnée à chaque coup.
    objets: {
      palmier: { nom: 'Palmier', materiau: 'bois', coups: 4, gain: 6 },
      feuillu: { nom: 'Arbre', materiau: 'bois', coups: 5, gain: 8 },
      sapin: { nom: 'Sapin', materiau: 'bois', coups: 6, gain: 8 },
      rocher: { nom: 'Rocher', materiau: 'pierre', coups: 4, gain: 6 }, // + 2 coups par mètre de rayon
      tonneau: { nom: 'Tonneau', materiau: 'metal', coups: 3, gain: 6 },
      ancre: { nom: 'Ancre', materiau: 'metal', coups: 5, gain: 7 },
      coque: { nom: 'Coque rouillée', materiau: 'metal', coups: 8, gain: 8 },
    },
  },

  /** La construction (touches A, E, R). */
  construction: {
    tailleCase: 4,           // m : côté d'une case de la grille
    hauteurEtage: 3,         // m : hauteur d'un étage (et d'un mur)
    cout: 10,                // matériaux consommés par pièce
    epaisseurMur: 0.3,       // m : épaisseur des murs et des plateformes
    porteeChantier: 10,      // m : une nouvelle pièce s'aligne sur les pièces
                             //     posées à moins de cette distance
    delaiRafale: 0.06,       // s : clic maintenu = pose en rafale, à ce rythme
  },

  /**
   * Les armes : des lanceurs d'eau sous pression (violence cartoon).
   *  degats : par jet (ou par goutte pour la Bourrasque)
   *  plombs : nombre de gouttes par tir
   *  cadence : tirs par seconde
   *  chargeur : tirs avant de recharger ; recharge : durée (s)
   *  dispersion : écart du tir en degrés [à la hanche, en visant]
   *  chute : [début, fin, part restante] — au-delà de « début » mètres, les
   *          dégâts baissent jusqu'à « part restante » à « fin » mètres
   *  portee : au-delà, le jet se perd (m)
   *  recul : coup de caméra vers le haut à chaque tir (radians)
   *  zoom : grossissement en visant (1 = aucun)
   */
  armes: {
    clapotis: {
      nom: 'Le Clapotis', degats: 18, plombs: 1, cadence: 4, chargeur: 12, recharge: 1.4,
      dispersion: [1.6, 0.35], chute: [25, 60, 0.6], portee: 70, recul: 0.012, zoom: 1.35,
      munition: 'billes', couleurJet: '#7fd8ff',
    },
    bourrasque: {
      nom: 'La Bourrasque', degats: 9, plombs: 8, cadence: 1.1, chargeur: 5, recharge: 2.0,
      dispersion: [7, 5], chute: [6, 22, 0.25], portee: 30, recul: 0.045, zoom: 1.2,
      munition: 'grenaille', couleurJet: '#a6e9ff',
    },
    harpon: {
      nom: 'Le Harpon', degats: 75, plombs: 1, cadence: 0.8, chargeur: 1, recharge: 1.6,
      dispersion: [3, 0], chute: [80, 140, 0.8], portee: 150, recul: 0.04, zoom: 2.4,
      munition: 'harpons', couleurJet: '#e8fbff',
    },
  },

  /** Raretés : couleur, bonus de dégâts, rapidité de recharge, chance d'en trouver. */
  raretes: {
    commun: { nom: 'commun', couleur: '#a7b0ba', degats: 1, recharge: 1, chance: 45 },
    peuCommun: { nom: 'peu commun', couleur: '#5cc95a', degats: 1.1, recharge: 0.95, chance: 30 },
    rare: { nom: 'rare', couleur: '#3f8fe0', degats: 1.2, recharge: 0.9, chance: 18 },
    epique: { nom: 'épique', couleur: '#a35ce0', degats: 1.32, recharge: 0.85, chance: 7 },
  },

  /** Le combat. */
  combat: {
    multiplicateurTete: 1.5,   // tir à la tête
    gonflementParTir: 0.6,     // le viseur s'écarte à chaque tir (degrés)…
    retourDispersion: 2,       // … et se resserre à ce rythme (degrés par seconde) :
                               //     en tir continu, l'écart grandit peu à peu
    dispersionMouvement: 1.5,  // × en courant ; × 2 en l'air
    vitesseZoom: 12,           // rapidité du passage en visée
    porteeRamassage: 2.4,      // m : distance pour ramasser avec F
    munitionsMax: { billes: 120, grenaille: 30, harpons: 12 },
    // Munitions contenues dans une caisse (selon son genre).
    caisse: { billes: 24, grenaille: 10, harpons: 4 },
  },

  /** Les potions de bouclier (dans le butin, à boire avec F). */
  potions: {
    nombre: 10,              // potions posées dans l'île au début de la partie
    bouclier: 50,            // bouclier gagné en en buvant une (maximum : 100)
  },

  /** La santé. */
  sante: {
    vieMax: 100,
    bouclierMax: 100,
    bouclierDepart: 0,
  },

  /** Les mannequins d'entraînement (bouées sur piquet), près de la plage de départ. */
  mannequins: {
    vie: 150,
    bouclier: 50,
    reapparition: 3,           // s avant de réapparaître après élimination
  },

  /** Solidité des pièces construites, selon le matériau (points de vie). */
  solidite: { bois: 150, pierre: 300, metal: 450 },

  /**
   * La marée : après une phase calme, la mer monte par paliers. Avant
   * chaque palier, un compte à rebours ; puis l'eau monte en douceur.
   */
  maree: {
    calme: 90,               // s avant la première montée (le temps de s'équiper)
    attente: 45,             // s entre deux paliers
    montee: 20,              // s pour passer d'un palier au suivant
    niveaux: [2.5, 5, 9, 14, 19], // hauteur de l'eau à chaque palier (le sommet est à 23 m)
    alerte: 10,              // s : gong d'alerte avant chaque montée
    acceleration: 1,         // POUR TESTER : 6 = la marée va 6 fois plus vite
    // Marée finale : après le dernier palier et un répit, l'eau monte sans
    // fin, de plus en plus vite. La partie se termine donc toujours : il
    // faut empiler rampes et plateformes, jusqu'à manquer de matériaux.
    finale: {
      repit: 30,             // s au dernier palier avant que l'eau reparte
      vitesse: 0.12,         // m/s au départ (1 m toutes les 8 s)…
      hausse: 0.004,         // … et la vitesse grandit de 0,004 m/s chaque seconde
    },
  },

  /** L'eau et la nage. */
  eau: {
    degatsParSeconde: 5,     // perte de vie (bouclier d'abord) dans l'eau
    profondeurNage: 1.25,    // m d'eau au-dessus des pieds pour se mettre à nager
    vitesseNage: 4.2,        // m/s (plus lent qu'à pied : 7)
    sautNage: 8,             // m/s : petit bond pour remonter sur une rive ou une construction
    limiteLarge: 105,        // m du centre : on ne peut pas nager plus loin
  },

  /** Les sons (générés par le code, aucun fichier audio). */
  sons: {
    volumePas: 0.32,
    volumeSaut: 0.22,
    volumeAtterrissage: 0.5,
    volumeMer: 0.09,         // le ressac de fond, au niveau de la plage
    volumeFrappe: 0.5,       // coups de pioche
    volumeDestruction: 0.4,  // « pouf » quand un objet disparaît
    volumeConstruction: 0.45, // pose d'une pièce
    volumeTir: 0.45,          // tirs des lanceurs d'eau
    volumeTouche: 0.35,       // « tic » quand on touche une cible
    volumeFin: 0.4,           // petits airs de victoire et de défaite
    volumeBlesse: 0.5,        // « boum » sourd quand le joueur est touché
    volumeTension: 0.35,      // grondement de la marée finale (au plus fort)
    volumePasBots: 0.7,       // pas des bots (× volume des pas du joueur, atténué avec la distance)
  },

  /** Les bots (adversaires). */
  bots: {
    nombre: 10,
    distanceDepart: 30,      // m : ils apparaissent au moins à cette distance du joueur
    ecartDepart: 14,         // m : et au moins à cette distance les uns des autres
    reflexion: 0.3,          // s entre deux décisions (comme un temps de réaction)
    vitesseRotation: 9,      // radians par seconde : vitesse à laquelle ils se tournent
    distanceButin: 28,       // m : objets au sol qu'ils remarquent
    distanceRessource: 22,   // m : arbres, rochers… qu'ils vont récolter
    // Personnalités : chaque bot tire au hasard une valeur entre ces bornes.
    prudence: [12, 30],      // s d'avance avec lesquels ils fuient une montée de la marée
    objectifMateriaux: [60, 140], // matériaux récoltés pendant le calme
    curiosite: [0.3, 0.8],   // probabilité de choisir une maison comme but d'exploration
    // Agressivité (entre 0 et 1) : chance d'attaquer d'eux-mêmes un
    // adversaire repéré (sinon ils l'ignorent un moment), et part de leur
    // distance de vue à laquelle ils le font. Ils ripostent toujours si on
    // leur tire dessus. Plus haut = combats plus nombreux et plus tôt.
    agressivite: [0.3, 0.75],
    // La tension monte avec la marée : au 1er palier, ils n'attaquent que
    // de près (cette part de la distance), et de plus en plus loin ensuite.
    tensionDepart: 0.25,
    ignorer: 8,              // s pendant lesquels un adversaire épargné est ignoré
    // Rythme des éliminations : entre eux, les bots n'attaquent d'eux-mêmes
    // que tant que le nombre d'éliminés reste sous une courbe qui monte avec
    // la marée, de 0 au départ jusqu'à (nombre - survivantsVises) au dernier
    // palier. Le joueur, lui, peut toujours être attaqué.
    survivantsVises: 3,
    calmePacifique: true,    // pendant la phase calme du début, ils n'attaquent
                             // pas d'eux-mêmes (ils pillent ; ils ripostent)
    degatsEntreBots: 0.6,    // entre eux, les bots se font moins mal : la partie
                             // ne se joue pas sans le joueur (contre lui : 100 %)
    pause: [0.4, 2.2],       // s d'arrêt (regarder autour) en arrivant à un but
    margeEau: 1.5,           // m au-dessus du prochain niveau de la marée pour se sentir à l'abri
    distanceSons: 30,        // m : au-delà, on n'entend plus leurs coups de pioche
    distanceNom: 35,         // m : au-delà, leur nom n'est plus affiché

    /** Leur façon de combattre (communes à toutes les difficultés). */
    combat: {
      champVision: 160,      // degrés : ce qu'ils voient devant eux (pas dans leur dos)
      ouie: 35,              // m : ils entendent les tirs à cette distance et se retournent
      oubli: 4,              // s : une cible perdue de vue est oubliée au bout de ce temps
      // Distance qu'ils cherchent à garder selon leur arme [min, max] (m).
      distance: { clapotis: [8, 28], bourrasque: [2, 9], harpon: [22, 60] },
      rafale: [0.5, 1.4],    // s de tir d'affilée…
      pauseRafale: [0.35, 0.9], // … puis pause (ils réajustent leur visée)
      pas: [0.7, 1.6],       // s avant de changer de sens en se décalant de côté
      sauts: 0.35,           // sauts par seconde en moyenne pendant un combat
      vieAbri: 60,           // vie + bouclier sous laquelle ils pensent à s'abriter
      dureeAbri: 2.5,        // s passées derrière leur mur avant de repartir
      // Erreur de visée : elle se réduit de moitié en visant la même cible
      // pendant ce temps (s).
      concentration: 1.5,
    },

    /**
     * Les trois niveaux (choisis sur l'écran d'accueil).
     *  reaction : temps avant le premier tir sur une cible (s)
     *  erreur   : erreur de visée au départ (degrés), en plus de la dispersion de l'arme
     *  vue      : distance à laquelle ils repèrent un adversaire (m)
     *  abri     : chance de poser un mur quand ils sont touchés et affaiblis
     *  tete     : chance de viser la tête (à chaque rafale)
     */
    difficultes: {
      facile: { nom: 'Facile', reaction: 0.9, erreur: 9, vue: 35, abri: 0, tete: 0 },
      normal: { nom: 'Normal', reaction: 0.55, erreur: 5, vue: 50, abri: 0.4, tete: 0.1 },
      difficile: { nom: 'Difficile', reaction: 0.3, erreur: 2.5, vue: 65, abri: 0.8, tete: 0.35 },
    },
  },

  /** La caméra placée derrière l'épaule. */
  camera: {
    sensibilite: 0.0022,     // radians par pixel de souris
    distance: 4.2,           // recul derrière le personnage (m)
    hauteurPivot: 1.55,      // point visé : au niveau des épaules (m)
    decalageEpaule: 0.65,    // décalage à droite pour voir devant soi (m)
    distanceMin: 0.6,        // la caméra ne se colle jamais plus près (m)
    margeDecor: 0.3,         // garde ses distances avec le sol et les rochers
    vitesseRetour: 8,        // vitesse à laquelle elle reprend du recul
    inclinaisonMin: -70,     // degrés : regarder vers le bas
    inclinaisonMax: 60,      // degrés : regarder vers le haut
    champVision: 80,         // angle de vue horizontal (degrés), comme les
                             // jeux d'action à la 3e personne
    champVisionVerticalMax: 75, // limite sur écran étroit (degrés)
  },

  /** La forme de l'île. */
  ile: {
    rayon: 80,               // rayon moyen de l'île (m)
    etendue: 110,            // la grille du terrain va de -110 à +110 m
    pasGrille: 2,            // un point de relief tous les 2 m (low-poly)
    niveauMer: 0,            // hauteur de la surface de l'eau (m)
    nombreRochers: 42,
    graineRochers: 7,        // change ce nombre pour un autre placement
  },

  /**
   * Le défi du jour (voir defi.js) : difficulté des bots selon le jour de la
   * semaine, pour varier le plaisir. Case 0 = dimanche, 1 = lundi… 6 = samedi.
   * Valeurs possibles : 'facile', 'normal', 'difficile'.
   */
  defi: {
    difficulteParJour: ['difficile', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal'],
  },

  /** La boucle de calcul. */
  physique: {
    pas: 1 / 120,            // calcul par petits pas fixes de 1/120 s
    pasMaxParImage: 10,      // évite l'emballement après un gros ralentissement
  },
};
