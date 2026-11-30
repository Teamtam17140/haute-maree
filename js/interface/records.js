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

/** Écrit un rang à la française : 1er, 2e, 3e… */
export function texteRang(rang) {
  return rang === 1 ? '1er' : `${rang}e`;
}
