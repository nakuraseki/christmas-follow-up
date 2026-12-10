import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addGift } from '../js/domain/gifts.js';
import { addPerson } from '../js/domain/people.js';
import {
  ZONE, addOrder, findOrder, giftsOfOrder, moveGift, normalizeOrderInput, orderFees, orderView,
  removeOrder, setGiftOrder, totalFees, updateOrder,
} from '../js/domain/orders.js';
import { applyParcelChoice, changeParcelStatus } from '../js/domain/shipping.js';
import { summarize } from '../js/domain/view.js';
import { emptyData } from '../js/state/migrations.js';

let ids = 0;
const nextId = () => ++ids;

/** Une personne, une commande Amazon et `n` cadeaux dedans. */
function setup(n = 3, status = 'acheter') {
  const data = emptyData();
  const person = addPerson(data, { name: 'Maman', budget: 100 }, nextId);
  const order = addOrder(data, { store: 'Amazon', shipping: 4.9, otherFees: 1 }, nextId);
  const gifts = Array.from({ length: n }, (_, i) => addGift(data, { pid: person.id, name: 'G' + i, price: 10, status }, nextId));
  gifts.forEach((g) => setGiftOrder(data, g.id, order.id));
  return { data, person, order, gifts };
}

test('commande : saisie nettoyée, frais jamais négatifs ni invalides', () => {
  assert.deepEqual(normalizeOrderInput({ store: '  Fnac ', shipping: '4', otherFees: -3, notes: ' n ' }),
    { store: 'Fnac', shipping: 4, otherFees: 0, notes: 'n' });
  assert.deepEqual(normalizeOrderInput({ shipping: 'abc' }), { store: '', shipping: 0, otherFees: 0, notes: '' });
  assert.equal(normalizeOrderInput({ shipping: '4.5' }).shipping, 4.5);
});

test('commande : ajout, modification, frais', () => {
  const { data, order } = setup(0);
  assert.equal(orderFees(order), 5.9);
  updateOrder(data, order.id, { store: 'Cdiscount', shipping: 2, otherFees: 0 });
  assert.equal(findOrder(data, order.id).store, 'Cdiscount');
  addOrder(data, { store: 'Fnac', shipping: 3 }, nextId);
  assert.equal(totalFees(data), 5);
});

test('suppression d’une commande : les cadeaux sont conservés, sans commande', () => {
  const { data, order, gifts } = setup(2);
  removeOrder(data, order.id);
  assert.equal(data.orders.length, 0);
  assert.equal(data.items.length, 2);
  assert.ok(gifts.every((g) => g.orderId === null));
});

test('rattacher à une commande inconnue = sans commande', () => {
  const { data, gifts } = setup(1);
  setGiftOrder(data, gifts[0].id, 9999);
  assert.equal(gifts[0].orderId, null);
});

test('frais : séparés des budgets et des totaux de cadeaux', () => {
  const { data } = setup(3);
  const s = summarize(data, '2026-12-10');
  assert.equal(s.planned, 30, 'les frais ne sont pas ajoutés au total prévu');
  assert.equal(s.fees, 5.9);
  assert.ok(s.hasOrders);
  assert.equal(orderView(data, data.orders[0]).giftTotal, 30);
});

test('vue d’une commande : cadeaux répartis par colis, non expédiés à part', () => {
  const { data, order, gifts } = setup(3);
  applyParcelChoice(data, gifts[0].id, { mode: 'new', fields: { carrier: 'ups', number: '1' } }, nextId);
  applyParcelChoice(data, gifts[1].id, { mode: 'existing', parcelId: gifts[0].parcelId, fields: { carrier: 'ups', number: '1', status: 'attendu' } }, nextId);
  const view = orderView(data, order);
  assert.equal(view.parcels.length, 1);
  assert.equal(view.parcels[0].gifts.length, 2);
  assert.deepEqual(view.unshipped.map((g) => g.id), [gifts[2].id]);
});

test('un colis partagé entre deux commandes apparaît dans les deux, avec les seuls cadeaux de chacune', () => {
  const { data, order, gifts } = setup(2);
  const other = addOrder(data, { store: 'Fnac' }, nextId);
  setGiftOrder(data, gifts[1].id, other.id);
  applyParcelChoice(data, gifts[0].id, { mode: 'new', fields: { number: '1' } }, nextId);
  applyParcelChoice(data, gifts[1].id, { mode: 'existing', parcelId: gifts[0].parcelId, fields: { number: '1', status: 'attendu' } });
  assert.deepEqual(orderView(data, order).parcels.map((z) => z.gifts.length), [1]);
  assert.deepEqual(orderView(data, other).parcels.map((z) => z.gifts.length), [1]);
});

test('déplacer un cadeau vers un nouveau colis : il devient « commandé »', () => {
  const { data, gifts } = setup(2, 'idee');
  const changed = moveGift(data, gifts[0].id, ZONE.newParcel, nextId);
  assert.equal(data.parcels.length, 1);
  assert.equal(gifts[0].parcelId, data.parcels[0].id);
  assert.equal(gifts[0].status, 'commande');
  assert.deepEqual(changed, [gifts[0].id]);
  assert.equal(gifts[1].status, 'idee', 'les autres ne bougent pas');
});

test('déplacer vers un colis expédié : le cadeau avance ; vers « pas encore expédié » : il recule à commandé', () => {
  const { data, gifts } = setup(2, 'commande');
  moveGift(data, gifts[0].id, ZONE.newParcel, nextId);
  const parcelId = gifts[0].parcelId;
  changeParcelStatus(data, parcelId, 'expedie');
  moveGift(data, gifts[1].id, parcelId);
  assert.equal(gifts[1].status, 'expedie');
  moveGift(data, gifts[1].id, ZONE.unshipped);
  assert.equal(gifts[1].status, 'commande');
  assert.equal(gifts[1].parcelId, null);
});

test('déplacer le dernier cadeau d’un colis le supprime ; un cadeau emballé garde son statut', () => {
  const { data, gifts } = setup(2, 'commande');
  moveGift(data, gifts[0].id, ZONE.newParcel, nextId);
  gifts[0].status = 'emballe';
  moveGift(data, gifts[0].id, ZONE.unshipped);
  assert.equal(gifts[0].status, 'emballe');
  assert.equal(data.parcels.length, 0);
});

test('déplacer : sans commande, rien ne se passe', () => {
  const { data, gifts } = setup(1, 'commande');
  setGiftOrder(data, gifts[0].id, null);
  assert.deepEqual(moveGift(data, gifts[0].id, ZONE.newParcel, nextId), []);
  assert.equal(data.parcels.length, 0);
  assert.equal(giftsOfOrder(data, 1).length, 0);
});
