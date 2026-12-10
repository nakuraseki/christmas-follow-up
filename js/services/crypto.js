/**
 * Chiffrement des données avec un mot de passe.
 *
 * Algorithme : clé dérivée du mot de passe (PBKDF2-SHA256, 250 000 tours), puis AES-256-GCM.
 * Le fichier produit est un petit JSON : { v, s, i, d }
 *   v = version du format, s = sel aléatoire, i = vecteur d'initialisation aléatoire, d = données chiffrées.
 * Le sel et le vecteur ne sont pas secrets ; seul le mot de passe l'est.
 * Le format est identique à celui des versions précédentes du site : les anciens fichiers restent lisibles.
 */
import { CRYPTO } from '../config.js';

/** Le mot de passe est incorrect, ou le contenu chiffré a été modifié. */
export class WrongPasswordError extends Error {
  constructor() {
    super('Mot de passe incorrect.');
    this.name = 'WrongPasswordError';
  }
}

/** Le fichier n'est pas un fichier chiffré reconnu. */
export class InvalidFileError extends Error {
  constructor(message = 'Fichier chiffré illisible.') {
    super(message);
    this.name = 'InvalidFileError';
  }
}

/** Le navigateur ne fournit pas le chiffrement (page ouverte sans https). */
export function isCryptoAvailable() {
  return Boolean(globalThis.crypto && globalThis.crypto.subtle);
}

/** Octets -> base64 (par morceaux, pour ne pas dépasser la pile sur de gros fichiers). */
function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Base64 -> octets. */
function fromBase64(text) {
  return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
}

/** Dérive la clé AES à partir du mot de passe et du sel. */
async function deriveKey(password, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: CRYPTO.iterations, hash: CRYPTO.hash },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/**
 * Chiffre une donnée JSON.
 * @param {unknown} data Donnée à chiffrer
 * @param {string} password
 * @returns {Promise<string>} Le texte du fichier chiffré
 */
export async function encrypt(data, password) {
  const salt = crypto.getRandomValues(new Uint8Array(CRYPTO.saltBytes));
  const iv = crypto.getRandomValues(new Uint8Array(CRYPTO.ivBytes));
  const key = await deriveKey(password, salt);
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return JSON.stringify({ v: CRYPTO.formatVersion, s: toBase64(salt), i: toBase64(iv), d: toBase64(cipher) });
}

/**
 * Déchiffre un fichier produit par encrypt().
 * @param {string} text Le texte du fichier chiffré
 * @param {string} password
 * @returns {Promise<unknown>} La donnée d'origine
 * @throws {InvalidFileError} si le fichier n'a pas le bon format
 * @throws {WrongPasswordError} si le mot de passe est faux ou si le fichier a été altéré
 */
export async function decrypt(text, password) {
  let envelope;
  try {
    envelope = JSON.parse(text);
  } catch {
    throw new InvalidFileError();
  }
  if (!envelope || envelope.v !== CRYPTO.formatVersion || !envelope.s || !envelope.i || !envelope.d) {
    throw new InvalidFileError();
  }
  let plain;
  try {
    const key = await deriveKey(password, fromBase64(envelope.s));
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(envelope.i) }, key, fromBase64(envelope.d));
  } catch {
    throw new WrongPasswordError();
  }
  return JSON.parse(new TextDecoder().decode(plain));
}
