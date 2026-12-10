/**
 * Commandes : un magasin, des frais, et les cadeaux achetés ensemble.
 *
 * Une commande regroupe des cadeaux (`gift.orderId`). Ses frais (livraison et autres) lui appartiennent :
 * ils ne sont jamais ajoutés au budget d'une personne ni répartis entre elles.
 * Les cadeaux d'une commande sont répartis dans des colis (voir shipping.js) ou « pas encore expédiés ».
 *
 * Les fonctions modifient `data` ; celles qui déplacent des cadeaux renvoient les identifiants de ceux dont
 * le statut a changé, comme shipping.js.
 */
import { newId } from '../lib/ids.js';
import { addParcel } from '../modules/parcels/index.js';
import { assignGift } from './shipping.js';

/** Zones possibles pour un cadeau dans une commande. */
export const ZONE = { unshipped: 'none', newParcel: 'new' };

const sumPrices = (gifts) => gifts.reduce((total, g) => total + (Number(g.price) || 0), 0);
const money = (value) => Math.max(0, parseFloat(value) || 0);

/** Nettoie la saisie d'une commande. */
export function normalizeOrderInput(input) {
  return {
    store: String(input.store ?? '').trim(),
    shipping: money(input.shipping),
    otherFees: money(input.otherFees),
    notes: String(input.notes ?? '').trim(),
  };
}

export function findOrder(data, id) {
  return data.orders.find((o) => o.id === id);
}

export function addOrder(data, input, makeId = newId) {
  const order = { id: makeId(), ...normalizeOrderInput(input) };
  data.orders.push(order);
  return order;
}

export function updateOrder(data, id, input) {
  const order = findOrder(data, id);
  if (order) Object.assign(order, normalizeOrderInput(input));
  return order;
}

/** Supprime une commande. Ses cadeaux sont conservés, simplement sans commande. */
export function removeOrder(data, id) {
  data.orders = data.orders.filter((o) => o.id !== id);
  for (const gift of data.items) if (gift.orderId === id) gift.orderId = null;
}

/** Frais d'une commande (livraison + autres). */
export const orderFees = (order) => order.shipping + order.otherFees;

/** Frais de toutes les commandes. */
export const totalFees = (data) => data.orders.reduce((total, o) => total + orderFees(o), 0);

/** Cadeaux d'une commande. */
export const giftsOfOrder = (data, orderId) => data.items.filter((i) => i.orderId === orderId);

/** Rattache un cadeau à une commande (null pour le retirer). Une commande inconnue équivaut à null. */
export function setGiftOrder(data, giftId, orderId) {
  const gift = data.items.find((i) => i.id === giftId);
  if (!gift) return;
  const order = orderId == null ? null : findOrder(data, orderId);
  gift.orderId = order ? order.id : null;
}

/**
 * Ce que l'écran affiche pour une commande : ses cadeaux répartis par colis.
 * Un colis apparaît dans toutes les commandes dont il contient un cadeau (avec seulement les cadeaux de celle-ci).
 * @returns {{order: object, gifts: Array, giftTotal: number, fees: number,
 *            parcels: Array<{parcel: object, gifts: Array}>, unshipped: Array}}
 */
export function orderView(data, order) {
  const gifts = giftsOfOrder(data, order.id);
  const parcels = data.parcels
    .map((parcel) => ({ parcel, gifts: gifts.filter((g) => g.parcelId === parcel.id) }))
    .filter((zone) => zone.gifts.length > 0);
  const knownParcels = new Set(data.parcels.map((p) => p.id));
  return {
    order,
    gifts,
    giftTotal: sumPrices(gifts),
    fees: orderFees(order),
    parcels,
    unshipped: gifts.filter((g) => !knownParcels.has(g.parcelId)),
  };
}

/**
 * Déplace un cadeau d'une commande vers une zone de cette même commande.
 * @param {number} giftId
 * @param {number|'none'|'new'} zone identifiant d'un colis, `ZONE.unshipped` ou `ZONE.newParcel`
 * @returns {number[]} cadeaux dont le statut a changé
 */
export function moveGift(data, giftId, zone, makeId = newId) {
  const gift = data.items.find((i) => i.id === giftId);
  if (!gift || gift.orderId == null) return [];
  if (zone === ZONE.unshipped) return assignGift(data, giftId, null);
  if (zone === ZONE.newParcel) return assignGift(data, giftId, addParcel(data, {}, makeId).id);
  return assignGift(data, giftId, zone);
}
