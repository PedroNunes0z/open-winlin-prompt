import { Marked } from 'marked';
import DOMPurify from 'dompurify';
import katex from 'katex';
import { hljs } from './highlight';

const mathExtension = {
  name: 'math',
  level: 'inline' as const,
  start(src: string) {
    return src.indexOf('$');
  },
  tokenizer(src: string) {
    const block = /^\$\$([\s\S]+?)\$\$/.exec(src);
    if (block) return { type: 'math', raw: block[0], text: block[1].trim(), display: true };
    // Matemática inline só quando o cifrão abraça o conteúdo: "Preço: $5 e $10" não vira fórmula.
    const inline = /^\$(?=\S)([^$\n]*?\S)\$(?!\d)/.exec(src);
    if (inline) return { type: 'math', raw: inline[0], text: inline[1].trim(), display: false };
    return undefined;
  },
  renderer(token: any) {
    try {
      return katex.renderToString(token.text, {
        displayMode: token.display,
        throwOnError: false,
        output: 'htmlAndMathml',
      });
    } catch {
      return token.raw;
    }
  },
};

const md = new Marked({ gfm: true, breaks: true, pedantic: false });

md.use({ extensions: [mathExtension] });

md.use({
  renderer: {
    code({ text, lang }) {
      const name = (lang || '').trim().split(/\s+/)[0];
      if (name.toLowerCase() === 'mermaid') {
        return `<div class="mermaid" data-mermaid="true">${escapeHtml(text)}</div>`;
      }
      const language = name && hljs.getLanguage(name) ? name : 'plaintext';
      let highlighted: string;
      try {
        highlighted = hljs.highlight(text, { language, ignoreIllegals: true }).value;
      } catch {
        highlighted = escapeHtml(text);
      }
      return `<pre><code class="hljs language-${escapeHtml(language)}">${highlighted}</code></pre>`;
    },
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const safeHref = DOMPurify.sanitize(href || '', { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
      const label = title ? ` title="${DOMPurify.sanitize(title)}"` : '';
      return `<a href="${safeHref}"${label} target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
    image({ href, title, text }) {
      const safeHref = DOMPurify.sanitize(href || '', { ALLOWED_TAGS: [], ALLOWED_ATTR: [] });
      const label = title ? ` title="${DOMPurify.sanitize(title)}"` : '';
      return `<img src="${safeHref}" alt="${DOMPurify.sanitize(text || '')}"${label} loading="lazy">`;
    },
  },
});

const LIST_ITEM_LINE = /^ {0,3}(?:[-*+]|\d{1,9}[.)])(?:\s|$)/;
const FENCE_LINE = /^( {0,3})(`{3,}|~{3,})(.*)$/;
const INTERRUPTS_PARAGRAPH = /^ {0,3}(?:#{1,6}(?:\s|$)|>|`{3,}|~{3,}|[-*_]{3,}\s*$)/;
const NEEDS_BLANK_BEFORE = /^ {0,3}[|<]/;
const SETEXT_LINE = /^ {0,3}(-+|=+)\s*$/;

function isFenceClose(line: string, marker: string): boolean {
  const text = line.replace(/^ {0,3}/, '');
  if (text.length < marker.length) return false;
  for (const char of text) if (char !== marker[0]) return false;
  return true;
}

/**
 * A prévia acompanha as linhas do editor: linhas em branco viram espaço de verdade
 * e uma lista aberta não engole o texto que vem depois dela.
 */
function linesForPreview(text: string): string {
  if (!text.includes('\n')) return text;
  const lines = text.split('\n');
  const out: string[] = [];
  let fence: string | null = null;
  let inList = false;
  let hasContent = false;
  let prevKind = '';

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      out.push(line);
      prevKind = 'other';
      if (isFenceClose(line, fence)) fence = null;
      continue;
    }
    const open = FENCE_LINE.exec(line);
    if (open && !(open[2][0] === '`' && open[3].includes('`'))) {
      fence = open[2];
      inList = false;
      hasContent = true;
      prevKind = 'other';
      out.push(line);
      continue;
    }
    if (!line.trim()) {
      let next = i;
      while (next < lines.length && !lines[next].trim()) next += 1;
      // A linha em branco é a fronteira de parágrafo do Markdown; não pode
      // desaparecer, ou o texto seguinte vira só mais uma linha do anterior.
      out.push('');
      inList = false;
      prevKind = 'blank';
      i = next - 1;
      continue;
    }
    if (SETEXT_LINE.test(line) && (prevKind === 'text' || prevKind === 'quote')) {
      out.push('');
      prevKind = 'other';
      out.push(line);
      hasContent = true;
      continue;
    }
    if (LIST_ITEM_LINE.test(line)) {
      inList = true;
      hasContent = true;
      prevKind = 'list';
      out.push(line);
      continue;
    }
    if (/^\s/.test(line)) {
      if (SETEXT_LINE.test(line) && hasContent && prevKind !== 'other') {
        out.push('');
        prevKind = 'other';
      }
      out.push(line);
      hasContent = true;
      continue;
    }
    const block = INTERRUPTS_PARAGRAPH.test(line) || NEEDS_BLANK_BEFORE.test(line);
    if (inList) {
      out.push('');
      inList = false;
    }
    prevKind = /^ {0,3}>/.test(line)
      ? 'quote'
      : NEEDS_BLANK_BEFORE.test(line)
        ? 'table'
        : block
          ? 'other'
          : 'text';
    out.push(line);
    hasContent = true;
  }
  return out.join('\n');
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char,
  );
}

export interface MarkdownHeading {
  level: number;
  text: string;
  id: string;
  /** Linha 1-based no arquivo original. */
  line: number;
}

/** Texto visível de um título, sem marcadores inline. */
function plainInline(value: string): string {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&[a-z#0-9]+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Mesmo id no HTML e no sumário, com sufixo para títulos repetidos. */
function headingSlug(text: string, used: Map<string, number>): string {
  const base =
    plainInline(text)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'secao';
  const count = used.get(base) ?? 0;
  used.set(base, count + 1);
  return count === 0 ? base : `${base}-${count + 1}`;
}

function normalizeSource(source: string): string {
  return String(source ?? '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

/**
 * Títulos do arquivo original, na ordem em que aparecem. O sumário usa estes
 * dados; o HTML recebe os mesmos ids na mesma ordem.
 */
export function extractMarkdownHeadings(source = ''): MarkdownHeading[] {
  const lines = normalizeSource(source).split('\n');
  const headings: MarkdownHeading[] = [];
  const used = new Map<string, number>();
  let fence: string | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (fence) {
      if (isFenceClose(line, fence)) fence = null;
      continue;
    }
    const open = FENCE_LINE.exec(line);
    if (open && !(open[2][0] === '`' && open[3].includes('`'))) {
      fence = open[2];
      continue;
    }
    const atx = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (atx) {
      const text = plainInline(atx[2]);
      if (text) headings.push({ level: atx[1].length, text, id: headingSlug(text, used), line: index + 1 });
      continue;
    }
    const next = lines[index + 1];
    if (next && line.trim() && SETEXT_LINE.test(next) && !/^ {0,3}(?:[-*+]|\d{1,9}[.)])\s/.test(line)) {
      const text = plainInline(line);
      if (text) {
        headings.push({
          level: next.trim().startsWith('=') ? 1 : 2,
          text,
          id: headingSlug(text, used),
          line: index + 1,
        });
        index += 1;
      }
    }
  }
  return headings;
}

/** Linhas (0-based) que começam uma tarefa GFM, para ligar a caixa ao texto. */
export function extractTaskLines(source = ''): number[] {
  const lines = normalizeSource(source).split('\n');
  const taskLines: number[] = [];
  let fence: string | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (fence) {
      if (isFenceClose(line, fence)) fence = null;
      continue;
    }
    const open = FENCE_LINE.exec(line);
    if (open && !(open[2][0] === '`' && open[3].includes('`'))) {
      fence = open[2];
      continue;
    }
    if (/^\s*(?:[-*+]|\d{1,9}[.)])\s+\[[ xX]\]\s+/.test(line)) taskLines.push(index);
  }
  return taskLines;
}

/** Dá id a cada título renderizado, na mesma sequência do sumário. */
function addHeadingIds(html: string): string {
  if (!/<h[1-6][\s>]/i.test(html)) return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  const used = new Map<string, number>();
  template.content.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6').forEach((heading) => {
    heading.id = headingSlug(heading.textContent ?? '', used);
  });
  return template.innerHTML;
}

