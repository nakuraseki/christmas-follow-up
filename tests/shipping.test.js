import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addGift } from '../js/domain/gifts.js';
import { addPerson, removePerson } from '../js/domain/people.js';
import {
  applyParcelChoice, assignGift, changeParcelStatus, giftsOf, isGiftLate, parcelOf, pruneEmptyParcels,
} from '../js/domain/shipping.js';
import { removeGift } from '../js/domain/gifts.js';
import { emptyData } from '../js/state/migrations.js';

const counter = (start = 0) => { let n = start; return () => ++n; };
const extraId = counter(9000); // identifiants distincts de ceux de withParcel()

/** Données avec une personne et `statuses.length` cadeaux, tous dans le même colis (statut du colis donné). */
function withParcel(giftStatuses, parcelStatus = 'attendu') {
  const nextId = counter();
  const data = emptyData();
  const person = addPerson(data, { name: 'Maman' }, () => 1000);
  const gifts = giftStatuses.map((status, n) => addGift(data, { pid: person.id, name: 'Cadeau ' + n, status }, nextId));
  const parcel = { id: 500 };
  data.parcels.push({ ...parcel, label: '', carrier: 'ups', number: '1Z', eta: '', status: parcelStatus });
  gifts.forEach((g) => { g.parcelId = parcel.id; });
  return { data, gifts, parcelId: parcel.id };
}

const statuses = (gifts) => gifts.map((g) => g.status);

test('statut du colis : les cadeaux suivent vers l’avant', () => {
  const { data, gifts, parcelId } = withParcel(['commande', 'commande', 'commande']);
  const changed = changeParcelStatus(data, parcelId, 'expedie');
  assert.deepEqual(statuses(gifts), ['expedie', 'expedie', 'expedie']);
  assert.equal(changed.length, 3);
  changeParcelStatus(data, parcelId, 'livre');
  assert.deepEqual(statuses(gifts), ['livre', 'livre', 'livre']);
});

test('statut du colis : les cadeaux suivent aussi vers l’arrière', () => {
  const { data, gifts, parcelId } = withParcel(['livre', 'livre'], 'livre');
  changeParcelStatus(data, parcelId, 'expedie');
  assert.deepEqual(statuses(gifts), ['expedie', 'expedie']);
  changeParcelStatus(data, parcelId, 'attendu');
  assert.deepEqual(statuses(gifts), ['commande', 'commande']);
});

test('statut du colis : un cadeau emballé n’est jamais touché', () => {
  const { data, gifts, parcelId } = withParcel(['livre', 'emballe', 'expedie']);
  const changed = changeParcelStatus(data, parcelId, 'livre');
  assert.deepEqual(statuses(gifts), ['livre', 'emballe', 'livre']);
  assert.deepEqual(changed, [gifts[2].id], 'seul le cadeau modifié est signalé');
  changeParcelStatus(data, parcelId, 'attendu');
  assert.equal(gifts[1].status, 'emballe');
});

test('statut du colis : rien ne change, rien n’est signalé', () => {
  const { data, parcelId } = withParcel(['commande'], 'attendu');
  assert.deepEqual(changeParcelStatus(data, parcelId, 'attendu'), []);
  assert.deepEqual(changeParcelStatus(data, parcelId, 'n’importe quoi'), []);
  assert.deepEqual(changeParcelStatus(data, 999, 'livre'), []);
});

test('un statut modifié à la main est réaligné au prochain changement du colis', () => {
  const { data, gifts, parcelId } = withParcel(['commande', 'commande'], 'attendu');
  gifts[0].status = 'idee';
  changeParcelStatus(data, parcelId, 'expedie');
  assert.deepEqual(statuses(gifts), ['expedie', 'expedie']);
});

test('rattacher un cadeau à un colis lui donne le statut du colis, même depuis « idée »', () => {
  const { data, gifts, parcelId } = withParcel(['commande'], 'expedie');
  const extra = addGift(data, { pid: gifts[0].pid, name: 'Autre', status: 'idee' }, extraId);
  assert.deepEqual(assignGift(data, extra.id, parcelId), [extra.id]);
  assert.equal(extra.status, 'expedie');
  assert.equal(extra.parcelId, parcelId);
});

test('rattacher un cadeau emballé ne change pas son statut', () => {
  const { data, gifts, parcelId } = withParcel(['commande'], 'livre');
  const wrapped = addGift(data, { pid: gifts[0].pid, name: 'Prêt', status: 'emballe' }, extraId);
  assert.deepEqual(assignGift(data, wrapped.id, parcelId), []);
  assert.equal(wrapped.status, 'emballe');
});

test('sortir un cadeau d’un colis : expédié ou livré repassent à « commandé », les autres restent', () => {
  const { data, gifts } = withParcel(['expedie', 'livre', 'emballe', 'commande'], 'expedie');
  gifts.forEach((g) => assignGift(data, g.id, null));
  // le 1er statut a été réaligné à l'ajout ? non : on a posé les statuts à la main, seul le retrait compte ici
  assert.deepEqual(statuses(gifts), ['commande', 'commande', 'emballe', 'commande']);
  assert.ok(gifts.every((g) => g.parcelId === null));
});

