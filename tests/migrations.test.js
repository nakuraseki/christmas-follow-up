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

test('version 1 : aucune donnée n’est perdue (le suivi passe dans un colis)', () => {
  const old = { items: [{ id: 1, name: 'A', person: 'X', price: 12.5, url: 'https://a.fr', notes: 'n', carrier: 'ups', track: '123', eta: '2026-12-20' }] };
  const result = migrate(old, counter());
  const [item] = result.items;
  assert.equal(item.price, 12.5);
  assert.equal(item.url, 'https://a.fr');
  assert.equal(item.notes, 'n');
  assert.ok(!('track' in item) && !('eta' in item) && !('carrier' in item));
  assert.equal(result.parcels.length, 1);
  assert.deepEqual(
    [result.parcels[0].carrier, result.parcels[0].number, result.parcels[0].eta, item.parcelId],
    ['ups', '123', '2026-12-20', result.parcels[0].id],
  );
});

test('données actuelles sans champ schema (fichiers d’avant la refonte) : conservées et marquées à la version actuelle', () => {
  const current = {
    people: [{ id: 7, name: 'Papa', budget: 80, bg: 'bleu', fg: 'creme' }],
    items: [{ id: 8, name: 'Casque', pid: 7, price: 60, status: 'commande' }],
  };
  const result = migrate(current);
  assert.equal(result.schema, SCHEMA_VERSION);
  assert.deepEqual(result.people, current.people);
  assert.deepEqual(result.items, [{ ...current.items[0], parcelId: null, orderId: null }]);
  assert.deepEqual([result.parcels, result.orders], [[], []]);
});

const v2 = (items) => ({ schema: 2, people: [{ id: 1, name: 'P', budget: 0 }], items: items.map((i, n) => ({ id: 10 + n, pid: 1, name: 'g' + n, ...i })) });

test('v2 → v3 : les cadeaux au même numéro de suivi partagent un colis', () => {
  const r = migrate(v2([
    { carrier: 'ups', track: 'ABC', status: 'commande' },
    { carrier: 'ups', track: 'abc', status: 'expedie', eta: '2026-12-20' },
    { carrier: 'dhl', track: 'ABC', status: 'commande' },
  ]), counter());
  assert.equal(r.parcels.length, 2, 'même numéro mais autre transporteur = autre colis');
  assert.equal(r.items[0].parcelId, r.items[1].parcelId);
  assert.notEqual(r.items[0].parcelId, r.items[2].parcelId);
  const shared = r.parcels.find((p) => p.id === r.items[0].parcelId);
  assert.equal(shared.status, 'expedie', 'statut = le plus avancé');
  assert.equal(shared.eta, '2026-12-20', 'première date non vide conservée');
});

test('v2 → v3 : statut du colis déduit des cadeaux', () => {
  const statusOf = (giftStatus) => migrate(v2([{ carrier: 'ups', track: '1', status: giftStatus }]), counter()).parcels[0].status;
  assert.equal(statusOf('commande'), 'attendu');
  assert.equal(statusOf('expedie'), 'expedie');
  assert.equal(statusOf('livre'), 'livre');
  assert.equal(statusOf('emballe'), 'livre');
});

test('v2 → v3 : sans suivi, pas de colis ; aucune commande inventée', () => {
  const r = migrate(v2([{ status: 'idee' }, { status: 'acheter' }]), counter());
  assert.deepEqual([r.parcels, r.orders], [[], []]);
  assert.ok(r.items.every((i) => i.parcelId === null && i.orderId === null));
});

test('v2 → v3 : une date estimée sans numéro crée quand même un colis', () => {
  const r = migrate(v2([{ eta: '2026-12-18', status: 'commande' }]), counter());
  assert.equal(r.parcels.length, 1);
  assert.equal(r.parcels[0].eta, '2026-12-18');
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

test('v3 → v4 : le colis reprend la commande de ses cadeaux, tous s’alignent', () => {
  const v3 = {
    schema: 3, people: [{ id: 1, name: 'P', budget: 0 }],
    items: [
      { id: 10, pid: 1, name: 'a', parcelId: 5, orderId: null },
      { id: 11, pid: 1, name: 'b', parcelId: 5, orderId: 77 },
      { id: 12, pid: 1, name: 'c', parcelId: null, orderId: 77 },
    ],
    parcels: [{ id: 5, label: '', carrier: '', number: '1', eta: '', status: 'attendu' }, { id: 6, label: '', carrier: '', number: '2', eta: '', status: 'attendu' }],
    orders: [{ id: 77, store: 'X', shipping: 0, otherFees: 0, notes: '' }],
  };
  const r = migrate(v3);
  assert.equal(r.schema, 4);
  assert.deepEqual(r.parcels.map((p) => p.orderId), [77, null]);
  assert.deepEqual(r.items.map((i) => i.orderId), [77, 77, 77]);
});
