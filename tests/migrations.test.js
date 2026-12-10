import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyData, migrate } from '../js/state/migrations.js';
import { SCHEMA_VERSION } from '../js/config.js';

const counter = () => {
  let n = 100;
  return () => ++n;
};

test('premier lancement : données vides au format actuel', () => {
  assert.deepEqual(migrate(null), emptyData());
  assert.equal(emptyData().schema, SCHEMA_VERSION);
});

test('version 1 : les noms de personnes en texte deviennent des personnes, sans doublon', () => {
  const old = {
    budget: 500,
    items: [
      { id: 1, name: 'Livre', person: 'Maman', price: 10 },
      { id: 2, name: 'Écharpe', person: ' Maman ', price: 20 },
      { id: 3, name: 'Jeu', person: 'Léo', price: 30 },
      { id: 4, name: 'Chocolat', person: '', price: 5 },
    ],
  };
  const result = migrate(old, counter());
  assert.equal(result.schema, SCHEMA_VERSION);
  assert.deepEqual(result.people.map((p) => p.name), ['Maman', 'Léo', 'Divers']);
  assert.equal(result.items[0].pid, result.items[1].pid);
  assert.notEqual(result.items[0].pid, result.items[2].pid);
  assert.equal(result.items[3].pid, result.people[2].id);
  assert.ok(result.items.every((i) => !('person' in i)));
  assert.ok(!('budget' in result), 'l’ancien budget global disparaît');
  assert.ok(result.people.every((p) => p.budget === 0));
});

test('version 1 : aucune donnée n’est perdue', () => {
  const old = { items: [{ id: 1, name: 'A', person: 'X', price: 12.5, url: 'https://a.fr', notes: 'n', track: '123', eta: '2026-12-20' }] };
  const [item] = migrate(old).items;
  assert.equal(item.price, 12.5);
  assert.equal(item.url, 'https://a.fr');
  assert.equal(item.track, '123');
  assert.equal(item.eta, '2026-12-20');
});

test('données actuelles sans champ schema (fichiers d’avant la refonte) : conservées et marquées version 2', () => {
  const current = {
    people: [{ id: 7, name: 'Papa', budget: 80, bg: 'bleu', fg: 'creme' }],
    items: [{ id: 8, name: 'Casque', pid: 7, price: 60, status: 'commande' }],
  };
  const result = migrate(current);
  assert.equal(result.schema, SCHEMA_VERSION);
  assert.deepEqual(result.people, current.people);
  assert.deepEqual(result.items, current.items);
});

test('la migration ne modifie pas l’original et est idempotente', () => {
  const old = { items: [{ id: 1, name: 'A', person: 'X' }] };
  const snapshot = JSON.stringify(old);
  const once = migrate(old, counter());
  assert.equal(JSON.stringify(old), snapshot);
  assert.deepEqual(migrate(once), once);
});

test('des données d’une version plus récente sont refusées', () => {
  assert.throws(() => migrate({ schema: SCHEMA_VERSION + 1, people: [], items: [] }), /plus récente/);
});

test('des tableaux manquants sont recréés', () => {
  const result = migrate({});
  assert.deepEqual(result.people, []);
  assert.deepEqual(result.items, []);
});
