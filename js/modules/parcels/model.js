/**
 * Un colis : { id, label, carrier, number, eta, status }.
 *   label   : nom libre (facultatif), ex. « Commande Amazon du 3 déc. »
 *   carrier : clé du transporteur (voir carriers.js), ou ""
 *   number  : numéro de suivi
 *   eta     : date de livraison estimée, AAAA-MM-JJ, ou ""
 *   status  : "attendu" | "expedie" | "livre"
 */
import { CARRIERS } from './carriers.js';
import { PARCEL_STATUS, isParcelStatus } from './status.js';

/** Identifiant par défaut (le module ne dépend d'aucun autre fichier du projet). */
let lastId = 0;
export function defaultId() {
  const id = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  lastId = id > lastId ? id : lastId + 1;
  return lastId;
}

/**
 * Nettoie une saisie : textes sans espaces superflus, statut valide ("attendu" par défaut).
 * @param {Record<string, any>} input
 */
export function normalizeParcelInput(input) {
  const text = (value) => String(value ?? '').trim();
  return {
    label: text(input.label),
    carrier: text(input.carrier),
    number: text(input.number),
    eta: text(input.eta),
    status: isParcelStatus(input.status) ? input.status : PARCEL_STATUS.expected,
  };
}

/**
 * Titre lisible d'un colis : son nom, sinon « Transporteur numéro ».
 * @param {{label?: string, carrier?: string, number?: string}} parcel
 */
export function parcelTitle(parcel) {
  if (parcel.label) return parcel.label;
  const carrier = CARRIERS.find((c) => c.key === parcel.carrier);
  const parts = [carrier && carrier.key ? carrier.label : '', parcel.number].filter(Boolean);
  return parts.join(' ') || 'Colis sans numéro';
}

/**
 * Colis en retard : date estimée dépassée et pas encore livré.
 * @param {{eta?: string, status: string}} parcel
 * @param {string} today Date du jour (AAAA-MM-JJ)
 */
export function isParcelLate(parcel, today) {
  return Boolean(parcel.eta) && parcel.eta < today && parcel.status !== PARCEL_STATUS.delivered;
}
