import { XMLValidator } from 'fast-xml-parser';
import { dump as dumpYaml, load as loadYaml } from 'js-yaml';
import { parse as parseJsonc, printParseErrorCode, type ParseError } from 'jsonc-parser';
import Papa from 'papaparse';

/**
 * Tipos de arquivo de texto que o editor entende. As regras de validação e a
 * prévia vivem aqui, com parsers de bibliotecas consagradas:
 * jsonc-parser (JSON), fast-xml-parser (XML), js-yaml (YAML) e Papa Parse (CSV).
 */
export type FileKind = 'md' | 'txt' | 'csv' | 'json' | 'xml' | 'yaml';

export interface FileKindInfo {
  kind: FileKind;
  label: string;
  short: string;
  extension: string;
  description: string;
  /** Linguagem do highlight.js usada na visualização em código. */
  language: string | null;
  starter: string;
  structured: boolean;
}

export const FILE_KINDS: FileKindInfo[] = [
  {
    kind: 'md',
    label: 'Markdown',
    short: 'MD',
    extension: 'md',
    description: 'Renderiza o texto formatado na prévia, como está no arquivo.',
    language: 'markdown',
    starter: '# Novo arquivo\n\nEscreva aqui.\n',
    structured: false,
  },
  {
    kind: 'txt',
    label: 'Texto simples',
    short: 'TXT',
    extension: 'txt',
    description: 'Texto puro, sem validação de sintaxe.',
    language: null,
    starter: '',
    structured: false,
  },
  {
    kind: 'csv',
    label: 'CSV',
    short: 'CSV',
    extension: 'csv',
    description: 'Valida a sintaxe, destaca as colunas e mostra a tabela.',
    language: null,
    starter: 'coluna_1,coluna_2\nvalor_1,valor_2\n',
    structured: true,
  },
  {
    kind: 'json',
    label: 'JSON',
    short: 'JSON',
    extension: 'json',
    description: 'Valida a sintaxe e abre em árvore recolhível ou em código.',
    language: 'json',
    starter: '{\n  "exemplo": true\n}\n',
    structured: true,
  },
  {
    kind: 'xml',
    label: 'XML',
    short: 'XML',
    extension: 'xml',
    description: 'Valida a sintaxe e abre em árvore de tags ou em código.',
    language: 'xml',
    starter: '<?xml version="1.0" encoding="UTF-8"?>\n<raiz>\n  <item>texto</item>\n</raiz>\n',
    structured: true,
  },
  {
    kind: 'yaml',
    label: 'YAML',
    short: 'YAML',
    extension: 'yaml',
    description: 'Valida a sintaxe e abre em árvore recolhível ou em código.',
    language: 'yaml',
    starter: 'exemplo: true\n',
    structured: true,
  },
];

const KIND_LOOKUP = new Map<FileKind, FileKindInfo>(FILE_KINDS.map((info) => [info.kind, info]));

const EXTENSION_LOOKUP: Record<string, FileKind> = {
  md: 'md',
  markdown: 'md',
  txt: 'txt',
  csv: 'csv',
  json: 'json',
  jsonc: 'json',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
};

export const SUPPORTED_EXTENSIONS = Object.keys(EXTENSION_LOOKUP);

export function fileKindInfo(kind: FileKind): FileKindInfo {
  return KIND_LOOKUP.get(kind) ?? FILE_KINDS[0];
}

/** Extensão em minúsculas, sem o ponto. */
export function extensionOf(name: string): string {
  const trimmed = name.trim();
  const dot = trimmed.lastIndexOf('.');
  if (dot <= 0 || dot === trimmed.length - 1) return '';
  return trimmed.slice(dot + 1).toLowerCase();
}

export function isSupportedExtension(extension: string): boolean {
  return Object.prototype.hasOwnProperty.call(EXTENSION_LOOKUP, extension.toLowerCase());
}

