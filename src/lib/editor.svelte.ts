export type FormatKind = 'bold' | 'italic' | 'heading' | 'code' | 'link' | 'list' | 'quote';

export type FormatState = Record<FormatKind, boolean>;

const idleState = (): FormatState => ({
  bold: false,
  italic: false,
  heading: false,
  code: false,
  link: false,
  list: false,
  quote: false,
});

const HEADING_LINE = /^ {0,3}#{1,6}\s+/;
const LIST_LINE = /^ {0,3}(?:[-*+]|\d{1,9}[.)])\s+/;
const QUOTE_LINE = /^ {0,3}>\s?/;
const LINK_SPAN = /\[[^\]]*\]\([^)]*\)/;

type Snapshot = { value: string; start: number; end: number };

const HISTORY_LIMIT = 200;
/* Digitação contínua vira um passo só: uma pausa curta abre o próximo. */
const TYPE_GROUP_MS = 600;

/**
 * O editor é um textarea nativo (leve e previsível nas duas WebViews).
 * Este controlador concentra as ações de formatação que a barra dispara.
 *
 * Toda ação da barra é um interruptor: aplicar duas vezes desfaz o formato em
 * vez de empilhar marcadores (`****texto****`).
 *
 * O histórico é próprio: setar `value` pelo código zera o desfazer nativo da
 * WebView, então Ctrl+Z e Ctrl+Shift+Z passam por aqui.
 */
class EditorController {
  element = $state<HTMLTextAreaElement | null>(null);
  active = $state<FormatState>(idleState());
  #write: ((value: string) => void) | null = null;
  #past: Snapshot[] = [];
  #future: Snapshot[] = [];
  #current: Snapshot | null = null;
  #lastEditAt = 0;

  register(element: HTMLTextAreaElement, write: (value: string) => void): void {
    this.element = element;
    this.#write = write;
    this.reset(element.value);
    this.refresh();
  }

  unregister(): void {
    this.element = null;
    this.#write = null;
    this.reset('');
    this.active = idleState();
  }

  /** Documento novo: o histórico da aba anterior não vale mais. */
  reset(value: string): void {
    this.#past = [];
    this.#future = [];
    this.#current = { value, start: 0, end: 0 };
    this.#lastEditAt = 0;
  }

  #remember(snapshot: Snapshot): void {
    this.#past.push(snapshot);
    if (this.#past.length > HISTORY_LIMIT) this.#past.shift();
  }

