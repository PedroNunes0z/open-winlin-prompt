/**
 * Teste rápido da cifra do backup (PBKDF2 + AES-GCM).
 *
 * Como rodar (o projeto não tem suíte de testes):
 *   node -e "import('esbuild').then((e) => e.buildSync({ entryPoints: ['scripts/crypto-roundtrip.mjs'], bundle: true, platform: 'node', format: 'esm', outfile: 'scripts/.crypto-test.mjs' }))"
 *   node scripts/.crypto-test.mjs
 */

import assert from 'node:assert/strict';
import { decryptText, encryptText, readEncryptedSecrets } from '../src/lib/crypto.ts';

const keys = JSON.stringify({ api_1: 'sk-abc123', api_2: 'chave-secreta' });

const box = await encryptText(keys, 'senha forte');
assert.equal(box.v, 1);
assert.equal(box.algo, 'AES-GCM');
assert.equal(box.iterations, 210000);
assert.ok(!box.data.includes('sk-abc123'), 'o texto não pode aparecer no bloco cifrado');

const back = await decryptText(box, 'senha forte');
assert.equal(back, keys);

await assert.rejects(() => decryptText(box, 'senha errada'));

const file = JSON.stringify({ projects: [], encryptedSecrets: box });
const read = readEncryptedSecrets(file);
assert.ok(read);
assert.equal(await decryptText(read, 'senha forte'), keys);

assert.equal(readEncryptedSecrets(JSON.stringify({ projects: [] })), null);
assert.equal(readEncryptedSecrets('não é json'), null);

/* Senhas diferentes geram blocos diferentes (salt e iv aleatórios). */
const other = await encryptText(keys, 'senha forte');
assert.notEqual(other.data, box.data);
assert.notEqual(other.salt, box.salt);

console.log('cifra do backup: ok');
