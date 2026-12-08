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

const MIME_BY_EXTENSION: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  xls: 'application/vnd.ms-excel',
  epub: 'application/epub+zip',
  zip: 'application/zip',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  webm: 'video/webm',
  ogv: 'video/ogg',
  mov: 'video/quicktime',
};

/**
 * Tipo do arquivo pela extensão. O sistema nem sempre informa o MIME — e o
 * caminho do disco não informa — então a extensão é a fonte confiável.
 */
export function mimeFromName(name: string): string {
  const extension = name.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[extension] ?? '';
}

/**
 * Converte o base64 guardado nos anexos em bytes, sem passar por fetch.
 *
 * Anexos antigos e os que vêm do disco podem chegar sujos: com o prefixo de
 * data URL (`data:image/png;base64,…`), quebrados em linhas ou com espaços.
 * `atob` estoura nesses casos, e a prévia caía no aviso de formato não
 * suportado — então a limpeza acontece antes de decodificar.
 */
export function base64ToBytes(base64: string): Uint8Array {
  const clean = base64
    .trim()
    .replace(/^data:[^,]*,/i, '')
    .replace(/\s+/g, '')
    .replace(/=+$/, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const bytes = base64ToBytes(base64);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/**
 * Data URL limpa para um anexo. O base64 gravado pode vir com prefixo de data
 * URL ou quebrado em linhas; sem a limpeza o navegador recusa o endereço.
 */
export function attachmentDataUrl(mime: string, data: string): string {
  const clean = data
    .trim()
    .replace(/^data:[^,]*,/i, '')
    .replace(/\s+/g, '');
  return `data:${mime};base64,${clean}`;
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

/** SHA-256 do conteúdo, em hexadecimal. Sem `crypto.subtle` devolve vazio. */
export async function sha256Hex(value: string): Promise<string> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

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
