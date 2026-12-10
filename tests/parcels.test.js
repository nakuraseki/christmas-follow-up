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
