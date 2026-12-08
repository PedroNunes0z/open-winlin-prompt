/**
 * Valida o arquivo de capabilities contra o manifesto do ACL que o Tauri gerou.
 * Uso: node scripts/validate-capabilities.mjs
 */

import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync('src-tauri/gen/schemas/acl-manifests.json', 'utf8'));
const capability = JSON.parse(readFileSync('src-tauri/capabilities/default.json', 'utf8'));

const problems = [];
const known = new Map();

for (const [toolkit, data] of Object.entries(manifest)) {
  for (const [name, permission] of Object.entries(data.permissions ?? {})) {
    known.set(`${toolkit}:${name}`, permission);
  }
  /* Conjuntos de permissões (`core:default`, `updater:default`…). */
  for (const [name, permission] of Object.entries(data.default_permission ?? {})) {
    if (name === 'identifier') known.set(`${toolkit}:default`, permission);
  }
  for (const [name, set] of Object.entries(data.permission_sets ?? {})) {
    known.set(`${toolkit}:${name}`, set);
  }
}

for (const entry of capability.permissions ?? []) {
  const identifier = typeof entry === 'string' ? entry : entry.identifier;
  if (!known.has(identifier)) {
    problems.push(`permissão desconhecida: ${identifier}`);
    continue;
  }
  if (typeof entry === 'string') continue;

  /* Cada escopo precisa da chave que o schema do plugin exige. */
  const scopes = entry.allow ?? entry.deny ?? [];
  const list = Array.isArray(scopes) ? scopes : [scopes];
  const isUrl = identifier.includes('url');
  for (const scope of list) {
    const key = isUrl ? 'url' : 'path';
    if (!scope || typeof scope[key] !== 'string') {
      problems.push(`${identifier} tem escopo sem a chave "${key}": ${JSON.stringify(scope)}`);
    }
  }
}

/* Capacidade precisa listar as janelas existentes. */
const config = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const labels = (config.app?.windows ?? []).map((window) => window.label);
for (const label of capability.windows ?? []) {
  if (!labels.includes(label)) problems.push(`janela inexistente na capacidade: ${label}`);
}

if (problems.length) {
  console.error('capabilities inválidas:');
  for (const problem of problems) console.error(` - ${problem}`);
  process.exit(1);
}

console.log(`capabilities ok (${capability.permissions.length} permissões, janelas: ${capability.windows.join(', ')})`);
