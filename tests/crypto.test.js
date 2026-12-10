import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decrypt, encrypt, InvalidFileError, WrongPasswordError } from '../js/services/crypto.js';
import { legacyDecrypt, legacyEncrypt } from './helpers/legacy-crypto.js';

const PASSWORD = 'mot-de-passe-de-test'; // faux mot de passe, propre aux tests
const SAMPLE = { schema: 4, people: [{ id: 1, name: 'Maman é€', budget: 50 }], items: [] };

test('chiffrer puis déchiffrer redonne exactement les données', async () => {
  const text = await encrypt(SAMPLE, PASSWORD);
  assert.deepEqual(await decrypt(text, PASSWORD), SAMPLE);
});

test('le fichier produit n’a que les champs v, s, i, d et ne contient rien de lisible', async () => {
  const text = await encrypt(SAMPLE, PASSWORD);
  const envelope = JSON.parse(text);
  assert.deepEqual(Object.keys(envelope).sort(), ['d', 'i', 's', 'v']);
  assert.equal(envelope.v, 1);
  assert.ok(!text.includes('Maman'));
});

test('deux chiffrements des mêmes données donnent des fichiers différents (sel et IV aléatoires)', async () => {
  const [a, b] = [JSON.parse(await encrypt(SAMPLE, PASSWORD)), JSON.parse(await encrypt(SAMPLE, PASSWORD))];
  assert.notEqual(a.s, b.s);
  assert.notEqual(a.i, b.i);
  assert.notEqual(a.d, b.d);
});

test('un mauvais mot de passe est refusé', async () => {
  const text = await encrypt(SAMPLE, PASSWORD);
  await assert.rejects(decrypt(text, 'autre-mot-de-passe'), WrongPasswordError);
});

test('un fichier modifié à la main est refusé', async () => {
  const envelope = JSON.parse(await encrypt(SAMPLE, PASSWORD));
  const bytes = Buffer.from(envelope.d, 'base64');
  bytes[0] ^= 0xff;
  envelope.d = bytes.toString('base64');
  await assert.rejects(decrypt(JSON.stringify(envelope), PASSWORD), WrongPasswordError);
});

test('un fichier qui n’est pas un fichier chiffré est refusé', async () => {
  await assert.rejects(decrypt('pas du json', PASSWORD), InvalidFileError);
  await assert.rejects(decrypt('{"v":9,"s":"a","i":"b","d":"c"}', PASSWORD), InvalidFileError);
  await assert.rejects(decrypt('{"v":1}', PASSWORD), InvalidFileError);
});

test('de grosses données passent (pas de dépassement de pile)', async () => {
  const big = { notes: 'x'.repeat(300000) };
  assert.deepEqual(await decrypt(await encrypt(big, PASSWORD), PASSWORD), big);
});

test('compatibilité : le nouveau code lit un fichier produit par l’ancien site', async () => {
  const oldFile = await legacyEncrypt(SAMPLE, PASSWORD);
  assert.deepEqual(await decrypt(oldFile, PASSWORD), SAMPLE);
});

test('compatibilité : l’ancien site lit un fichier produit par le nouveau code', async () => {
  const newFile = await encrypt(SAMPLE, PASSWORD);
  assert.deepEqual(await legacyDecrypt(newFile, PASSWORD), SAMPLE);
});
