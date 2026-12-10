/**
 * Migrations des données.
 *
 * Chaque version du format des données a une migration qui la fait passer à la suivante.
 * Pour changer la structure des données un jour : incrémenter SCHEMA_VERSION dans config.js,
 * ajouter une entrée dans MIGRATIONS, et écrire un test dans tests/migrations.test.js.
 *
 * Historique :
 *   1 (sans champ "schema") : cadeaux avec le nom de la personne en texte ("person"), budget global.
 *   2 : personnes (people) avec budget propre, cadeaux rattachés par "pid".
 *   3 : colis (parcels) et commandes (orders). Le suivi (transporteur, numéro, date estimée) quitte
 *       le cadeau pour aller sur son colis ; le cadeau pointe vers lui par "parcelId" (et vers
 *       sa commande par "orderId").
 */
import { SCHEMA_VERSION } from '../config.js';
import { cloneJson } from '../lib/canonical.js';
import { newId } from '../lib/ids.js';

/** Nom de la personne créée pour les anciens cadeaux sans destinataire. */
const FALLBACK_PERSON = 'Divers';

/**
 * Données vides, pour un premier lancement.
 * @returns {{schema: number, people: Array, items: Array, parcels: Array, orders: Array}}
 */
export function emptyData() {
  return { schema: SCHEMA_VERSION, people: [], items: [], parcels: [], orders: [] };
}

/** Statut de colis correspondant au statut d'un cadeau, pour convertir l'ancien suivi. */
const parcelStatusFromGift = (status) =>
  status === 'livre' || status === 'emballe' ? 'livre' : status === 'expedie' ? 'expedie' : 'attendu';
const PARCEL_RANK = { attendu: 0, expedie: 1, livre: 2 };

/**
 * Migrations : la clé est la version de départ, la fonction renvoie les données de la version suivante.
 * Chaque fonction peut modifier l'objet qu'elle reçoit (c'est déjà une copie).
 */
const MIGRATIONS = {
  1: (data, makeId) => {
    for (const item of data.items) {
      if (item.pid != null) continue; // déjà au nouveau format
      const name = String(item.person ?? '').trim() || FALLBACK_PERSON;
      let person = data.people.find((p) => p.name === name);
      if (!person) {
        person = { id: makeId(), name, budget: 0 };
        data.people.push(person);
      }
      item.pid = person.id;
      delete item.person;
    }
    delete data.budget;
    data.schema = 2;
    return data;
  },

  // 2 → 3 : le suivi des cadeaux devient des colis. Deux cadeaux avec le même numéro de suivi
  // (et le même transporteur) partagent un seul colis ; la commande n'est pas devinée.
  2: (data, makeId) => {
    const parcels = [];
    const byNumber = new Map();
    for (const item of data.items) {
      const carrier = String(item.carrier ?? '').trim();
      const number = String(item.track ?? '').trim();
      const eta = String(item.eta ?? '').trim();
      delete item.carrier;
      delete item.track;
      delete item.eta;
      item.parcelId = null;
      item.orderId = null;
      if (!carrier && !number && !eta) continue;

      const status = parcelStatusFromGift(item.status);
      const key = number ? `${carrier}|${number.toLowerCase()}` : null;
      let parcel = key ? byNumber.get(key) : undefined;
      if (!parcel) {
        parcel = { id: makeId(), label: '', carrier, number, eta, status };
        parcels.push(parcel);
        if (key) byNumber.set(key, parcel);
      } else {
        // Plusieurs cadeaux dans le même colis : il est aussi avancé que le plus avancé d'entre eux.
        if (PARCEL_RANK[status] > PARCEL_RANK[parcel.status]) parcel.status = status;
        if (!parcel.eta && eta) parcel.eta = eta;
      }
      item.parcelId = parcel.id;
    }
    data.parcels = parcels;
    data.orders = [];
    data.schema = 3;
    return data;
  },

  // 3 → 4 : un colis appartient à une commande (`parcel.orderId`). Rien à deviner pour la plupart des données :
  // on reprend la commande du premier cadeau du colis qui en a une, et tous ses cadeaux la suivent.
  3: (data) => {
    for (const parcel of data.parcels) {
      const gifts = data.items.filter((i) => i.parcelId === parcel.id);
      parcel.orderId = gifts.find((g) => g.orderId != null)?.orderId ?? null;
      for (const gift of gifts) gift.orderId = parcel.orderId;
    }
    data.schema = 4;
    return data;
  },
};

/**
 * Met des données de n'importe quelle version au format actuel. Ne modifie pas l'original.
 * @param {unknown} raw Données déchiffrées (ou null / undefined pour un premier lancement)
 * @param {() => number} [makeId] Générateur d'identifiants (injectable pour les tests)
 * @returns {{schema: number, people: Array, items: Array, parcels: Array, orders: Array}}
 * @throws {Error} si les données viennent d'une version plus récente de l'application
 */
export function migrate(raw, makeId = newId) {
  if (raw == null) return emptyData();
  const data = cloneJson(raw);
  data.people = Array.isArray(data.people) ? data.people : [];
  data.items = Array.isArray(data.items) ? data.items : [];
  data.parcels = Array.isArray(data.parcels) ? data.parcels : [];
  data.orders = Array.isArray(data.orders) ? data.orders : [];

  let version = Number(data.schema) || 1;
  if (version > SCHEMA_VERSION) {
    throw new Error('Ces données viennent d’une version plus récente de l’application.');
  }
  while (version < SCHEMA_VERSION) {
    const step = MIGRATIONS[version];
    if (!step) throw new Error(`Migration manquante pour la version ${version}.`);
    step(data, makeId);
    version = data.schema;
  }
  return data;
}
