/**
 * Règles sur les personnes. Les fonctions modifient l'objet `data` reçu.
 */
import { newId } from '../lib/ids.js';
import { pruneEmptyParcels } from './shipping.js';

/**
 * Nettoie une saisie de formulaire de personne.
 * @param {{name?: string, budget?: any, bg?: string, fg?: string}} input
 */
export function normalizePersonInput(input) {
  return {
    name: String(input.name ?? '').trim(),
    budget: parseFloat(input.budget) || 0,
    bg: input.bg || '',
    fg: input.fg || 'auto',
  };
}

/** Ajoute une personne et la renvoie. Refuse un prénom vide. */
export function addPerson(data, input, makeId = newId) {
  const fields = normalizePersonInput(input);
  if (!fields.name) throw new Error('Le prénom est obligatoire.');
  const person = { id: makeId(), ...fields };
  data.people.push(person);
  return person;
}

/** Modifie une personne. Renvoie la personne, ou undefined si elle n'existe pas. */
export function updatePerson(data, id, input) {
  const fields = normalizePersonInput(input);
  if (!fields.name) throw new Error('Le prénom est obligatoire.');
  const person = data.people.find((p) => p.id === id);
  if (person) Object.assign(person, fields);
  return person;
}

/** Supprime une personne et tous ses cadeaux (ainsi que les colis qui deviennent vides). */
export function removePerson(data, id) {
  data.people = data.people.filter((p) => p.id !== id);
  data.items = data.items.filter((i) => i.pid !== id);
  pruneEmptyParcels(data);
}
