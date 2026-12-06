import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { fileKind, fileKindInfo, hasSupportedExtension, stripFileExtension } from './formats';

/** Junta classes condicionais e resolve conflitos do Tailwind. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

const TEXT_EXTENSIONS = new Set([
  'txt', 'md', 'markdown', 'json', 'jsonc', 'csv', 'tsv', 'xml', 'yml', 'yaml', 'toml',
  'ini', 'cfg', 'conf', 'log', 'js', 'mjs', 'cjs', 'ts', 'jsx', 'tsx', 'py', 'java', 'cs',
  'go', 'rs', 'c', 'h', 'cpp', 'hpp', 'php', 'rb', 'swift', 'kt', 'sh', 'bash', 'ps1',
  'html', 'htm', 'css', 'scss', 'less', 'vue', 'svelte', 'lua', 'pl', 'r', 'sql', 'env',
]);

/** Extensão conhecida como texto, para ler direto em vez de guardar base64. */
export function isTextFileName(name: string): boolean {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  return TEXT_EXTENSIONS.has(extension);
}

/** Junta pasta e caminho relativo no separador do sistema. */
export function joinPath(folder: string, relative: string): string {
  const separator = folder.includes('\\') ? '\\' : '/';
  const base = folder.replace(/[\\/]+$/, '');
  return base ? `${base}${separator}${relative.split('/').join(separator)}` : relative;
}

export const uid = (prefix: string): string =>
  `${prefix}_${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)}`;

export const nowIso = (): string => new Date().toISOString();

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

/** Nome de download: mantém a extensão reconhecida e limpa o resto. */
export function slugFileName(name: string): string {
  const trimmed = name.trim();
  const extension = hasSupportedExtension(trimmed)
    ? trimmed.slice(trimmed.lastIndexOf('.') + 1).toLowerCase()
    : fileKindInfo(fileKind(trimmed)).extension;
  const base = stripFileExtension(trimmed)
    .replace(/[\\/:*?"<>|]+/g, '-')
    .trim();
  return `${base || 'arquivo'}.${extension}`;
}

export function isMac(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);
}

export function shortcutLabel(keys: string): string {
  return isMac() ? keys.replace(/Ctrl/g, '⌘').replace(/Shift/g, '⇧').replace(/Alt/g, '⌥') : keys;
}
