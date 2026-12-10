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
 */
import { SCHEMA_VERSION } from '../config.js';
import { cloneJson } from '../lib/canonical.js';
import { newId } from '../lib/ids.js';

/** Nom de la personne créée pour les anciens cadeaux sans destinataire. */
const FALLBACK_PERSON = 'Divers';

/**
 * Données vides, pour un premier lancement.
 * @returns {{schema: number, people: Array, items: Array}}
 */
export function emptyData() {
  return { schema: SCHEMA_VERSION, people: [], items: [] };
}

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
};

/**
 * Met des données de n'importe quelle version au format actuel. Ne modifie pas l'original.
 * @param {unknown} raw Données déchiffrées (ou null / undefined pour un premier lancement)
 * @param {() => number} [makeId] Générateur d'identifiants (injectable pour les tests)
 * @returns {{schema: number, people: Array, items: Array}}
 * @throws {Error} si les données viennent d'une version plus récente de l'application
 */
export function migrate(raw, makeId = newId) {
  if (raw == null) return emptyData();
  const data = cloneJson(raw);
  data.people = Array.isArray(data.people) ? data.people : [];
  data.items = Array.isArray(data.items) ? data.items : [];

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
