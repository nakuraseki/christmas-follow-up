import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addGift } from '../js/domain/gifts.js';
import { addPerson } from '../js/domain/people.js';
import {
  ZONE, addOrder, addOrderParcel, deleteParcel, findOrder, moveGift, moveParcel, normalizeOrderInput, orderFees,
  orderView, removeOrder, saveGiftLinks, setGiftOrder, totalFees, unorderedView, updateOrder,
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

test('suppression d’une commande : cadeaux et colis conservés, sans commande ; colis vides supprimés', () => {
  const { data, order, gifts } = setup(2);
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  addOrderParcel(data, order.id, nextId); // colis vide
  removeOrder(data, order.id);
  assert.equal(data.orders.length, 0);
  assert.equal(data.items.length, 2);
  assert.ok(gifts.every((g) => g.orderId === null));
  assert.equal(data.parcels.length, 1, 'le colis vide disparaît, l’autre reste');
  assert.equal(data.parcels[0].orderId, null);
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

test('vue d’une commande : colis avec TOUS leurs cadeaux, non expédiés à part', () => {
  const { data, order, gifts } = setup(4);
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  const parcelId = gifts[0].parcelId;
  moveGift(data, gifts[1].id, { orderId: order.id, zone: parcelId });
  moveGift(data, gifts[2].id, { orderId: order.id, zone: parcelId });
  const view = orderView(data, order);
  assert.equal(view.parcels.length, 1);
  assert.equal(view.parcels[0].gifts.length, 3);
  assert.deepEqual(view.unshipped.map((g) => g.id), [gifts[3].id]);
});

test('un cadeau mis dans un colis rejoint la commande de ce colis', () => {
  const { data, order, gifts } = setup(1);
  const loose = addGift(data, { pid: gifts[0].pid, name: 'Libre', status: 'acheter' }, nextId);
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  assert.equal(loose.orderId, null);
  moveGift(data, loose.id, { orderId: order.id, zone: gifts[0].parcelId });
  assert.equal(loose.orderId, order.id);
  assert.equal(orderView(data, order).parcels[0].gifts.length, 2);
});

test('la vue « sans commande » : colis sans commande et cadeaux sans commande ni colis', () => {
  const { data, order, gifts } = setup(2);
  const free = addGift(data, { pid: gifts[0].pid, name: 'Libre', status: 'idee' }, nextId);
  moveGift(data, gifts[0].id, { orderId: null, zone: ZONE.newParcel }, nextId);
  const view = unorderedView(data);
  assert.deepEqual(view.loose.map((g) => g.id), [free.id]);
  assert.deepEqual(view.parcels.map((z) => z.gifts.length), [1]);
  assert.equal(gifts[0].orderId, null, 'sorti de la commande par le déplacement');
  assert.equal(orderView(data, order).gifts.length, 1);
});

test('déplacer un cadeau vers un nouveau colis : il devient « commandé », le colis est dans la commande', () => {
  const { data, order, gifts } = setup(2, 'idee');
  const changed = moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  assert.equal(data.parcels.length, 1);
  assert.equal(data.parcels[0].orderId, order.id);
  assert.equal(gifts[0].status, 'commande');
  assert.deepEqual(changed, [gifts[0].id]);
  assert.equal(gifts[1].status, 'idee', 'les autres ne bougent pas');
});

test('déplacer vers un colis expédié : le cadeau avance ; vers « pas encore expédié » : il recule', () => {
  const { data, order, gifts } = setup(2, 'commande');
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  const parcelId = gifts[0].parcelId;
  changeParcelStatus(data, parcelId, 'expedie');
  moveGift(data, gifts[1].id, { orderId: order.id, zone: parcelId });
  assert.equal(gifts[1].status, 'expedie');
  moveGift(data, gifts[1].id, { orderId: order.id, zone: ZONE.unshipped });
  assert.equal(gifts[1].status, 'commande');
  assert.equal(gifts[1].parcelId, null);
  assert.equal(gifts[1].orderId, order.id, 'reste dans la commande');
});

test('un cadeau glissé hors de sa commande quitte aussi son colis', () => {
  const { data, order, gifts } = setup(2, 'commande');
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  moveGift(data, gifts[0].id, { orderId: null, zone: ZONE.unshipped });
  assert.deepEqual([gifts[0].orderId, gifts[0].parcelId], [null, null]);
});

test('un colis vide dans une commande est conservé ; sans commande il disparaît', () => {
  const { data, order, gifts } = setup(1, 'commande');
  const empty = addOrderParcel(data, order.id, nextId);
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId); // déclenche le nettoyage
  assert.ok(data.parcels.some((p) => p.id === empty.id), 'le colis vide de la commande reste');
  assert.equal(orderView(data, order).parcels.length, 2);
  moveParcel(data, empty.id, null);
  assert.ok(!data.parcels.some((p) => p.id === empty.id), 'vide et sans commande : supprimé');
});

test('déplacer un colis déplace tous ses cadeaux', () => {
  const { data, order, gifts } = setup(3, 'commande');
  const other = addOrder(data, { store: 'Fnac' }, nextId);
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  moveGift(data, gifts[1].id, { orderId: order.id, zone: gifts[0].parcelId });
  moveParcel(data, gifts[0].parcelId, other.id);
  assert.deepEqual([gifts[0].orderId, gifts[1].orderId, gifts[2].orderId], [other.id, other.id, order.id]);
  assert.equal(orderView(data, other).parcels[0].gifts.length, 2);
  moveParcel(data, gifts[0].parcelId, null);
  assert.deepEqual([gifts[0].orderId, gifts[1].orderId], [null, null]);
  assert.equal(unorderedView(data).parcels.length, 1);
});

test('supprimer un colis : ses cadeaux restent dans la commande, non expédiés', () => {
  const { data, order, gifts } = setup(2, 'commande');
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  const parcelId = gifts[0].parcelId;
  changeParcelStatus(data, parcelId, 'expedie');
  deleteParcel(data, parcelId);
  assert.equal(data.parcels.length, 0);
  assert.deepEqual([gifts[0].orderId, gifts[0].parcelId, gifts[0].status], [order.id, null, 'commande']);
});

test('changer la commande d’un cadeau le sort d’un colis d’une autre commande', () => {
  const { data, order, gifts } = setup(1, 'commande');
  const other = addOrder(data, { store: 'Fnac' }, nextId);
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  setGiftOrder(data, gifts[0].id, other.id);
  assert.deepEqual([gifts[0].orderId, gifts[0].parcelId], [other.id, null]);
});

test('fiche cadeau : commande puis nouveau colis dans cette commande', () => {
  const { data, order, gifts } = setup(1, 'acheter');
  saveGiftLinks(data, gifts[0].id, order.id, { mode: 'new', fields: { number: '9', status: 'attendu' } }, nextId);
  assert.equal(data.parcels[0].orderId, order.id);
  assert.equal(gifts[0].orderId, order.id);
  assert.equal(gifts[0].status, 'commande');
});

test('fiche cadeau : un colis d’une autre commande est ignoré', () => {
  const { data, order, gifts } = setup(2, 'commande');
  const other = addOrder(data, { store: 'Fnac' }, nextId);
  moveGift(data, gifts[0].id, { orderId: order.id, zone: ZONE.newParcel }, nextId);
  const parcelId = gifts[0].parcelId;
  saveGiftLinks(data, gifts[1].id, other.id, { mode: 'existing', parcelId, fields: { status: 'attendu' } });
  assert.deepEqual([gifts[1].orderId, gifts[1].parcelId], [other.id, null]);
});

test('déplacer vers un cadeau ou une zone inconnus ne casse rien', () => {
  const { data, order } = setup(1);
  assert.deepEqual(moveGift(data, 424242, { orderId: order.id, zone: ZONE.newParcel }, nextId), []);
  assert.equal(data.parcels.length, 0);
});
