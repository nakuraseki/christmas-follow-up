/**
 * Génère un identifiant numérique unique : l'heure en millisecondes suivie de trois chiffres aléatoires.
 * Reste sous 2^53, donc sûr comme nombre JavaScript et dans le JSON.
 * @returns {number}
 */
export function newId() {
  return Date.now() * 1000 + Math.floor(Math.random() * 1000);
}
