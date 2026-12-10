import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARRIERS, trackingUrl } from '../js/modules/parcels/index.js';

test('lien de suivi : transporteur + numéro encodé', () => {
  assert.equal(trackingUrl('ups', '1Z999AA10123456784'), 'https://www.ups.com/track?tracknum=1Z999AA10123456784');
  assert.equal(trackingUrl('colissimo', '6A 123/4'), 'https://www.laposte.fr/outils/suivre-vos-envois?code=6A%20123%2F4');
});

test('lien de suivi : vide si le transporteur ou le numéro manque', () => {
  assert.equal(trackingUrl('', '123'), '');
  assert.equal(trackingUrl('ups', ''), '');
  assert.equal(trackingUrl('ups', '   '), '');
  assert.equal(trackingUrl('inconnu', '123'), '');
  assert.equal(trackingUrl('ups', undefined), '');
});

test('chaque transporteur (sauf « aucun ») a un lien de suivi', () => {
  for (const carrier of CARRIERS.filter((c) => c.key)) {
    assert.ok(carrier.trackingUrl.startsWith('https://'), carrier.key);
  }
  assert.equal(new Set(CARRIERS.map((c) => c.key)).size, CARRIERS.length, 'pas de clé en double');
});

test('indépendance : le module colis n’importe rien en dehors de son dossier', () => {
  const moduleDir = resolve(dirname(fileURLToPath(import.meta.url)), '../js/modules/parcels');
  const files = readdirSync(moduleDir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 0);
  for (const file of files) {
    const source = readFileSync(join(moduleDir, file), 'utf8');
    const imports = [...source.matchAll(/(?:import|export)[^'"]*from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const target of imports) {
      assert.ok(target.startsWith('./'), `${file} importe « ${target} » : seuls les fichiers du module sont autorisés`);
      assert.ok(!relative(moduleDir, resolve(moduleDir, target)).startsWith('..'), `${file} sort de son dossier`);
    }
  }
});

import {
  PARCEL_STATUSES, addParcel, findParcel, isParcelLate, normalizeParcelInput, parcelTitle,
  removeParcel, setParcelStatus, updateParcel,
} from '../js/modules/parcels/index.js';
import { newId } from '../js/lib/ids.js';

const box = () => ({ parcels: [] });

test('colis : les champs sont nettoyés et le statut par défaut est « attendu »', () => {
  const p = addParcel(box(), { carrier: ' ups ', number: ' 1Z ', eta: '2026-12-20', status: 'bizarre' }, () => 1);
  assert.deepEqual(p, { id: 1, label: '', carrier: 'ups', number: '1Z', eta: '2026-12-20', status: 'attendu' });
  assert.deepEqual(PARCEL_STATUSES.map((s) => s.key), ['attendu', 'expedie', 'livre']);
  assert.equal(normalizeParcelInput({}).status, 'attendu');
});

test('colis : titre lisible', () => {
  assert.equal(parcelTitle({ label: 'Amazon n°2', carrier: 'ups', number: '1' }), 'Amazon n°2');
  assert.equal(parcelTitle({ label: '', carrier: 'ups', number: '1Z' }), 'UPS 1Z');
  assert.equal(parcelTitle({ label: '', carrier: '', number: '' }), 'Colis sans numéro');
});

test('colis : retard = date dépassée et pas livré', () => {
  assert.ok(isParcelLate({ eta: '2026-12-09', status: 'expedie' }, '2026-12-10'));
  assert.ok(!isParcelLate({ eta: '2026-12-10', status: 'expedie' }, '2026-12-10'));
  assert.ok(!isParcelLate({ eta: '2026-12-01', status: 'livre' }, '2026-12-10'));
  assert.ok(!isParcelLate({ eta: '', status: 'attendu' }, '2026-12-10'));
});

test('colis : ajout, recherche, modification, suppression', () => {
  const c = box();
  const a = addParcel(c, { number: 'A' });
  const b = addParcel(c, { number: 'B' });
  assert.notEqual(a.id, b.id);
  assert.equal(findParcel(c, b.id).number, 'B');
  updateParcel(c, a.id, { eta: '2026-12-24' });
  assert.deepEqual([a.number, a.eta], ['A', '2026-12-24'], 'les autres champs sont conservés');
  assert.equal(updateParcel(c, 999, { eta: 'x' }), undefined);
  removeParcel(c, a.id);
  assert.deepEqual(c.parcels.map((p) => p.number), ['B']);
});

test('colis : setParcelStatus décrit le changement, ou renvoie null', () => {
  const c = box();
  const p = addParcel(c, {}, () => 7);
  assert.deepEqual(setParcelStatus(c, 7, 'livre'), { id: 7, from: 'attendu', to: 'livre' });
  assert.equal(p.status, 'livre');
  assert.equal(setParcelStatus(c, 7, 'livre'), null);
  assert.equal(setParcelStatus(c, 7, 'nimporte'), null);
  assert.equal(setParcelStatus(c, 8, 'livre'), null);
});

test('identifiants : strictement croissants, même créés dans la même milliseconde', () => {
  const ids = Array.from({ length: 5000 }, () => newId());
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every((id, i) => i === 0 || id > ids[i - 1]));
});