/** Extensão reconhecida? `data.JSON` conta; `relatorio.final` não. */
export function hasSupportedExtension(name: string): boolean {
  return isSupportedExtension(extensionOf(name));
}

/** Tipo a partir do nome; arquivos sem extensão conhecida são texto simples. */
export function fileKind(name: string): FileKind {
  return EXTENSION_LOOKUP[extensionOf(name)] ?? 'txt';
}

/** Remove a extensão apenas quando ela é uma das extensões suportadas. */
export function stripFileExtension(name: string): string {
  const trimmed = name.trim();
  const extension = extensionOf(trimmed);
  if (!isSupportedExtension(extension)) return trimmed;
  return trimmed.slice(0, trimmed.length - extension.length - 1);
}

function cleanFileName(name: string): string {
  return name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Nome final do arquivo: se o usuário já digitou uma extensão suportada, ela
 * manda; senão entra a extensão do tipo escolhido.
 */
export function ensureFileName(name: string, kind: FileKind): string {
  const base = cleanFileName(name);
  const info = fileKindInfo(kind);
  if (!base) return `Novo arquivo.${info.extension}`;
  if (hasSupportedExtension(base)) return base;
  return `${base}.${info.extension}`;
}

/** Tipo que o diálogo deve usar quando o nome já traz uma extensão conhecida. */
export function kindFromName(name: string, fallback: FileKind): FileKind {
  return hasSupportedExtension(name) ? fileKind(name) : fallback;
}

export function starterFor(kind: FileKind): string {
  return fileKindInfo(kind).starter;
}

/* ---------------- validação ---------------- */

export interface ValidationIssue {
  /** Linha 1-based. */
  line: number;
  /** Coluna 1-based; 0 quando o parser não informa. */
  column: number;
  message: string;
  offset: number;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
}

export const VALID: ValidationResult = { ok: true, issues: [] };

function positionAt(text: string, rawOffset: number): { line: number; column: number } {
  const offset = Math.max(0, Math.min(rawOffset, text.length));
  const before = text.slice(0, offset);
  const lineBreak = before.lastIndexOf('\n');
  return { line: before.split('\n').length, column: offset - lineBreak };
}

export function offsetAt(text: string, line: number, column = 1): number {
  const target = Math.max(1, line) - 1;
  let offset = 0;
  for (let index = 0; index < target; index += 1) {
    const next = text.indexOf('\n', offset);
    if (next === -1) return text.length;
    offset = next + 1;
  }
  return Math.min(text.length, offset + Math.max(0, column - 1));
}

function lineStartOffset(text: string, line: number): number {
  return offsetAt(text, line, 1);
}

function makeIssue(
  text: string,
  line: number,
  column: number,
  message: string,
  rawOffset?: number,
): ValidationIssue {
  const offset = rawOffset ?? offsetAt(text, line, column || 1);
  const position = rawOffset === undefined ? { line, column } : positionAt(text, rawOffset);
  return {
    line: Math.max(1, position.line),
    column: Math.max(0, position.column),
    message,
    offset,
  };
}

const XML_MESSAGES: Record<string, string> = {
  InvalidTag: 'Uma tag foi aberta ou fechada no lugar errado.',
  InvalidAttr: 'Um atributo está escrito de forma inválida.',
  InvalidXml: 'O documento está vazio ou não começa com uma tag XML.',
  InvalidChar: 'O documento contém um caractere inválido.',
  InvalidComment: 'Um comentário XML está inválido.',
  InvalidCdata: 'Um bloco CDATA está inválido.',
  InvalidDoctype: 'O DOCTYPE está inválido.',
  InvalidEntity: 'Uma entidade XML está inválida.',
  InvalidName: 'Um nome de tag ou atributo está inválido.',
  InvalidNamespace: 'Um namespace XML está inválido.',
  InvalidUnicode: 'Um caractere Unicode está inválido.',
};

const JSON_MESSAGES: Record<string, string> = {
  InvalidSymbol: 'Há um símbolo que o JSON não aceita.',
  InvalidNumberFormat: 'Um número está escrito em formato inválido.',
  PropertyNameExpected: 'Era esperado o nome de uma propriedade.',
  ValueExpected: 'Era esperado um valor JSON.',
  ColonExpected: 'Era esperado dois-pontos depois do nome.',
  CommaExpected: 'Era esperada uma vírgula entre os itens.',
  CloseBraceExpected: 'Falta fechar uma chave `}`.',
  CloseBracketExpected: 'Falta fechar um colchete `]`.',
  EndOfFileExpected: 'Há conteúdo depois do fim do documento.',
  InvalidCommentToken: 'Comentários não são aceitos no JSON.',
  UnexpectedEndOfComment: 'Um comentário ficou aberto.',
  UnexpectedEndOfString: 'Uma string ficou aberta.',
  UnexpectedEndOfNumber: 'Um número ficou incompleto.',
  InvalidUnicode: 'Uma sequência Unicode está inválida.',
  InvalidEscapeCharacter: 'Um caractere de escape está inválido.',
  InvalidCharacter: 'Há um caractere inválido no documento.',
};

function validateJson(text: string): ValidationResult {
  if (!text.trim()) {
    return {
      ok: false,
      issues: [makeIssue(text, 1, 1, 'O arquivo JSON está vazio.', 0)],
    };
  }
  const errors: ParseError[] = [];
  parseJsonc(text, errors, { allowTrailingComma: false, disallowComments: true });
  if (errors.length === 0) return VALID;
  const issues = errors.slice(0, 5).map((error) => {
    const code = printParseErrorCode(error.error);
    return makeIssue(text, 1, 1, JSON_MESSAGES[code] ?? 'JSON inválido.', error.offset);
  });
  return { ok: false, issues };
}

function validateXml(text: string): ValidationResult {
  if (!text.trim()) {
    return {
      ok: false,
      issues: [makeIssue(text, 1, 1, 'O arquivo XML está vazio.', 0)],
    };
  }
  const result = XMLValidator.validate(text);
  if (result === true) return VALID;
  const line = Math.max(1, result.err.line || 1);
  const column = Math.max(0, result.err.col || 0);
  const message = XML_MESSAGES[result.err.code] ?? result.err.msg;
  return {
    ok: false,
    issues: [makeIssue(text, line, column, message, offsetAt(text, line, column || 1))],
  };
}

function validateYaml(text: string): ValidationResult {
  if (!text.trim()) return VALID;
  try {
    loadYaml(text);
    return VALID;
  } catch (error) {
    const failure = error as {
      message?: string;
      reason?: string;
      mark?: { line?: number; column?: number; position?: number };
    };
    const line = Math.max(1, (failure.mark?.line ?? 0) + 1);
    const column = Math.max(0, (failure.mark?.column ?? 0) + 1);
    const message = failure.reason ?? failure.message ?? 'YAML inválido.';
    return {
      ok: false,
      issues: [makeIssue(text, line, column, message, failure.mark?.position)],
    };
  }
}

export interface CsvResult {
  rows: string[][];
  errors: ValidationIssue[];
  delimiter: string;
}

const CSV_MESSAGES: Record<string, string> = {
  MissingQuotes: 'Faltam aspas para fechar um campo.',
  UndetectableDelimiter: 'Não foi possível identificar o separador das colunas.',
  TooFewFields: 'Esta linha tem menos colunas que o cabeçalho.',
  TooManyFields: 'Esta linha tem mais colunas que o cabeçalho.',
  InvalidQuotes: 'As aspas de um campo estão fora de ordem.',
};

/** Papa Parse: as linhas viram arrays de strings e os erros ganham linha. */
export function parseCsv(text: string): CsvResult {
  const result = Papa.parse<string[]>(text, {
    delimiter: '',
    skipEmptyLines: 'greedy',
    worker: false,
    download: false,
  });
  const rows = (result.data ?? []).map((row) =>
    Array.isArray(row) ? row.map((cell) => (cell == null ? '' : String(cell))) : [String(row)],
  );
  const errors = (result.errors ?? [])
    /* CSV de uma coluna só é válido: o aviso de delimitador não é erro. */
    .filter((error) => error.code !== 'UndetectableDelimiter')
    .slice(0, 5)
    .map((error) => {
      const line = Math.max(1, (error.row ?? 0) + 1);
      const message = CSV_MESSAGES[error.code] ?? error.message;
      return makeIssue(text, line, 0, message, lineStartOffset(text, line));
    });
  return { rows, errors, delimiter: result.meta?.delimiter || ',' };
}

/** Regera o CSV a partir das linhas editadas, mantendo o separador detectado. */
export function unparseCsv(rows: string[][], delimiter = ','): string {
  return Papa.unparse(rows, { delimiter, newline: '\n' });
}

function validateCsv(text: string): ValidationResult {
  const { errors } = parseCsv(text);
  return errors.length ? { ok: false, issues: errors } : VALID;
}

export function validateFile(kind: FileKind, text: string): ValidationResult {
  switch (kind) {
    case 'json':
      return validateJson(text);
    case 'xml':
      return validateXml(text);
    case 'yaml':
      return validateYaml(text);
    case 'csv':
      return validateCsv(text);
    case 'md':
    case 'txt':
    default:
      return VALID;
  }
}

/* ---------------- leitura para as visualizações ---------------- */

export function parseJson(text: string): unknown {
  const errors: ParseError[] = [];
  return parseJsonc(text, errors, { allowTrailingComma: false, disallowComments: true });
}

export function parseXml(text: string): Document | null {
  try {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length > 0) return null;
    return doc;
  } catch {
    return null;
  }
}

