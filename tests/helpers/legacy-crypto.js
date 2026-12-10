/**
 * Copie fidèle du chiffrement des anciennes versions du site (index.html d'avant la refonte).
 * Sert uniquement aux tests de compatibilité : on vérifie que le nouveau code lit les fichiers
 * produits par l'ancien, et inversement.
 */
const b64 = (u) => btoa(String.fromCharCode(...u));
const ub = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function key(p, salt) {
  const m = await crypto.subtle.importKey('raw', new TextEncoder().encode(p), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' },
    m,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function legacyEncrypt(o, pw) {
  const s = crypto.getRandomValues(new Uint8Array(16));
  const i = crypto.getRandomValues(new Uint8Array(12));
  const d = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: i }, await key(pw, s), new TextEncoder().encode(JSON.stringify(o)));
  return JSON.stringify({ v: 1, s: b64(s), i: b64(i), d: b64(new Uint8Array(d)) });
}

export async function legacyDecrypt(t, pw) {
  const o = JSON.parse(t);
  const d = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ub(o.i) }, await key(pw, ub(o.s)), ub(o.d));
  return JSON.parse(new TextDecoder().decode(d));
}