  /** Um passo novo descarta o que existia para refazer. */
  #push(snapshot: Snapshot): void {
    this.#remember(snapshot);
    this.#future = [];
    this.#lastEditAt = 0;
  }

  /** Registra uma edição feita no textarea (digitação, colar, recortar). */
  record(value: string, start: number, end: number): void {
    const current = this.#current;
    if (!current) {
      this.#current = { value, start, end };
      return;
    }
    if (current.value === value) {
      current.start = start;
      current.end = end;
      return;
    }
    const now = Date.now();
    /* Sem pausa desde a última edição, o surto de digitação é um passo só. */
    if (now - this.#lastEditAt > TYPE_GROUP_MS) this.#push(current);
    this.#lastEditAt = now;
    this.#current = { value, start, end };
  }

  /** Restaura um retrato e devolve o foco com a seleção no lugar certo. */
  #restore(snapshot: Snapshot): void {
    const element = this.element;
    if (!element) return;
    element.value = snapshot.value;
    this.#write?.(snapshot.value);
    element.focus();
    element.setSelectionRange(snapshot.start, snapshot.end);
    this.#current = { ...snapshot };
    this.#lastEditAt = 0;
    this.refresh();
  }

  undo(): void {
    if (!this.#past.length) return;
    const previous = this.#past.pop()!;
    if (this.#current) this.#future.push(this.#current);
    this.#restore(previous);
  }

  redo(): void {
    if (!this.#future.length) return;
    const next = this.#future.pop()!;
    if (this.#current) this.#remember(this.#current);
    this.#restore(next);
  }

  focus(): void {
    this.element?.focus();
  }

  value(): string {
    return this.element?.value ?? '';
  }

  get selection(): { start: number; end: number; text: string } {
    const element = this.element;
    if (!element) return { start: 0, end: 0, text: '' };
    return {
      start: element.selectionStart,
      end: element.selectionEnd,
      text: element.value.slice(element.selectionStart, element.selectionEnd),
    };
  }

  #commit(next: string, start: number, end: number): void {
    const element = this.element;
    if (!element) return;
    if (this.#current && this.#current.value !== next) this.#push(this.#current);
    element.value = next;
    this.#write?.(next);
    element.focus();
    element.setSelectionRange(start, end);
    this.#current = { value: next, start, end };
    this.refresh();
  }

  /**
   * Profundidade de um marcador antes de `index`, contando sequências inteiras
   * (uma cerca `***` abre negrito e itálico ao mesmo tempo).
   */
  #depth(value: string, lineStart: number, index: number, char: string, size: number): number {
    let depth = 0;
    let cursor = lineStart;
    while (cursor < index) {
      if (value[cursor] !== char) {
        cursor += 1;
        continue;
      }
      let run = 0;
      while (cursor + run < index && value[cursor + run] === char) run += 1;
      depth += size === 1 ? run % 2 : run >= size ? 1 : 0;
      cursor += Math.max(run, 1);
    }
    return depth % 2;
  }

  /** Marcadores que envolvem a seleção, quando ela está dentro de um par na mesma linha. */
  #enclosing(
    value: string,
    start: number,
    end: number,
    char: string,
    size: number,
  ): { from: number; to: number } | null {
    const marker = char.repeat(size);
    const lineStart = value.lastIndexOf('\n', start - 1) + 1;
    const lineBreak = value.indexOf('\n', end);
    const lineEnd = lineBreak === -1 ? value.length : lineBreak;

    if (this.#depth(value, lineStart, start, char, size) !== 1) return null;
    if (end > start && this.#depth(value, lineStart, end, char, size) !== 1) return null;

    let from = -1;
    for (let i = start - size; i >= lineStart; i -= 1) {
      if (value.startsWith(marker, i)) {
        from = i;
        break;
      }
    }
    if (from === -1) return null;

    let to = -1;
    for (let i = end; i <= lineEnd - size; i += 1) {
      if (value.startsWith(marker, i)) {
        to = i;
        break;
      }
    }
    if (to === -1 || to + size > lineEnd) return null;

    return { from, to };
  }

  /**
   * Cursor dentro dos próprios marcadores (`**|negrito**`): anda até a borda
   * que ainda está dentro do par, para o formato ligado aparecer e desligar.
   */
  #markerEdge(value: string, index: number, char: string, size: number): number {
    if (value[index - 1] !== char && value[index] !== char) return index;
    let from = index;
    while (from > 0 && value[from - 1] === char) from -= 1;
    let to = index;
    while (to < value.length && value[to] === char) to += 1;
    if (!(index > from && index < to)) return index;
    const lineStart = value.lastIndexOf('\n', from - 1) + 1;
    if (this.#depth(value, lineStart, from, char, size) === 1) return from;
    if (this.#depth(value, lineStart, to, char, size) === 1) return to;
    return index;
  }

  /** Quantos marcadores iguais encostam na seleção, à esquerda e à direita. */
  #runs(value: string, start: number, end: number, char: string): { before: number; after: number } {
    let before = 0;
    while (start - before - 1 >= 0 && value[start - before - 1] === char) before += 1;
    let after = 0;
    while (end + after < value.length && value[end + after] === char) after += 1;
    return { before, after };
  }

  /** Envolve a seleção (ou o cursor) preservando o texto e a posição. */
  wrap(before: string, after = before, placeholder = 'texto'): void {
    const element = this.element;
    if (!element) return;
    const { selectionStart: start, selectionEnd: end } = element;
    const current = element.value;
    const selected = current.slice(start, end) || placeholder;
    const next = current.slice(0, start) + before + selected + after + current.slice(end);
    const caret = start + before.length;
    this.#commit(next, caret, caret + selected.length);
  }

  /** Liga e desliga um marcador simétrico: negrito, itálico e código inline. */
  #toggleMarker(char: string, size: number, placeholder: string): void {
    const element = this.element;
    if (!element) return;
    const current = element.value;
    const { selectionStart: start, selectionEnd: end } = element;
    const selected = current.slice(start, end);
    const marker = char.repeat(size);

    // A própria seleção já traz os marcadores.
    if (
      selected.length > marker.length * 2 &&
      selected.startsWith(marker) &&
      selected.endsWith(marker) &&
      selected[marker.length] !== char &&
      selected[selected.length - marker.length - 1] !== char
    ) {
      const inner = selected.slice(size, selected.length - size);
      this.#commit(current.slice(0, start) + inner + current.slice(end), start, start + inner.length);
      return;
    }

    // Os marcadores encostam por fora da seleção.
    const runs = this.#runs(current, start, end, char);
    const removable =
      char === '*'
        ? size === 1
          ? runs.before % 2 === 1 && runs.after % 2 === 1
          : runs.before >= 2 && runs.after >= 2
        : runs.before === size && runs.after === size;

    if (removable) {
      const from = start - size;
      const to = end + size;
      this.#commit(current.slice(0, from) + selected + current.slice(to), from, from + selected.length);
      return;
    }

    // Cursor (ou trecho) dentro de um par: desliga o formato do trecho inteiro.
    const inside = start === end ? this.#markerEdge(current, start, char, size) : start;
    const span = this.#enclosing(current, inside, start === end ? inside : end, char, size);
    if (span) {
      const inner = current.slice(span.from + marker.length, span.to);
      const next = current.slice(0, span.from) + inner + current.slice(span.to + marker.length);
      this.#commit(next, span.from, span.from + inner.length);
      return;
    }

    // Cursor dentro do outro marcador de ênfase: aplica o formato no trecho todo.
    if (char === '*' && start === end) {
      const otherSize = size === 2 ? 1 : 2;
      const other = this.#enclosing(current, inside, start === end ? inside : end, char, otherSize);
      if (other) {
        const inner = current.slice(other.from + otherSize, other.to);
        const next =
          current.slice(0, other.from + otherSize) + marker + inner + marker + current.slice(other.to);
        const caret = other.from + otherSize + marker.length;
        this.#commit(next, caret, caret + inner.length);
        return;
      }
    }

    // Cursor solto: abre o par e deixa o cursor no meio, pronto para digitar.
    if (start === end) {
      const caret = start + size;
      this.#commit(current.slice(0, start) + marker + marker + current.slice(end), caret, caret);
      return;
    }

    this.wrap(marker, marker, placeholder);
  }

  /** Liga e desliga um prefixo no começo de cada linha selecionada. */
  #togglePrefix(marker: string, rule: RegExp): void {
    const element = this.element;
    if (!element) return;
    const current = element.value;
    const { selectionStart: start, selectionEnd: end } = element;
    const lineStart = current.lastIndexOf('\n', start - 1) + 1;
    const breakIndex = current.indexOf('\n', end);
    const blockEnd = breakIndex === -1 ? current.length : breakIndex;
    const block = current.slice(lineStart, blockEnd);

    if (!block.trim()) {
      const caret = lineStart + marker.length;
      this.#commit(current.slice(0, lineStart) + marker + current.slice(blockEnd), caret, caret);
      return;
    }

    const lines = block.split('\n');
    const filled = lines.filter((line) => line.trim().length > 0);
    const marked = filled.length > 0 && filled.every((line) => rule.test(line));
    const next = marked
      ? lines.map((line) => (line.trim() ? line.replace(rule, '') : line))
      : lines.map((line) => (line.trim() && !rule.test(line) ? marker + line.trimStart() : line));
    const text = next.join('\n');
    this.#commit(current.slice(0, lineStart) + text + current.slice(blockEnd), lineStart, lineStart + text.length);
  }

  /** Cerca de código fechada que contém a posição, se houver. */
  #fence(value: string, index: number): { open: number; close: number } | null {
    const fence = /^ {0,3}```[^\n]*$/gm;
    let open = -1;
    let match: RegExpExecArray | null;
    while ((match = fence.exec(value))) {
      if (match.index > index) return open === -1 ? null : { open, close: match.index };
      open = open === -1 ? match.index : -1;
    }
    return null;
  }

  /** Remove a cerca que envolve o cursor, devolvendo o bloco como texto comum. */
  #toggleFence(value: string, caret: number, fence: { open: number; close: number }): void {
    const openEnd = value.indexOf('\n', fence.open);
    if (openEnd === -1) return;
    const closeEnd = value.indexOf('\n', fence.close);
    const closeStop = closeEnd === -1 ? value.length : closeEnd + 1;
    const removed = openEnd + 1 - fence.open;
    const next = value.slice(0, fence.open) + value.slice(openEnd + 1, fence.close) + value.slice(closeStop);
    const position = Math.max(fence.open, caret - removed);
    this.#commit(next, position, position);
  }

  /** Liga e desliga a cerca de código em volta de um bloco. */
  #toggleBlockCode(): void {
    const element = this.element;
    if (!element) return;
    const current = element.value;
    const { selectionStart: start, selectionEnd: end } = element;
    const selected = current.slice(start, end);
    if (/^```[^\n]*\n/.test(selected) && /```\s*$/.test(selected)) {
      const inner = selected.replace(/^```[^\n]*\n/, '').replace(/\n?```\s*$/, '');
      this.#commit(current.slice(0, start) + inner + current.slice(end), start, start + inner.length);
      return;
    }
    this.wrap('```\n', '\n```', 'código');
  }

  /** Liga e desliga um link em volta da seleção. */
  #toggleLink(): void {
    const element = this.element;
    if (!element) return;
    const current = element.value;
    const { selectionStart: start, selectionEnd: end } = element;
    const selected = current.slice(start, end);

    const direct = /^\[([\s\S]*)\]\(([^)]*)\)$/.exec(selected);
    if (direct) {
      const inner = direct[1];
      this.#commit(current.slice(0, start) + inner + current.slice(end), start, start + inner.length);
      return;
    }

    // Seleção dentro de um link existente: tira o link inteiro.
    const open = current.lastIndexOf('[', start - 1);
    const closeText = current.indexOf('](', end);
    if (open !== -1 && closeText !== -1) {
      const closeBlock = current.indexOf(')', closeText + 2);
      const cleanText = !current.slice(open + 1, start).includes('[') && !current.slice(end, closeText).includes(']');
      if (cleanText && closeBlock !== -1) {
        const inner = current.slice(open + 1, closeText);
        this.#commit(current.slice(0, open) + inner + current.slice(closeBlock + 1), open, open + inner.length);
        return;
      }
    }

    this.wrap('[', '](https://)', 'texto do link');
  }

  format(kind: FormatKind): void {
    const selection = this.selection.text;
    switch (kind) {
      case 'bold':
        this.#toggleMarker('*', 2, 'texto');
        break;
      case 'italic':
        this.#toggleMarker('*', 1, 'texto');
        break;

      case 'code': {
        if (selection.includes('\n')) {
          this.#toggleBlockCode();
          break;
        }
        const element = this.element;
        const fence = element ? this.#fence(element.value, element.selectionStart) : null;
        if (element && fence) this.#toggleFence(element.value, element.selectionStart, fence);
        else this.#toggleMarker('`', 1, 'código');
        break;
      }
      case 'link':
        this.#toggleLink();
        break;
      case 'list':
        this.#togglePrefix('- ', LIST_LINE);
        break;
      case 'quote':
        this.#togglePrefix('> ', QUOTE_LINE);
        break;
    }
  }

  /** Aplica um nível de título (1–3); repetir o mesmo nível remove. */
  heading(level: number): void {
    const element = this.element;
    if (!element) return;
    const current = element.value;
    const { selectionStart: start, selectionEnd: end } = element;
    const lineStart = current.lastIndexOf('\n', start - 1) + 1;
    const breakIndex = current.indexOf('\n', end);
    const blockEnd = breakIndex === -1 ? current.length : breakIndex;
    const block = current.slice(lineStart, blockEnd);
    const marker = `${'#'.repeat(level)} `;

    if (!block.trim()) {
      const caret = lineStart + marker.length;
      this.#commit(current.slice(0, lineStart) + marker + current.slice(blockEnd), caret, caret);
      return;
    }

    const exact = new RegExp(`^ {0,3}#{${level}}\\s+`);
    const lines = block.split('\n');
    const filled = lines.filter((line) => line.trim().length > 0);
    const same = filled.length > 0 && filled.every((line) => exact.test(line));
    const next = lines.map((line) => {
      if (!line.trim()) return line;
      if (same) return line.replace(exact, '');
      return `${'#'.repeat(level)} ${line.replace(HEADING_LINE, '').trimStart()}`;
    });
    const text = next.join('\n');
    this.#commit(current.slice(0, lineStart) + text + current.slice(blockEnd), lineStart, lineStart + text.length);
  }

  /** Recalcula quais formatos estão ligados onde o cursor está. */
  refresh(): void {
    const element = this.element;
    if (!element) {
      this.active = idleState();
      return;
    }
    const current = element.value;
    const { selectionStart: start, selectionEnd: end } = element;
    const selected = current.slice(start, end);

    const boldSelected =
      selected.length > 4 &&
      selected.startsWith('**') &&
      selected.endsWith('**') &&
      selected[2] !== '*' &&
      selected[selected.length - 3] !== '*';
    const italicSelected =
      selected.length > 2 &&
      selected.startsWith('*') &&
      selected.endsWith('*') &&
      !(selected.startsWith('**') && selected.endsWith('**'));

    const lineStart = current.lastIndexOf('\n', start - 1) + 1;
    const lineBreak = current.indexOf('\n', end);
    const line = current.slice(lineStart, lineBreak === -1 ? current.length : lineBreak);
    const offset = start - lineStart;
    let linked = LINK_SPAN.test(selected);
    if (!linked) {
      const scan = new RegExp(LINK_SPAN.source, 'g');
      let match: RegExpExecArray | null;
      while ((match = scan.exec(line))) {
        if (offset >= match.index && offset <= match.index + match[0].length) {
          linked = true;
          break;
        }
      }
    }

    const boldEdge = start === end ? this.#markerEdge(current, start, '*', 2) : start;
    const italicEdge = start === end ? this.#markerEdge(current, start, '*', 1) : start;
    this.active = {
      bold: boldSelected || this.#depth(current, lineStart, boldEdge, '*', 2) === 1,
      italic: italicSelected || this.#depth(current, lineStart, italicEdge, '*', 1) === 1,
      heading: HEADING_LINE.test(line),
      code:
        (selected.length > 2 && selected.startsWith('`') && selected.endsWith('`') && !selected.startsWith('``')) ||
        this.#depth(current, lineStart, start, '`', 1) === 1 ||
        this.#fence(current, start) !== null,
      link: linked,
      list: LIST_LINE.test(line),
      quote: QUOTE_LINE.test(line),
    };
  }

  /** Insere texto no cursor (ou substitui a seleção). */
  insert(text: string): void {
    const element = this.element;
    if (!element) return;
    const { selectionStart: start, selectionEnd: end } = element;
    const current = element.value;
    const needsBreak = start > 0 && current[start - 1] !== '\n' && !text.startsWith('\n');
    const payload = needsBreak ? `\n${text}` : text;
    const next = current.slice(0, start) + payload + current.slice(end);
    const caret = start + payload.length;
    this.#commit(next, caret, caret);
  }

  replaceSelection(text: string): void {
    const element = this.element;
    if (!element) return;
    const { selectionStart: start, selectionEnd: end } = element;
    const current = element.value;
    const next = current.slice(0, start) + text + current.slice(end);
    this.#commit(next, start, start + text.length);
  }

  /**
   * Linhas inteiras tocadas pela seleção (ou a linha do cursor, sem seleção).
   * Uma seleção que termina bem no começo de uma linha não inclui essa linha.
   */
  #lineBlock(value: string, start: number, end: number): { from: number; to: number } {
    const from = value.lastIndexOf('\n', start - 1) + 1;
    const probe = end > start && end > 0 && value[end - 1] === '\n' ? end - 1 : end;
    const breakIndex = value.indexOf('\n', probe);
    return { from, to: breakIndex === -1 ? value.length : breakIndex };
  }

  /**
   * Duplica a linha atual — ou as linhas tocadas pela seleção — para cima
   * (`-1`) ou para baixo (`1`). O cursor acompanha a cópia, na mesma coluna.
   */
  duplicateLines(direction: 1 | -1): void {
    const element = this.element;
    if (!element) return;
    const current = element.value;
    const { selectionStart: start, selectionEnd: end } = element;
    const { from, to } = this.#lineBlock(current, start, end);
    const block = current.slice(from, to);
    if (direction === 1) {
      const inserted = `\n${block}`;
      const next = current.slice(0, to) + inserted + current.slice(to);
      this.#commit(next, start + inserted.length, end + inserted.length);
    } else {
      const next = current.slice(0, from) + block + '\n' + current.slice(from);
      this.#commit(next, start, end);
    }
  }

  /**
   * Troca a linha atual — ou o bloco selecionado — com a de cima (`-1`) ou a
   * de baixo (`1`). Na primeira/última linha não há nada para trocar.
   */
  moveLines(direction: 1 | -1): void {
    const element = this.element;
    if (!element) return;
    const current = element.value;
    const { selectionStart: start, selectionEnd: end } = element;
    const { from, to } = this.#lineBlock(current, start, end);
    const block = current.slice(from, to);
    if (direction === -1) {
      if (from === 0) return;
      const prevEnd = from - 1;
      const prevStart = current.lastIndexOf('\n', prevEnd - 1) + 1;
      const prev = current.slice(prevStart, prevEnd);
      const shift = -(prev.length + 1);
      const next = current.slice(0, prevStart) + block + '\n' + prev + current.slice(to);
      this.#commit(next, start + shift, end + shift);
    } else {
      if (to >= current.length) return;
      const nextStart = to + 1;
      const breakIndex = current.indexOf('\n', nextStart);
      const nextEnd = breakIndex === -1 ? current.length : breakIndex;
      const neighbor = current.slice(nextStart, nextEnd);
      const shift = neighbor.length + 1;
      const next = current.slice(0, from) + neighbor + '\n' + block + current.slice(nextEnd);
      this.#commit(next, start + shift, end + shift);
    }
  }

  /** Substitui o documento inteiro (usado pela revisão local). */
  setValue(next: string): void {
    const element = this.element;
    if (!element) return;
    this.#commit(next, next.length, next.length);
  }

  /**
   * Troca o documento sem puxar o foco para o editor. A prévia usa isto para
   * editar células, alternar tarefas e formatar sem interromper o clique.
   */
  setValueQuiet(next: string): void {
    const element = this.element;
    if (!element) return;
    if (this.#current && this.#current.value !== next) this.#push(this.#current);
    element.value = next;
    this.#write?.(next);
    const start = Math.min(element.selectionStart, next.length);
    const end = Math.min(element.selectionEnd, next.length);
    this.#current = { value: next, start, end };
    this.#lastEditAt = 0;
    this.refresh();
  }

  select(start: number, end: number): void {
    const element = this.element;
    if (!element) return;
    element.focus();
    element.setSelectionRange(start, end);
    this.refresh();
  }

  contentTail(length: number): string {
    const element = this.element;
    if (!element) return '';
    const caret = element.selectionStart;
    return element.value.slice(Math.max(0, caret - length), caret);
  }

  caret(): number {
    return this.element?.selectionStart ?? 0;
  }
}

export const editor = new EditorController();
