import { CHRISTMAS } from '../config.js';

/**
 * Date du jour au format AAAA-MM-JJ, dans le fuseau horaire local
 * (et non UTC, qui décale la date en soirée en France).
 * @param {Date} [now]
 * @returns {string}
 */
export function todayISO(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/**
 * Nombre de jours avant le prochain Noël. Vaut 0 le jour de Noël.
 * @param {Date} [now]
 * @returns {number}
 */
export function daysUntilChristmas(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let christmas = new Date(now.getFullYear(), CHRISTMAS.month, CHRISTMAS.day);
  if (today > christmas) christmas = new Date(now.getFullYear() + 1, CHRISTMAS.month, CHRISTMAS.day);
  return Math.round((christmas - today) / 86400000);
}