test('un colis sans cadeau disparaît', () => {
  const { data, gifts, parcelId } = withParcel(['commande']);
  assignGift(data, gifts[0].id, null);
  assert.equal(data.parcels.length, 0);
  assert.equal(parcelOf(data, { parcelId }), null);
});

test('supprimer le dernier cadeau d’un colis, ou la personne, supprime le colis', () => {
  const a = withParcel(['commande']);
  removeGift(a.data, a.gifts[0].id);
  assert.equal(a.data.parcels.length, 0);

  const b = withParcel(['commande', 'commande']);
  removePerson(b.data, b.data.people[0].id);
  assert.equal(b.data.parcels.length, 0);
});

test('un colis encore utilisé n’est pas supprimé', () => {
  const { data, gifts } = withParcel(['commande', 'commande']);
  removeGift(data, gifts[0].id);
  pruneEmptyParcels(data);
  assert.equal(data.parcels.length, 1);
});

test('choix « nouveau colis » : crée le colis, rattache le cadeau et l’aligne', () => {
  const data = emptyData();
  const p = addPerson(data, { name: 'Léo' }, () => 1);
  const gift = addGift(data, { pid: p.id, name: 'Jeu', status: 'acheter' }, counter());
  const changed = applyParcelChoice(data, gift.id, { mode: 'new', fields: { carrier: 'dhl', number: ' 42 ', eta: '2026-12-20', status: 'expedie' } }, counter());
  assert.equal(data.parcels.length, 1);
  assert.deepEqual([data.parcels[0].carrier, data.parcels[0].number, data.parcels[0].eta], ['dhl', '42', '2026-12-20']);
  assert.equal(gift.status, 'expedie');
  assert.deepEqual(changed, [gift.id]);
});

test('choix « colis existant » : infos partagées mises à jour, tous les cadeaux alignés', () => {
  const { data, gifts, parcelId } = withParcel(['commande', 'commande', 'commande']);
  const extra = addGift(data, { pid: gifts[0].pid, name: 'Nouveau', status: 'idee' }, extraId);
  const changed = applyParcelChoice(data, extra.id, {
    mode: 'existing', parcelId, fields: { carrier: 'gls', number: '77', eta: '2026-12-22', status: 'livre' },
  });
  assert.equal(data.parcels.length, 1);
  assert.deepEqual([data.parcels[0].carrier, data.parcels[0].number, data.parcels[0].status], ['gls', '77', 'livre']);
  assert.deepEqual(statuses([...gifts, extra]), ['livre', 'livre', 'livre', 'livre']);
  assert.equal(new Set(changed).size, 4);
  assert.equal(giftsOf(data, parcelId).length, 4);
});

test('choix « colis existant » sans changement de statut : le cadeau déjà dedans n’est pas signalé', () => {
  const { data, gifts, parcelId } = withParcel(['commande'], 'attendu');
  const changed = applyParcelChoice(data, gifts[0].id, { mode: 'existing', parcelId, fields: { carrier: 'ups', number: 'Z', eta: '', status: 'attendu' } });
  assert.deepEqual(changed, []);
  assert.equal(data.parcels[0].number, 'Z');
});

test('choix « aucun colis » : le cadeau quitte son colis', () => {
  const { data, gifts } = withParcel(['expedie', 'expedie'], 'expedie');
  applyParcelChoice(data, gifts[0].id, { mode: 'none' });
  assert.equal(gifts[0].parcelId, null);
  assert.equal(gifts[0].status, 'commande');
  assert.equal(data.parcels.length, 1, 'l’autre cadeau garde le colis');
});

test('choix « colis existant » introuvable : traité comme « aucun colis »', () => {
  const { data, gifts } = withParcel(['commande']);
  applyParcelChoice(data, gifts[0].id, { mode: 'existing', parcelId: 12345, fields: {} });
  assert.equal(gifts[0].parcelId, null);
});

test('retard via le colis', () => {
  const { data, gifts, parcelId } = withParcel(['expedie'], 'expedie');
  data.parcels[0].eta = '2026-12-01';
  assert.ok(isGiftLate(data, gifts[0], '2026-12-10'));
  changeParcelStatus(data, parcelId, 'livre');
  assert.ok(!isGiftLate(data, gifts[0], '2026-12-10'));
});

test('colis vide : conservé s’il appartient à une commande, supprimé sinon', () => {
  const { data, parcelId } = withParcel([]);
  pruneEmptyParcels(data);
  assert.equal(data.parcels.length, 0, 'sans commande, supprimé');
  const again = withParcel([]);
  again.data.orders.push({ id: 7, store: 'X', shipping: 0, otherFees: 0, notes: '' });
  again.data.parcels[0].orderId = 7;
  pruneEmptyParcels(again.data);
  assert.equal(again.data.parcels.length, 1, 'dans une commande, conservé');
  assert.ok(parcelId);
});