function decorateCodeBlocks(html: string): string {
  return html.replace(
    /<pre><code(?: class="hljs language-([^"]*)")?>([\s\S]*?)<\/code><\/pre>/g,
    (_match, lang: string | undefined, code: string) => {
      const name = lang || 'texto';
      return `<div class="code-block"><div class="code-block__bar"><span class="code-block__lang">${escapeHtml(
        name,
      )}</span><button class="code-block__copy" type="button" data-copy-code aria-label="Copiar código">Copiar</button></div><pre><code class="hljs language-${escapeHtml(
        name,
      )}">${code}</code></pre></div>`;
    },
  );
}

/**
 * As listas de tarefas do GFM chegam como `input[type=checkbox]` soltos dentro
 * do `<li>`. Aqui elas ganham a marcação que o CSS usa: caixa moderna e o texto
 * separado do controle, para poder ser riscado quando a tarefa está concluída.
 */
function decorateTaskLists(html: string, taskLines: number[]): string {
  if (!html.includes('type="checkbox"')) return html;
  const template = document.createElement('template');
  template.innerHTML = html;
  const boxes = template.content.querySelectorAll<HTMLInputElement>(
    'li > input[type="checkbox"], li > p > input[type="checkbox"]',
  );
  if (boxes.length === 0) return html;

  for (const [index, box] of boxes.entries()) {
    const sourceLine = taskLines[index];
    if (sourceLine !== undefined) box.dataset.taskLine = String(sourceLine);
    // O GFM entrega a caixa desativada; aqui ela vira o controle da tarefa.
    box.disabled = false;
    box.removeAttribute('disabled');
    const host = box.parentElement;
    const item = host?.closest('li');
    if (!host || !item) continue;
    item.classList.add('task-list-item');
    item.parentElement?.classList.add('contains-task-list');

    // O item flex é um bloco; o texto fica num span inline para o risco
    // acompanhar só as letras (e não a largura inteira do item).
    const body = document.createElement('span');
    body.className = 'task-list-item__body';
    const text = document.createElement('span');
    text.className = 'task-list-item__text';
    body.appendChild(text);
    let node = box.nextSibling;
    while (node) {
      // Listas aninhadas ficam fora do texto riscado.
      if (node.nodeType === 1 && /^(UL|OL)$/.test((node as Element).tagName)) break;
      const next = node.nextSibling;
      text.appendChild(node);
      node = next;
    }
    // O texto fica junto da caixa; listas aninhadas vão para a linha de baixo.
    if (text.childNodes.length > 0) host.insertBefore(body, node);
  }

  return template.innerHTML;
}

