/**
 * Cifra de senha para backups, com WebCrypto: PBKDF2 deriva a chave da senha e
 * AES-GCM cifra o texto. O que vai para o arquivo é só o necessário para
 * decifrar de novo com a mesma senha.
 */

const ITERATIONS = 210_000;

export interface EncryptedBox {
  v: 1;
  algo: 'AES-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  /* base64 */
  salt: string;
  iv: string;
  data: string;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

async function deriveKey(
  password: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptText(plain: string, password: string): Promise<EncryptedBox> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt, ITERATIONS);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(plain),
  );
  return {
    v: 1,
    algo: 'AES-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    data: toBase64(new Uint8Array(encrypted)),
  };
}

/** Decifra o bloco; senha errada cai no erro do AES-GCM. */
export async function decryptText(box: EncryptedBox, password: string): Promise<string> {
  if (!box || box.v !== 1 || !box.salt || !box.iv || !box.data) {
    throw new Error('Bloco cifrado inválido.');
  }
  const key = await deriveKey(password, fromBase64(box.salt), box.iterations || ITERATIONS);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromBase64(box.iv) },
    key,
    fromBase64(box.data),
  );
  return new TextDecoder().decode(decrypted);
}

/** Lê o campo cifrado de um backup, se existir. */
export function readEncryptedSecrets(text: string): EncryptedBox | null {
  try {
    const parsed = JSON.parse(text) as { encryptedSecrets?: EncryptedBox };
    const box = parsed?.encryptedSecrets;
    return box && typeof box === 'object' && box.data ? box : null;
  } catch {
    return null;
  }
}
