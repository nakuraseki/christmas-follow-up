/**
 * Règles sur les cadeaux : création, modification, suppression, copie.
 * Toutes les fonctions modifient l'objet `data` reçu (celui de la session, via session.change()).
 */
import { SHOPS, STATUS } from '../config.js';
import { newId } from '../lib/ids.js';
import { pruneEmptyParcels } from './shipping.js';
import { nextStatus } from './status.js';

/**
 * Champs d'un cadeau saisis dans le formulaire.
 * Le suivi (transporteur, numéro, date estimée) n'en fait pas partie : il est porté par le colis (voir shipping.js).
 */
export const GIFT_FIELDS = ['name', 'pid', 'price', 'store', 'url', 'status', 'notes'];

/**
 * Nettoie une saisie de formulaire : textes sans espaces superflus, prix et destinataire en nombres.
 * @param {Record<string, any>} input
 */
export function normalizeGiftInput(input) {
  const gift = {};
  for (const field of GIFT_FIELDS) gift[field] = String(input[field] ?? '').trim();
  gift.price = parseFloat(gift.price) || 0;
  gift.pid = Number(gift.pid);
  return gift;
}

/** Ajoute un cadeau et renvoie le cadeau créé. */
export function addGift(data, input, makeId = newId) {
  const gift = { id: makeId(), ...normalizeGiftInput(input), parcelId: null, orderId: null };
  data.items.push(gift);
  return gift;
}

/** Modifie un cadeau existant. Renvoie le cadeau, ou undefined s'il n'existe pas. */
export function updateGift(data, id, input) {
  const gift = data.items.find((i) => i.id === id);
  if (gift) Object.assign(gift, normalizeGiftInput(input));
  return gift;
}

/** Supprime un cadeau (et son colis s'il n'a plus aucun cadeau). */
export function removeGift(data, id) {
  data.items = data.items.filter((i) => i.id !== id);
  pruneEmptyParcels(data);
}

/** Change seulement le statut d'un cadeau (mode discret). */
export function setGiftStatus(data, id, status) {
  const gift = data.items.find((i) => i.id === id);
  if (gift) gift.status = status;
}

/** Passe un cadeau à l'étape suivante. Renvoie vrai si le statut a changé. */
export function advanceGift(data, id) {
  const gift = data.items.find((i) => i.id === id);
  if (!gift) return false;
  const next = nextStatus(gift.status);
  if (next === gift.status) return false;
  gift.status = next;
  return true;
}

/**
 * Brouillon d'une copie de cadeau : mêmes nom, prix, magasin, lien et notes,
 * mais sans colis, à acheter. Le nom n'est pas modifié.
 * @param {object} gift Cadeau d'origine
 */
export function duplicateDraft(gift) {
  return {
    pid: gift.pid,
    name: gift.name,
    price: gift.price,
    store: gift.store,
    url: gift.url,
    notes: gift.notes,
    status: STATUS.toBuy,
    parcelId: null,
  };
}

/**
 * Devine le nom du magasin à partir d'un lien produit ("https://www.amazon.fr/…" → "Amazon").
 * @returns {string} chaîne vide si le lien est invalide
 */
export function shopFromUrl(url) {
  try {
    const parts = new URL(String(url).trim()).hostname.replace(/^www\./, '').split('.');
    const second = parts[parts.length - 2];
    // « exemple.co.uk » : le nom est devant « co » ou « com ».
    const name = ['co', 'com'].includes(second) && parts.length > 2 ? parts[parts.length - 3] : second || parts[0];
    return SHOPS[name] || name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    return '';
  }
}

/** Le lien est une adresse web utilisable (http ou https). */
export function isWebUrl(url) {
  return /^https?:\/\//.test(url ?? '');
}