const MENTION_RE = /@([\p{L}\w][\p{L}\w./-]*)/gu;
const TRAILING_PUNCTUATION = /[.,;:!?]+$/;

/**
 * Referências (@arquivo.ts, @contexto.txt) ganham cor própria na prova.
 * Só o que existe no projeto vira destaque, o resto continua texto comum.
 */
function decorateMentions(html: string, refs: string[]): string {
  if (refs.length === 0 || !html.includes('@')) return html;
  const names = new Set(refs.map((ref) => ref.toLowerCase()));
  const template = document.createElement('template');
  template.innerHTML = html;

  const walker = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
  const targets: Text[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || !node.textContent?.includes('@')) continue;
    if (parent.closest('code, pre, a, .mention-ref')) continue;
    targets.push(node as Text);
  }

  for (const node of targets) {
    const value = node.textContent ?? '';
    let cursor = 0;
    let fragment: DocumentFragment | null = null;
    MENTION_RE.lastIndex = 0;
    for (let match = MENTION_RE.exec(value); match; match = MENTION_RE.exec(value)) {
      const raw = match[1];
      const name = raw.replace(TRAILING_PUNCTUATION, '');
      if (!names.has(name.toLowerCase())) continue;
      if (!fragment) fragment = document.createDocumentFragment();
      fragment.appendChild(document.createTextNode(value.slice(cursor, match.index)));
      const chip = document.createElement('span');
      chip.className = 'mention-ref';
      chip.textContent = `@${name}`;
      fragment.appendChild(chip);
      cursor = match.index + name.length + 1;
      MENTION_RE.lastIndex = cursor;
    }
    if (fragment) {
      fragment.appendChild(document.createTextNode(value.slice(cursor)));
      node.replaceWith(fragment);
    }
  }

  return template.innerHTML;
}

export function renderMarkdown(source = '', refs: string[] = []): string {
  const normalized = normalizeSource(source);
  const text = linesForPreview(normalized);
  const rawHtml = md.parse(text) as string;
  const html = DOMPurify.sanitize(rawHtml, {
    ADD_ATTR: ['target', 'rel', 'loading', 'align', 'aria-hidden', 'style'],
    ADD_TAGS: [
      'annotation',
      'math',
      'semantics',
      'mrow',
      'mi',
      'mn',
      'mo',
      'ms',
      'mtext',
      'mspace',
      'msub',
      'msup',
      'msubsup',
      'mfrac',
      'msqrt',
      'mroot',
      'mstyle',
      'mpadded',
      'mphantom',
      'menclose',
      'mtable',
      'mtr',
      'mtd',
      'maction',
      'mglyph',
      'mlabeledtr',
      'mmultiscripts',
      'mover',
      'munder',
      'munderover',
      'none',
    ],
  });
  const withIds = addHeadingIds(decorateCodeBlocks(html));
  return decorateMentions(decorateTaskLists(withIds, extractTaskLines(normalized)), refs);
}
