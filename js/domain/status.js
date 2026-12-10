/**
 * Règles sur les statuts d'un cadeau (idée → … → emballé).
 */
import { LATE_STATUSES, STATUS, STATUSES } from '../config.js';

/** Position d'un statut dans la liste (-1 si inconnu). */
export function statusIndex(key) {
  return STATUSES.findIndex((s) => s.key === key);
}

/** Libellé affiché d'un statut ("💡 Idée" si inconnu). */
export function statusLabel(key) {
  return STATUSES[Math.max(0, statusIndex(key))].label;
}

/** Le cadeau est livré ou déjà emballé. */
export function isDelivered(item) {
  return statusIndex(item.status) >= statusIndex(STATUS.delivered);
}

/** Le cadeau est emballé. */
export function isWrapped(item) {
  return item.status === STATUS.wrapped;
}

/** Statut suivant dans la liste ; reste inchangé sur le dernier. */
export function nextStatus(key) {
  const index = statusIndex(key);
  return index < STATUSES.length - 1 ? STATUSES[index + 1].key : key;
}

/**
 * Livraison en retard : commandé ou expédié, avec une date estimée déjà passée.
 * @param {{status: string, eta?: string}} item
 * @param {string} today Date du jour au format AAAA-MM-JJ
 */
export function isLate(item, today) {
  return LATE_STATUSES.includes(item.status) && Boolean(item.eta) && item.eta < today;
}
