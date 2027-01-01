// The approval key on this device. Its 32-byte seed is stored only encrypted, under a secret that a passkey releases after a
// fingerprint or face check (WebAuthn PRF), or under a passphrase where the device has no such passkey. Limits, said plainly:
// while a payment is being approved the seed is in this page's memory, so a hacked page or a hacked phone could take it.
import { stringToBytes } from 'viem';
import { net } from './net.js';

let w, n = 0; const open = new Map();
export function job(name, arg) {
  if (!w) { w = new Worker(new URL('./keys.worker.js', import.meta.url), { type: 'module' }); w.onmessage = ({ data }) => { const p = open.get(data.id); open.delete(data.id); data.error ? p.reject(new Error(data.error)) : p.resolve(data.ok); }; w.onerror = () => { open.forEach((p) => p.reject(new Error('worker'))); open.clear(); w = null; }; }
  return new Promise((resolve, reject) => { open.set(++n, { resolve, reject }); w.postMessage({ id: n, job: name, arg }); });
}
const random = (k) => crypto.getRandomValues(new Uint8Array(k)), b64 = (u) => btoa(String.fromCharCode(...new Uint8Array(u))), un64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const slot = (safe) => `countersign/2/${net.core}/${safe}`;
const PRF_SALT = stringToBytes('Countersign approval key, v2 ...', { size: 32 });
export const readVault = (safe) => { try { return JSON.parse(localStorage.getItem(slot(safe)))?.keys || []; } catch { return []; } };
/** Safes this device once made a key for. Whether a key still counts is for X Layer to say: the owners may have changed keys since. */
export const safesHere = () => { try { const at = slot(''); return Object.keys(localStorage).filter((k) => k.startsWith(at) && readVault(k.slice(at.length)).length).map((k) => k.slice(at.length)); } catch { return []; } };
/** The key on this device that belongs to a key set, if any. */
export const keyFor = (safe, policy) => (policy ? readVault(safe).find((k) => policy.phones.some((p) => p.publicKey === k.publicKey)) : null) || null;

const aad = (safe, publicKey) => stringToBytes(`Countersign/2|196|${net.core}|${safe}|${publicKey}`);
async function aes(secret) { const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']); return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: stringToBytes('Countersign/2/wrap') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); }
export const canPasskey = async () => { try { return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable() && (await PublicKeyCredential.getClientCapabilities?.().catch(() => null))?.['extension:prf'] !== false; } catch { return false; } };
/** The browser's "not allowed" means a closed window, a check that failed, or no answer. It never says which, so neither do we. */
const device = (what, ask) => ask.catch((e) => { throw Object.assign(new Error(what), { cause: e }); });

async function prf({ credentialId, transports }) {
  const got = await device('no unlock', navigator.credentials.get({ publicKey: { challenge: random(32), userVerification: 'required', allowCredentials: [{ type: 'public-key', id: un64(credentialId), ...(transports?.length && { transports }) }], extensions: { prf: { eval: { first: PRF_SALT } } } } }));
  const r = got?.getClientExtensionResults().prf?.results?.first;
  if (!r) throw new Error('no prf');
  return new Uint8Array(r);
}
const stretch = (phrase, salt) => job('phrase', { phrase, salt });

// Some devices make the passkey first and give its secret only when asked again. If that second window is closed, the passkey exists
// already: the next try asks for its secret and does not make another one.
const half = new Map();
/** @param lock { kind: 'passkey', name } | { kind: 'phrase', phrase }. Throws 'no prf' when this device's passkeys cannot hold a key, 'no passkey' when none was made. */
export async function createKey(safe, lock, onStage = () => {}) {
  const rec = { kind: lock.kind, createdAt: Date.now() };
  let secret;
  if (lock.kind === 'passkey') {
    let first;
    if (!half.has(safe)) {
      // This device's own check, not a phone or a USB key: the approval key is stored here and nowhere else.
      const cred = await device('no passkey', navigator.credentials.create({ publicKey: { rp: { name: 'Countersign' }, user: { id: random(16), name: lock.name, displayName: lock.name }, challenge: random(32), pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], hints: ['client-device'], authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' }, extensions: { prf: { eval: { first: PRF_SALT } } } } }));
      const got = cred.getClientExtensionResults().prf;
      if (got?.enabled === false) throw new Error('no prf');
      first = got?.results?.first; half.set(safe, { credentialId: b64(cred.rawId), transports: cred.response.getTransports?.() || [] });
    }
    Object.assign(rec, half.get(safe));
    if (!first) onStage('again');
    try { secret = first ? new Uint8Array(first) : await prf(rec); } catch (e) { if (e.message === 'no prf') half.delete(safe); throw e; }
  } else { const salt = random(16); rec.salt = b64(salt); secret = await stretch(lock.phrase, salt); }
  const seed = random(32), iv = random(12);
  rec.publicKey = await job('phonePublic', { seed });
  rec.iv = b64(iv); rec.box = b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(safe, rec.publicKey) }, await aes(secret), seed));
  seed.fill(0); secret.fill(0);
  localStorage.setItem(slot(safe), JSON.stringify({ keys: [...readVault(safe), rec] }));
  if (readVault(safe).at(-1)?.publicKey !== rec.publicKey) throw new Error('storage');
  half.delete(safe); navigator.storage?.persist?.().catch(() => {});
  return rec;
}
/** Asks for the fingerprint or passphrase, signs one digest, forgets the seed. Throws 'wrong phrase' when it does not open. */
export async function signWith(safe, rec, digest, phrase) {
  const secret = rec.kind === 'passkey' ? await prf(rec) : await stretch(phrase || '', un64(rec.salt));
  let seed;
  try { seed = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(rec.iv), additionalData: aad(safe, rec.publicKey) }, await aes(secret), un64(rec.box))); } catch { throw new Error('wrong phrase'); } finally { secret.fill(0); }
  try { return await job('phoneSign', { seed, digest }); } finally { seed.fill(0); }
}