export function parseYaml(text: string): unknown {
  return loadYaml(text);
}

/* ---------------- formatação e minificação ---------------- */

export function formatJsonText(text: string): string {
  return `${JSON.stringify(parseJson(text), null, 2)}\n`;
}

export function minifyJsonText(text: string): string {
  return JSON.stringify(parseJson(text));
}

export function formatYamlText(text: string): string {
  return dumpYaml(parseYaml(text), { indent: 2, lineWidth: -1, noRefs: true });
}

/** YAML em estilo de fluxo: uma representação compacta, ainda válida. */
export function minifyYamlText(text: string): string {
  return dumpYaml(parseYaml(text), { flowLevel: 0, lineWidth: -1, noRefs: true });
}

export function minifyXmlText(text: string): string {
  return text.replace(/>\s+</g, '><').trim();
}

export async function formatXmlText(text: string): Promise<string> {
  const { default: format } = await import('xml-formatter');
  return format(text, {
    indentation: '  ',
    collapseContent: false,
    lineSeparator: '\n',
    whiteSpaceAtEndOfSelfclosingTag: false,
  });
}

/**
 * Formata Markdown sem tocar no conteúdo das cercas de código: normaliza a
 * volta ao fim das linhas, os espaços após `#`, listas e citações, põe uma
 * linha em branco ao redor de títulos e cercas e colapsa brancos repetidos.
 */
