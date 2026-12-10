/**
 * Calculs d'affichage : totaux, progression, colonnes filtrées et triées.
 *
 * Ces fonctions ne produisent pas de HTML : elles renvoient des données que l'interface se contente d'afficher.
 * C'est ce qui permet de les tester sans navigateur.
 */
import { AMOUNT_REVEALING_PERSON_SORTS, NO_BUDGET_SORT_VALUE } from '../config.js';
import { totalFees } from './orders.js';
import { isGiftLate } from './shipping.js';
import { isDelivered, isWrapped, statusIndex } from './status.js';

/** Somme des prix d'une liste de cadeaux. */
export function sumPrices(items) {
  return items.reduce((total, item) => total + (Number(item.price) || 0), 0);
}

/**
 * Chiffres de la bande du haut.
 * @param {{people: Array, items: Array}} data
 * @param {string} today Date du jour (AAAA-MM-JJ)
 */
export function summarize(data, today) {
  const { people, items } = data;
  const budget = people.reduce((total, p) => total + (Number(p.budget) || 0), 0);
  const planned = sumPrices(items);
  const delivered = items.filter(isDelivered).length;
  const wrapped = items.filter(isWrapped).length;
  const count = items.length;
  return {
    count,
    delivered, // livrés ou emballés
    wrapped,
    deliveredRatio: count ? delivered / count : 0,
    wrappedRatio: count ? wrapped / count : 0,
    planned,
    fees: totalFees(data), // frais de commandes : à part, jamais dans les budgets
    hasOrders: data.orders.length > 0,
    budget,
    budgetRatio: budget ? Math.min(1, planned / budget) : 0,
    overBudget: budget > 0 && planned > budget,
    lateItems: items.filter((i) => isGiftLate(data, i, today)),
    allWrapped: count > 0 && wrapped === count,
  };
}

/** Un cadeau correspond à la recherche (nom, magasin ou notes). */
export function giftMatches(item, query) {
  return `${item.name} ${item.store} ${item.notes}`.toLowerCase().includes(query);
}

const PERSON_COMPARATORS = {
  add: null,
  alpha: (a, b) => a.person.name.localeCompare(b.person.name),
  cost: (a, b) => b.total - a.total,
  left: (a, b) => remaining(a) - remaining(b),
  prog: (a, b) => progress(a) - progress(b),
};

const remaining = (col) => (col.person.budget ? col.person.budget - col.total : NO_BUDGET_SORT_VALUE);
const progress = (col) => (col.all.length ? col.all.filter(isDelivered).length / col.all.length : 1);

/** Comparateurs de cadeaux. `etaOf` donne la date de livraison estimée (celle du colis). */
const giftComparators = (etaOf) => ({
  status: (a, b) => statusIndex(a.status) - statusIndex(b.status),
  alpha: (a, b) => a.name.localeCompare(b.name),
  price: (a, b) => (Number(b.price) || 0) - (Number(a.price) || 0),
  eta: (a, b) => (etaOf(a) || '9').localeCompare(etaOf(b) || '9'),
});

/**
 * Colonnes à afficher : une par personne, filtrées par la recherche et triées.
 *
 * @param {{people: Array, items: Array}} data
 * @param {object} options
 * @param {string} [options.query] Recherche saisie
 * @param {string} [options.personSort] 'add' | 'alpha' | 'cost' | 'left' | 'prog'
 * @param {string} [options.giftSort] 'status' | 'alpha' | 'price' | 'eta'
 * @param {boolean} [options.discreet] Mode discret : la recherche ne porte que sur les prénoms,
 *        et les tris qui révéleraient des montants sont ignorés
 * @param {string} options.today Date du jour (AAAA-MM-JJ)
 * Chaque cadeau affiché est accompagné de son colis (ou null) : { item, late, parcel }.
 */
export function buildColumns(data, { query = '', personSort = 'add', giftSort = 'status', discreet = false, today }) {
  const q = query.trim().toLowerCase();
  const pSort = discreet && AMOUNT_REVEALING_PERSON_SORTS.includes(personSort) ? 'add' : personSort;
  const gSort = discreet ? 'status' : giftSort;

  let columns = data.people.map((person) => {
    const all = data.items.filter((i) => i.pid === person.id);
    const total = sumPrices(all);
    return {
      person,
      all,
      total,
      overBudget: person.budget > 0 && total > person.budget,
      budgetRatio: person.budget ? Math.min(1, total / person.budget) : 0,
      nameMatches: person.name.toLowerCase().includes(q),
    };
  });

  const matches = (item) => !discreet && giftMatches(item, q);
  columns = columns.filter((c) => !q || c.nameMatches || c.all.some(matches));
  if (PERSON_COMPARATORS[pSort]) columns.sort(PERSON_COMPARATORS[pSort]);

  const parcels = new Map(data.parcels.map((p) => [p.id, p]));
  const compareGifts = giftComparators((item) => parcels.get(item.parcelId)?.eta)[gSort];
  return columns.map((c) => {
    const visible = !q || c.nameMatches ? c.all : c.all.filter(matches);
    // Les cadeaux emballés vont toujours en bas de liste.
    const items = visible
      .slice()
      .sort((a, b) => Number(isWrapped(a)) - Number(isWrapped(b)) || compareGifts(a, b))
      .map((item) => ({ item, late: isGiftLate(data, item, today), parcel: parcels.get(item.parcelId) ?? null }));
    return { ...c, items };
  });
}
