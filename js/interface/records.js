/**
 * records.js — Les meilleurs résultats du joueur, gardés dans le navigateur
 * (localStorage, comme les préférences : rien n'est envoyé sur Internet).
 *
 * On retient : le nombre de parties jouées et de victoires, le meilleur
 * rang, le record d'éliminations en une partie et la plus longue survie.
 */

const CLE = 'hauteMaree.records';

/** Valeurs de départ (aucune partie jouée). */
export const RECORDS_VIDES = Object.freeze({
  parties: 0,
  victoires: 0,
  meilleurRang: null,      // 1 = victoire ; null tant qu'aucune partie n'est finie
  plusEliminations: 0,
  plusLongueSurvie: 0,     // secondes
});

/** Remet une valeur lue dans les clous (une donnée abîmée redevient la valeur de départ). */
function nettoyer(lu) {
  const entier = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  return {
    parties: entier(lu.parties),
    victoires: entier(lu.victoires),
    meilleurRang: Number.isInteger(lu.meilleurRang) && lu.meilleurRang >= 1 ? lu.meilleurRang : null,
    plusEliminations: entier(lu.plusEliminations),
    plusLongueSurvie: typeof lu.plusLongueSurvie === 'number' && lu.plusLongueSurvie >= 0 ? lu.plusLongueSurvie : 0,
  };
}

/**
 * Lit les records enregistrés.
 * @param {Storage} [stockage]
 */
export function lireRecords(stockage = globalThis.localStorage) {
  try {
    const lu = JSON.parse(stockage.getItem(CLE) || '{}');
    return nettoyer(lu && typeof lu === 'object' ? lu : {});
  } catch {
    return { ...RECORDS_VIDES };
  }
}

/**
 * Enregistre les records (échoue en silence si le navigateur l'interdit).
 * @param {object} records
 * @param {Storage} [stockage]
 */
export function enregistrerRecords(records, stockage = globalThis.localStorage) {
  try {
    stockage.setItem(CLE, JSON.stringify(records));
  } catch {
    /* stockage indisponible : le jeu continue */
  }
}

/**
 * Ajoute le résultat d'une partie aux records.
 * @param {object} records - records actuels (non modifiés)
 * @param {{victoire:boolean, rang:number, eliminations:number, temps:number}} resultat
 * @returns {{records: object, nouveaux: string[]}} les records mis à jour, et
 *          la liste des records battus ('rang', 'eliminations', 'survie')
 */
export function ajouterResultat(records, resultat) {
  const r = { ...records };
  const nouveaux = [];
  r.parties += 1;
  if (resultat.victoire) r.victoires += 1;
  if (r.meilleurRang === null || resultat.rang < r.meilleurRang) {
    // Un premier résultat n'est pas un « record battu » (rien à battre).
    if (r.meilleurRang !== null) nouveaux.push('rang');
    r.meilleurRang = resultat.rang;
  }
  if (resultat.eliminations > r.plusEliminations) {
    if (r.plusEliminations > 0) nouveaux.push('eliminations');
    r.plusEliminations = resultat.eliminations;
  }
  if (resultat.temps > r.plusLongueSurvie) {
    if (r.plusLongueSurvie > 0) nouveaux.push('survie');
    r.plusLongueSurvie = resultat.temps;
  }
  return { records: r, nouveaux };
}

const CLE_DEFIS = 'hauteMaree.defis';

/**
 * Meilleurs résultats sur chaque défi : { "334": {rang, total, eliminations, temps}, … }.
 * @param {Storage} [stockage]
 */
export function lireDefis(stockage = globalThis.localStorage) {
  try {
    const lu = JSON.parse(stockage.getItem(CLE_DEFIS) || '{}');
    return lu && typeof lu === 'object' && !Array.isArray(lu) ? lu : {};
  } catch {
    return {};
  }
}

/**
 * Retient le résultat d'un défi s'il est meilleur que le précédent. On ne
 * garde que les 60 derniers défis joués (deux mois).
 * @param {number} numero
 * @param {{rang:number, total:number, eliminations:number, temps:number}} resultat
 * @param {(a:object, b:object) => boolean} meilleurQue
 * @param {Storage} [stockage]
 * @returns {{meilleur: object, nouveau: boolean}}
 */
export function enregistrerDefi(numero, resultat, meilleurQue, stockage = globalThis.localStorage) {
  const defis = lireDefis(stockage);
  const ancien = defis[numero];
  const r = { rang: resultat.rang, total: resultat.total, eliminations: resultat.eliminations, temps: resultat.temps };
  const nouveau = meilleurQue(r, ancien);
  if (nouveau) defis[numero] = r;
  const numeros = Object.keys(defis).map(Number).sort((a, b) => b - a);
  for (const n of numeros.slice(60)) delete defis[n];
  try {
    stockage.setItem(CLE_DEFIS, JSON.stringify(defis));
  } catch {
    /* stockage indisponible : le jeu continue */
  }
  return { meilleur: defis[numero] || r, nouveau: nouveau && Boolean(ancien) };
}

/** Écrit un rang à la française : 1er, 2e, 3e… */
export function texteRang(rang) {
  return rang === 1 ? '1er' : `${rang}e`;
}
