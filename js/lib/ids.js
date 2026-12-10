let lastId = 0;

/**
 * Génère un identifiant numérique unique : l'heure en millisecondes suivie de trois chiffres aléatoires.
 * Toujours strictement croissant dans une même session, donc sans doublon même si on en crée
 * des dizaines dans la même milliseconde (ex. migration de données).
 * Reste sous 2^53, donc sûr comme nombre JavaScript et dans le JSON.
 * @returns {number}
 */
export function newId() {
  const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  lastId = id > lastId ? id : lastId + 1;
  return lastId;
}