export function formatMarkdownText(text: string): string {
  type Item = { text: string; type: 'plain' | 'heading' | 'thematic' | 'fence-open' | 'fence-close' | 'fence-body' };
  const rawLines = text.replace(/\r\n?/g, '\n').split('\n');
  const items: Item[] = [];
  let inFence = false;
  let fenceChar = '';

  for (const raw of rawLines) {
    const fenceMatch = /^ {0,3}(`{3,}|~{3,})/.exec(raw);
    if (!inFence && fenceMatch) {
      inFence = true;
      fenceChar = fenceMatch[1][0];
      items.push({ text: raw.replace(/[ \t]+$/, ''), type: 'fence-open' });
      continue;
    }
    if (inFence) {
      if (fenceMatch && fenceMatch[1][0] === fenceChar) {
        inFence = false;
        items.push({ text: raw.replace(/[ \t]+$/, ''), type: 'fence-close' });
      } else {
        items.push({ text: raw, type: 'fence-body' });
      }
      continue;
    }

    const line = raw.replace(/[ \t]+$/, '');
    let next = line;
    let type: Item['type'] = 'plain';
    const heading = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/.exec(line);
    /* `#etiqueta` sem espaço é parágrafo na especificação, não título. */
    if (heading && (/^ {0,3}#{1,6}[ \t]*$/.test(line) || /^ {0,3}#{1,6}[ \t]+/.test(line))) {
      const rest = (heading[2] ?? '').trim();
      next = heading[1] + (rest ? ` ${rest}` : '');
      type = 'heading';
    } else if (/^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(line)) {
      next = '---';
      type = 'thematic';
    } else {
      const bullet = /^(\s*)([-*+])[ \t]+(.*)$/.exec(line);
      const ordered = bullet ? null : /^(\s*)(\d{1,9})([.)])[ \t]+(.*)$/.exec(line);
      if (bullet) {
        const rest = bullet[3].replace(/^\[( |x|X)\](?:[ \t]+(.*))?$/, (_all, mark: string, tail?: string) =>
          tail ? `[${mark}] ${tail}` : `[${mark}]`,
        );
        next = `${bullet[1]}${bullet[2]} ${rest}`;
      } else if (ordered) {
        next = `${ordered[1]}${ordered[2]}${ordered[3]} ${ordered[4]}`;
      } else if (/^\s*(?:>[ \t]?)+/.test(line)) {
        const quote = /^(\s*)((?:>[ \t]?)+)(.*)$/.exec(line);
        if (quote) {
          const count = (quote[2].match(/>/g) ?? []).length;
          const rest = quote[3].trimStart();
          next = `${quote[1]}${'> '.repeat(count)}${rest}`.replace(/[ \t]+$/, '');
        }
      }
    }
    items.push({ text: next, type });
  }

  const out: string[] = [];
  let prev: Item | null = null;
  for (const item of items) {
    const blank = item.text.trim() === '';
    if (item.type === 'fence-body') {
      /* Dentro da cerca nada muda, nem as linhas em branco repetidas. */
      out.push(item.text);
      prev = item;
      continue;
    }
    if (!out.length) {
      if (!blank) {
        out.push(item.text);
        prev = item;
      }
      continue;
    }
    if (blank) {
      if (prev && prev.text.trim() !== '' && prev.type !== 'fence-body') out.push('');
      prev = item;
      continue;
    }
    const needsBlank =
      prev !== null &&
      prev.text.trim() !== '' &&
      prev.type !== 'fence-body' &&
      (item.type === 'heading' ||
        item.type === 'fence-open' ||
        prev.type === 'heading' ||
        prev.type === 'fence-close');
    if (needsBlank) out.push('');
    out.push(item.text);
    prev = item;
  }
  while (out.length && out[out.length - 1].trim() === '') out.pop();
  return out.length ? `${out.join('\n')}\n` : '';
}

/** Tipos que o atalho de formatar sabe arrumar. */
export const FORMATABLE_KINDS: FileKind[] = ['md', 'json', 'xml', 'yaml'];

/** Formata o documento inteiro conforme a linguagem; os demais tipos voltam iguais. */
export async function formatDocumentText(kind: FileKind, text: string): Promise<string> {
  switch (kind) {
    case 'md':
      return formatMarkdownText(text);
    case 'json':
      return formatJsonText(text);
    case 'yaml':
      return formatYamlText(text);
    case 'xml':
      return formatXmlText(text);
    default:
      return text;
  }
}
