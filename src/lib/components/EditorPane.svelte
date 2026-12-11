<script lang="ts">
  import { tick, onMount } from 'svelte';
  import {
    AlertTriangle,
    CheckCircle2,
    ChevronDown,
    ChevronUp,
    FileText,
    Search,
    Sparkles,
    X,
  } from '@lucide/svelte';
  import { ai } from '$lib/ai-state.svelte';
  import { editor } from '$lib/editor.svelte';
  import {
    FORMATABLE_KINDS,
    fileKind,
    fileKindInfo,
    formatDocumentText,
    offsetAt,
    stripFileExtension,
    validateFile,
    type FileKind,
    type ValidationIssue,
  } from '$lib/formats';
  import { modals } from '$lib/modals.svelte';
  import { aiCancel, aiGenerate, aiGenerateStream, listenAiStream } from '$lib/native';
  import { store } from '$lib/workspace.svelte';
  import { uid } from '$lib/utils';
  import { wordbook, type WordEntry } from '$lib/wordbook.svelte';
  import FileKindBadge from './FileKindBadge.svelte';
  import Button from './ui/Button.svelte';
  import Dialog from './ui/Dialog.svelte';

  let element = $state<HTMLTextAreaElement | null>(null);
  let text = $state('');
  let currentId = $state('');
  let mention = $state<{ query: string; start: number } | null>(null);
  let mentionPos = $state({ x: 20, y: 0, above: true });
  let wordPos = $state({ x: 20, y: 0, above: true });
  let wordHidden = $state(false);
  let wordIndex = $state(0);
  let mentionIndex = $state(0);
  let wordListEl = $state<HTMLDivElement | null>(null);
  let mentionListEl = $state<HTMLDivElement | null>(null);
  let scrollLeft = $state(0);
  let editorWidth = $state(0);
  let caret = $state(0);
  let suggestion = $state<{ text: string } | null>(null);
  let suggesting = $state(false);
  let activeStreamId = $state('');
  let selection = $state({ start: 0, end: 0, text: '' });
  let selectionBusy = $state(false);
  let selectionAnchor = $state<{ x: number; y: number; above: boolean } | null>(null);
  let selectionToolsEl = $state<HTMLDivElement | null>(null);
  let resultOpen = $state(false);
  let resultTitle = $state('Resultado');
  let resultText = $state('');
  let pendingRange = $state<{ start: number; end: number; text: string } | null>(null);
  let suggestTimer: ReturnType<typeof setTimeout> | null = null;
  let scrollTop = $state(0);
  let lineHeights = $state<number[]>([]);
  let lineHeightPx = $state(22);
  let measureFrame = 0;
  /* Alturas já medidas, por texto de linha e largura: só o que mudou é medido. */
  let measureCache: { width: number; lines: string[]; heights: number[] } = {
    width: 0,
    lines: [],
    heights: [],
  };

  let findOpen = $state(false);
  let findReplace = $state(false);
  let findQuery = $state('');
  let replaceQuery = $state('');
  let matchCase = $state(false);
  let findIndex = $state(0);
  let findInput = $state<HTMLInputElement | null>(null);
  let replaceInput = $state<HTMLInputElement | null>(null);
  let gotoOpen = $state(false);
  let gotoValue = $state('');
  let gotoInput = $state<HTMLInputElement | null>(null);

  const prompt = $derived(store.prompt);
  const kind = $derived<FileKind>(prompt ? fileKind(prompt.name) : 'txt');
  const info = $derived(fileKindInfo(kind));
  const textTools = $derived(kind === 'md' || kind === 'txt');
  const validation = $derived(info.structured ? validateFile(kind, text) : { ok: true, issues: [] });
  const issues = $derived(validation.issues);
  const lineCount = $derived(Math.max(1, text.split('\n').length));
  const activeLine = $derived(text.slice(0, Math.min(caret, text.length)).split('\n').length);
  const gutterWidth = $derived(Math.max(38, 18 + String(lineCount).length * 7));
  const matches = $derived.by(() => {
    if (!findQuery) return [] as number[];
    const source = matchCase ? text : text.toLowerCase();
    const needle = matchCase ? findQuery : findQuery.toLowerCase();
    if (!needle) return [] as number[];
    const found: number[] = [];
    let from = 0;
    while (from <= source.length - needle.length) {
      const at = source.indexOf(needle, from);
      if (at === -1) break;
      found.push(at);
      from = at + Math.max(1, needle.length);
    }
    return found;
  });
  const matchCount = $derived(matches.length);
  const currentMatch = $derived(matchCount ? Math.min(findIndex, matchCount - 1) : 0);
  /*
   * Trechos para a camada de destaque atrás do textarea: as demais
   * ocorrências ganham um amarelo claro e a atual, um amarelo forte. A
   * seleção do próprio textarea perde a cor quando o foco vai para o campo
   * de busca, então o destaque não pode depender só dela.
   */
  const findSegments = $derived.by(() => {
    if (!findOpen || !findQuery || !matches.length) return [] as { text: string; match: boolean; current: boolean; key: number }[];
    const segments: { text: string; match: boolean; current: boolean; key: number }[] = [];
    let cursor = 0;
    matches.forEach((offset, index) => {
      if (offset > cursor) segments.push({ text: text.slice(cursor, offset), match: false, current: false, key: segments.length });
      segments.push({
        text: text.slice(offset, offset + findQuery.length),
        match: true,
        current: index === currentMatch,
        key: segments.length,
      });
      cursor = offset + findQuery.length;
    });
    if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false, current: false, key: segments.length });
    return segments;
  });
  const issueByLine = $derived.by(() => {
    const lookup = new Map<number, ValidationIssue>();
    for (const issue of validation.issues) {
      if (!lookup.has(issue.line)) lookup.set(issue.line, issue);
    }
    return lookup;
  });

  const sizeTokens = { auto: 90, short: 40, medium: 90, long: 200 } as const;

  const placeholder = $derived.by(() => {
    if (kind === 'md') return '# Comece a escrever seu arquivo\n\nDigite @ para referenciar um arquivo ou anexo.';
    if (kind === 'txt') return 'Comece a escrever seu texto…';
    return `Escreva o conteúdo do arquivo ${info.label} aqui…`;
  });

  const wordPrefix = $derived.by(() => {
    if (!textTools || !text || selection.text.trim() || mention || suggestion || wordHidden) return '';
    const before = text.slice(0, caret);
    const match = /([\p{L}][\p{L}\p{M}\p{N}_'-]{1,32})$/u.exec(before);
    return match?.[1] ?? '';
  });

  const wordCandidates = $derived(wordPrefix ? wordbook.suggest(wordPrefix, 5) : []);

  /* A barra é ancorada no fim da seleção, mas nunca passa da borda do editor. */
  const selectionToolsStyle = $derived.by(() => {
    const anchor = selectionAnchor;
    if (!anchor) return '';
    const panelWidth = selectionToolsEl?.offsetWidth ?? 0;
    const hostWidth = element?.parentElement?.clientWidth ?? 0;
    const limit = Math.max(8, hostWidth - 8);
    const left = panelWidth
      ? Math.min(Math.max(8, anchor.x - panelWidth / 2), Math.max(8, limit - panelWidth))
      : anchor.x;
    return `left: ${Math.round(left)}px; top: ${Math.round(anchor.y)}px;`;
  });

  $effect(() => {
    if (!wordCandidates.length || !element) return;
    const point = caretPoint(element, caret);
    wordPos = { x: point.x, y: point.y, above: point.y > 248 };
  });

  const mentions = $derived.by(() => {
    if (!mention || !textTools) return [];
    const query = mention.query.toLowerCase();
    const project = store.project;
    const items = [
      ...project.prompts.map((item) => ({ kind: 'file' as const, name: item.name, insert: `@${item.name}` })),
      ...project.attachments.map((item) => ({ kind: 'attachment' as const, name: item.name, insert: `@${item.name}` })),
      ...(project.files ?? []).map((file) => ({ kind: 'file' as const, name: file, insert: `@${file}` })),
    ];
    /* Um anexo e um arquivo podem ter o mesmo nome: fica só a primeira referência. */
    const seen = new Set<string>();
    const unique = items.filter((item) => {
      if (seen.has(item.insert)) return false;
      seen.add(item.insert);
      return true;
    });
    return unique.filter((item) => item.name.toLowerCase().includes(query)).slice(0, 7);
  });

  const activeWordIndex = $derived(wordCandidates.length ? Math.min(Math.max(wordIndex, 0), wordCandidates.length - 1) : 0);
  const activeMentionIndex = $derived(mentions.length ? Math.min(Math.max(mentionIndex, 0), mentions.length - 1) : 0);

  $effect(() => {
    const active = prompt;
    if (active && active.id !== currentId) {
      currentId = active.id;
      text = active.content;
      lineHeights = Array.from(
        { length: Math.max(1, active.content.split('\n').length) },
        () => lineHeightPx,
      );
      editor.reset(active.content);
      suggestion = null;
      mention = null;
      selection = { start: 0, end: 0, text: '' };
      selectionAnchor = null;
      caret = 0;
      wordHidden = false;
      wordIndex = 0;
      mentionIndex = 0;
      void tick().then(() => {
        if (!element) return;
        element.scrollTop = 0;
        scrollTop = 0;
        scheduleMeasure();
      });
    }
  });

  onMount(() => {
    if (!element) return;
    const textarea = element;
    editor.register(textarea, (value) => {
      text = value;
      store.setContent(value);
      scheduleMeasure();
      scheduleSuggestion();
    });

    const observer = new ResizeObserver(() => scheduleMeasure());
    observer.observe(textarea);
    void document.fonts?.ready.then(() => scheduleMeasure());
    scheduleMeasure();

    return () => {
      observer.disconnect();
      if (measureFrame) cancelAnimationFrame(measureFrame);
      editor.unregister();
    };
  });

  /**
   * Altura de cada linha lógica, incluindo as que quebram em várias linhas.
   *
   * Só as linhas que mudaram são medidas: cada linha é um bloco próprio, então
   * a altura de uma depende apenas do texto dela e da largura disponível. O
   * cache evita recriar o espelho inteiro a cada tecla em arquivos longos.
   */
  function measureLines() {
    const el = element;
    if (!el) return;
    const style = getComputedStyle(el);
    const padLeft = Number.parseFloat(style.paddingLeft) || 0;
    const padRight = Number.parseFloat(style.paddingRight) || 0;
    const width = Math.max(40, el.clientWidth - padLeft - padRight);

    const lines = text.split('\n');
    const cache = measureCache;
    const reusable = cache.width === width ? cache : null;

    const heights: number[] = new Array(lines.length).fill(0);
    const pending: number[] = [];
    for (let index = 0; index < lines.length; index += 1) {
      if (reusable && reusable.lines[index] === lines[index]) {
        heights[index] = reusable.heights[index];
      } else {
        pending.push(index);
      }
    }

    const parsedLineHeight = Number.parseFloat(style.lineHeight);
    if (Number.isFinite(parsedLineHeight) && parsedLineHeight > 0) lineHeightPx = parsedLineHeight;

    if (pending.length) {
      const mirror = document.createElement('div');
      for (const prop of [
        'fontFamily',
        'fontSize',
        'fontWeight',
        'fontStyle',
        'fontVariant',
        'fontStretch',
        'fontKerning',
        'letterSpacing',
        'lineHeight',
        'textIndent',
        'textRendering',
        'textTransform',
        'wordSpacing',
        'tabSize',
        'direction',
      ] as const) {
        mirror.style[prop] = style[prop];
      }
      mirror.style.position = 'absolute';
      mirror.style.top = '0';
      mirror.style.left = `${el.offsetLeft}px`;
      mirror.style.width = `${width}px`;
      mirror.style.boxSizing = 'content-box';
      mirror.style.margin = '0';
      mirror.style.padding = '0';
      mirror.style.whiteSpace = 'pre-wrap';
      mirror.style.overflowWrap = 'break-word';
      mirror.style.wordBreak = 'normal';
      mirror.style.visibility = 'hidden';
      mirror.style.pointerEvents = 'none';

      for (const index of pending) {
        const row = document.createElement('div');
        row.textContent = lines[index].length ? lines[index] : '\u200b';
        mirror.appendChild(row);
      }

      const host = el.parentElement;
      if (!host) return;
      host.appendChild(mirror);
      const measured = Array.from(mirror.children).map((row) => row.getBoundingClientRect().height);
      mirror.remove();

      pending.forEach((index, position) => {
        heights[index] = Math.max(1, Math.round(measured[position] * 100) / 100);
      });
    }

    measureCache = { width, lines, heights };

    if (
      heights.length !== lineHeights.length ||
      heights.some((height, index) => Math.abs(height - (lineHeights[index] ?? 0)) > 0.4)
    ) {
      lineHeights = heights;
    }
  }

  function scheduleMeasure() {
    if (measureFrame) cancelAnimationFrame(measureFrame);
    measureFrame = requestAnimationFrame(() => {
      measureFrame = 0;
      measureLines();
    });
  }

  function syncScroll(event: Event) {
    scrollTop = (event.currentTarget as HTMLTextAreaElement).scrollTop;
    scrollLeft = (event.currentTarget as HTMLTextAreaElement).scrollLeft;
    /* A barra de revisão acompanha o texto quando a vista rola. */
    if (selectionAnchor) measureSelectionAnchor();
  }

  function scrollEditorToLine(line: number) {
    const el = element;
    if (!el) return;
    let top = 0;
    for (let index = 0; index < Math.max(0, line - 1); index += 1) {
      top += lineHeights[index] ?? lineHeightPx;
    }
    el.scrollTop = Math.max(0, top - el.clientHeight * 0.28);
    scrollTop = el.scrollTop;
  }

  function jumpToOffset(offset: number, line: number) {
    const el = element;
    if (!el) return;
    el.focus();
    el.setSelectionRange(offset, offset);
    scrollEditorToLine(line);
    syncSelection();
  }

  function jumpToLine(line: number) {
    jumpToOffset(offsetAt(text, line, 1), line);
  }

  function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /** Seleciona a ocorrência sem tirar o foco do campo de busca. */
  function selectMatch(index: number, focusEditor = false) {
    const el = element;
    if (!el || !matchCount) return;
    const next = ((index % matchCount) + matchCount) % matchCount;
    findIndex = next;
    const offset = matches[next];
    const line = text.slice(0, offset).split('\n').length;
    if (focusEditor) el.focus();
    el.setSelectionRange(offset, offset + findQuery.length);
    scrollEditorToLine(line);
    syncSelection();
  }

  /* Ctrl+F e Ctrl+H abrem o painel já com a linha de substituição. */
  function openFind(withReplace: boolean, focusReplace = withReplace) {
    if (!prompt || store.view !== 'editor') return;
    const selected = selection.text;
    if (!findOpen && selected && !selected.includes('\n')) findQuery = selected;
    findReplace = withReplace;
    findOpen = true;
    gotoOpen = false;
    const start = selection.start;
    void tick().then(() => {
      const first = matches.findIndex((offset) => offset >= start);
      findIndex = first >= 0 ? first : 0;
      selectMatch(findIndex);
      findInput?.focus();
      findInput?.select();
      if (focusReplace) replaceInput?.focus();
    });
  }

  function closeFind() {
    findOpen = false;
    findReplace = false;
    element?.focus();
  }

  function nextMatch() {
    if (matchCount) selectMatch(currentMatch + 1);
  }

  function prevMatch() {
    if (matchCount) selectMatch(currentMatch - 1);
  }

  function replaceCurrent() {
    const el = element;
    if (!el || !matchCount) return;
    const offset = matches[currentMatch];
    el.focus();
    el.setSelectionRange(offset, offset + findQuery.length);
    editor.replaceSelection(replaceQuery);
    text = editor.value();
    void tick().then(() => {
      if (!matches.length) {
        findIndex = 0;
        findInput?.focus();
        return;
      }
      selectMatch(Math.min(currentMatch, matches.length - 1));
      findInput?.focus();
    });
  }

  function replaceAll() {
    if (!findQuery || !matches.length) return;
    const expression = new RegExp(escapeRegExp(findQuery), matchCase ? 'g' : 'gi');
    const count = matches.length;
    const next = text.replace(expression, () => replaceQuery);
    editor.setValueQuiet(next);
    store.setContent(next);
    text = next;
    findIndex = 0;
    void tick().then(() => findInput?.focus());
    store.notify(`${count} ${count === 1 ? 'ocorrência substituída' : 'ocorrências substituídas'}.`);
  }

  /** Alt+Shift+F: formata o documento inteiro conforme a linguagem do arquivo. */
  async function formatCurrentDocument() {
    if (!prompt) return;
    if (!FORMATABLE_KINDS.includes(kind)) {
      store.notify('Formatar vale para Markdown, JSON, XML e YAML.', 'error');
      return;
    }
    if (!text.trim()) {
      store.notify('Nada para formatar.', 'error');
      return;
    }
    if (info.structured && !validation.ok) {
      store.notify('Corrija a sintaxe antes de formatar.', 'error');
      return;
    }
    try {
      const next = await formatDocumentText(kind, text);
      if (next === text) {
        store.notify('O documento já está formatado.');
        return;
      }
      const caretPos = Math.min(editor.caret(), next.length);
      editor.setValueQuiet(next);
      editor.select(caretPos, caretPos);
      text = next;
      syncSelection();
      scheduleMeasure();
      store.notify('Documento formatado.');
    } catch (error) {
      store.notify(
        `Não foi possível formatar: ${error instanceof Error ? error.message : String(error)}`,
        'error',
      );
    }
  }

  /** Mantém a linha selecionada do popup visível, rolando só o popup. */
  function scrollSelectedIntoView(container: HTMLElement | null) {
    const row = container?.querySelector<HTMLElement>('[data-selected="true"]');
    if (!container || !row) return;
    const top = row.offsetTop;
    const bottom = top + row.offsetHeight;
    if (top < container.scrollTop) container.scrollTop = top;
    else if (bottom > container.scrollTop + container.clientHeight) {
      container.scrollTop = bottom - container.clientHeight;
    }
  }

  function moveAutocompleteSelection(which: 'word' | 'mention', delta: 1 | -1) {
    if (which === 'word' && wordCandidates.length) {
      wordIndex = (activeWordIndex + delta + wordCandidates.length) % wordCandidates.length;
      void tick().then(() => scrollSelectedIntoView(wordListEl));
    } else if (which === 'mention' && mentions.length) {
      mentionIndex = (activeMentionIndex + delta + mentions.length) % mentions.length;
      void tick().then(() => scrollSelectedIntoView(mentionListEl));
    }
  }

  function openGoto() {
    if (!prompt || store.view !== 'editor') return;
    gotoValue = String(activeLine);
    gotoOpen = true;
    findOpen = false;
    void tick().then(() => {
      gotoInput?.focus();
      gotoInput?.select();
    });
  }

  function goToLine() {
    const parsed = Number.parseInt(gotoValue, 10);
    if (!Number.isFinite(parsed)) return;
    jumpToLine(Math.min(lineCount, Math.max(1, parsed)));
    gotoOpen = false;
    element?.focus();
  }

  function onFindKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.shiftKey) prevMatch();
      else nextMatch();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeFind();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'h') {
      event.preventDefault();
      findReplace = true;
      void tick().then(() => replaceInput?.focus());
    }
  }

  function onReplaceKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      replaceCurrent();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      closeFind();
    }
  }

  function onGotoKey(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      goToLine();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      gotoOpen = false;
      element?.focus();
    }
  }

  function onGlobalKeydown(event: KeyboardEvent) {
    const mod = event.ctrlKey || event.metaKey;
    if (!mod || event.altKey) return;
    if (!store.prompt || store.view !== 'editor' || store.settingsOpen || store.paletteOpen) return;
    const key = event.key.toLowerCase();
    if (key === 'f') {
      event.preventDefault();
      openFind(true, false);
    } else if (key === 'h') {
      event.preventDefault();
      openFind(true);
    } else if (key === 'g') {
      event.preventDefault();
      openGoto();
    }
  }

  /** Ao mudar a busca, a primeira ocorrência é selecionada e o contador zera. */
  function resetFind() {
    findIndex = 0;
    void tick().then(() => selectMatch(0));
  }

  function toggleCase() {
    matchCase = !matchCase;
    resetFind();
  }

  function jumpToIssue(issue: ValidationIssue) {
    jumpToOffset(Math.min(issue.offset, text.length), issue.line);
  }

  function syncSelection() {
    const el = element;
    if (!el) return;
    selection = {
      start: el.selectionStart,
      end: el.selectionEnd,
      text: el.value.slice(el.selectionStart, el.selectionEnd),
    };
    caret = el.selectionStart;
    if (selection.text.trim()) suggestion = null;
    if (mention) placeMention(el.selectionStart);
    if (selection.text.trim()) measureSelectionAnchor();
    else selectionAnchor = null;
    editor.refresh();
  }

  const MIRROR_PROPS = [
    'fontFamily',
    'fontSize',
    'fontWeight',
    'fontStyle',
    'letterSpacing',
    'lineHeight',
    'paddingTop',
    'paddingRight',
    'paddingBottom',
    'paddingLeft',
    'textIndent',
    'textTransform',
    'borderTopWidth',
    'borderRightWidth',
    'borderBottomWidth',
    'borderLeftWidth',
  ] as const;

  /** Posição do cursor em pixels, relativa à moldura do editor. */
  function caretPoint(el: HTMLTextAreaElement, index: number): { x: number; y: number } {
    const host = el.parentElement;
    if (!host) return { x: 20, y: 0 };
    const style = getComputedStyle(el);
    const mirror = document.createElement('div');
    for (const prop of MIRROR_PROPS) mirror.style[prop] = style[prop];
    mirror.style.position = 'absolute';
    mirror.style.top = '0';
    mirror.style.left = '0';
    mirror.style.boxSizing = 'border-box';
    /* clientWidth exclui bordas e inclui o padding: é exatamente a largura útil. */
    mirror.style.width = `${el.clientWidth}px`;
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.overflowWrap = 'break-word';
    mirror.style.wordBreak = 'normal';
    mirror.style.visibility = 'hidden';
    mirror.style.pointerEvents = 'none';
    mirror.textContent = el.value.slice(0, index);
    const marker = document.createElement('span');
    marker.textContent = '\u200b';
    mirror.appendChild(marker);
    host.appendChild(mirror);
    const hostRect = host.getBoundingClientRect();
    const rect = marker.getBoundingClientRect();
    mirror.remove();
    return {
      x: Math.min(Math.max(8, rect.left - hostRect.left), Math.max(8, host.clientWidth - 308)),
      y: rect.top - hostRect.top - el.scrollTop,
    };
  }

  function placeMention(caret: number) {
    if (!element) return;
    const point = caretPoint(element, caret);
    mentionPos = { x: point.x, y: point.y, above: point.y > 248 };
  }

  /**
   * Ponto (relativo à moldura do editor) onde o índice cai no texto.
   *
   * `caretPoint` limita o x à largura do menu de @menções; para a barra de
   * revisão isso jogava o x para o canto da numeração. Aqui a medida é exata:
   * o espelho começa na origem do próprio textarea.
   */
  function textPoint(el: HTMLTextAreaElement, index: number): { x: number; y: number } {
    const host = el.parentElement;
    if (!host) return { x: 0, y: 0 };
    const style = getComputedStyle(el);
    const mirror = document.createElement('div');
    for (const prop of MIRROR_PROPS) mirror.style[prop] = style[prop];
    mirror.style.position = 'absolute';
    mirror.style.top = '0';
    mirror.style.left = '0';
    mirror.style.boxSizing = 'border-box';
    mirror.style.width = `${el.clientWidth}px`;
    mirror.style.whiteSpace = 'pre-wrap';
    mirror.style.overflowWrap = 'break-word';
    mirror.style.wordBreak = 'normal';
    mirror.style.visibility = 'hidden';
    mirror.style.pointerEvents = 'none';
    mirror.textContent = el.value.slice(0, Math.min(index, el.value.length));
    const marker = document.createElement('span');
    marker.textContent = '\u200b';
    mirror.appendChild(marker);
    host.appendChild(mirror);
    const hostRect = host.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const mirrorRect = mirror.getBoundingClientRect();
    const markerRect = marker.getBoundingClientRect();
    mirror.remove();
    return {
      x: elRect.left - hostRect.left + (markerRect.left - mirrorRect.left),
      y: elRect.top - hostRect.top + (markerRect.top - mirrorRect.top) - el.scrollTop,
    };
  }

  /**
   * Onde a barra de revisão deve aparecer: logo abaixo do fim da seleção
   * quando há espaço, senão acima. Quando a seleção está fora da vista (texto
   * rolado), a barra encosta na borda em vez de sair da janela.
   */
  function measureSelectionAnchor() {
    const el = element;
    const host = el?.parentElement;
    if (!el || !host) {
      selectionAnchor = null;
      return;
    }

    const end = Math.min(selection.end, el.value.length);
    const point = textPoint(el, end);
    const style = getComputedStyle(el);
    const lineHeight = Number.parseFloat(style.lineHeight) || lineHeightPx;
    const viewport = el.clientHeight || host.clientHeight || 0;

    const below = point.y + lineHeight + 6;
    const above = below + 40 > viewport;
    const y = above
      ? Math.min(Math.max(6, point.y - 6), Math.max(6, viewport - 6))
      : Math.max(6, Math.min(below, viewport - 40));

    selectionAnchor = { x: Math.max(8, point.x), y, above };
  }

  function updateMentions(value: string, caret: number) {
    if (!textTools) {
      mention = null;
      return;
    }
    const before = value.slice(0, caret);
    const match = /(?:^|\s)@([\p{L}\w.\- ]{0,28})$/u.exec(before);
    if (!match) {
      mention = null;
      return;
    }
    const at = before.lastIndexOf('@');
    mention = { query: match[1], start: at };
    mentionIndex = 0;
    placeMention(caret);
  }

  function insertMention(insert: string) {
    if (!mention) return;
    const start = mention.start;
    const end = element?.selectionStart ?? start;
    element?.focus();
    element?.setSelectionRange(start, end);
    editor.replaceSelection(`${insert} `);
    mention = null;
    wordHidden = true;
    text = editor.value();
    syncSelection();
  }

  function acceptWord(entry: WordEntry) {
    const el = element;
    if (!el) return;
    const current = el.value;
    const before = current.slice(0, el.selectionStart);
    const match = /([\p{L}][\p{L}\p{M}\p{N}_'-]{1,32})$/u.exec(before);
    if (!match) return;
    const typed = match[1];
    const tail = /^[\p{L}\p{M}\p{N}_'-]*/u.exec(current.slice(el.selectionStart))?.[0] ?? '';
    const start = el.selectionStart - typed.length;
    let replacement = entry.word;
    if (/^\p{Lu}/u.test(typed) && /^\p{Ll}/u.test(replacement)) {
      replacement = replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    el.focus();
    el.setSelectionRange(start, el.selectionStart + tail.length);
    editor.replaceSelection(replacement);
    wordHidden = true;
    suggestion = null;
    text = editor.value();
    caret = editor.caret();
    syncSelection();
  }

  function scheduleSuggestion() {
    if (suggestTimer) clearTimeout(suggestTimer);
    if (!textTools || !ai.available || store.data.ai.when === 'manual') return;
    const delay = store.data.ai.when === 'typing' ? 700 : 1200;
    suggestTimer = setTimeout(() => void requestSuggestion(), delay);
  }

  async function requestSuggestion() {
    if (!textTools) return;
    if (suggesting || !ai.available) {
      if (!ai.available) store.notify('Ligue a IA local nas configurações e inicie o Ollama.', 'error');
      return;
    }
    const context = editor.contentTail(1400);
    if (context.trim().length < 12) return;
    suggesting = true;
    ai.busy = true;
    activeStreamId = uid('ai');

    const applySuggestion = (raw: string) => {
      const clean = raw.replace(/^```[a-z]*\n?|```$/g, '').trim();
      if (!clean) return;
      /* O texto mudou enquanto a IA escrevia: a sugestão não vale mais. */
      if (editor.value().slice(0, editor.caret()) !== text.slice(0, editor.caret())) return;
      suggestion = {
        text: clean.startsWith(context.trimStart())
          ? clean.slice(context.trimStart().length).trim()
          : clean,
      };
    };

    let collected = '';
    let stop: () => void = () => {};
    try {
      stop = await listenAiStream(activeStreamId, {
        onChunk: (chunk) => {
          collected += chunk;
          applySuggestion(collected);
        },
        onError: (error) => ai.lastError = error,
      });
      await aiGenerateStream(activeStreamId, {
        model: store.data.ai.model,
        system:
          'Você continua textos em português do Brasil no tom do autor. Responda apenas com a continuação, sem repetir o texto enviado, sem cercas de código e sem explicações.',
        prompt: `Continue o texto abaixo exatamente de onde ele para:\n\n${context}`,
        maxTokens: sizeTokens[store.data.ai.size],
        temperature: 0.45,
      });
    } catch (error) {
      console.error(error);
      ai.lastError = String(error);
      store.notify('A IA local não respondeu desta vez.', 'error');
    } finally {
      stop();
      suggesting = false;
      ai.busy = false;
      activeStreamId = '';
    }
  }

  /** Interrompe a geração em andamento; o texto já recebido fica. */
  async function cancelSuggestion() {
    const id = activeStreamId;
    if (!id) return;
    try {
      await aiCancel(id);
    } catch (error) {
      console.error(error);
    }
  }

  function acceptSuggestion() {
    if (!suggestion) return;
    const suffix = suggestion.text.startsWith('\n') ? suggestion.text : ` ${suggestion.text}`;
    editor.insert(suffix);
    suggestion = null;
    wordHidden = true;
    text = editor.value();
    syncSelection();
  }

  async function runSelectionAction(action: 'reduce' | 'expand' | 'grammar') {
    const target = selection.text.trim();
    if (!target) return;
    const instructions = {
      reduce: 'Reescreva o texto abaixo de forma mais curta, mantendo o sentido. Responda só com o texto final.',
      expand: 'Reescreva o texto abaixo com mais detalhe e clareza, sem inventar fatos. Responda só com o texto final.',
      grammar: 'Corrija gramática, ortografia e pontuação do texto abaixo em português do Brasil, sem mudar o estilo. Responda só com o texto final.',
    } as const;
    const titles = { reduce: 'Versão reduzida', expand: 'Versão ampliada', grammar: 'Texto corrigido' } as const;
    if (!ai.available) {
      store.notify('A IA local precisa estar ligada para revisar a seleção.', 'error');
      return;
    }
    selectionBusy = true;
    ai.busy = true;
    pendingRange = { ...selection };
    try {
      const response = await aiGenerate({
        model: store.data.ai.model,
        system: 'Você é um editor de textos em português do Brasil. Responda apenas com o texto revisado.',
        prompt: `${instructions[action]}\n\n${target}`,
        maxTokens: 320,
        temperature: 0.3,
      });
      resultTitle = titles[action];
      resultText = response.trim();
      resultOpen = true;
    } catch (error) {
      console.error(error);
      store.notify('A IA local não respondeu desta vez.', 'error');
    } finally {
      selectionBusy = false;
      ai.busy = false;
    }
  }

  function applyResult() {
    if (pendingRange) {
      editor.select(pendingRange.start, pendingRange.end);
      editor.replaceSelection(resultText);
      text = editor.value();
    }
    resultOpen = false;
    pendingRange = null;
  }

  /** Depois de desfazer/refazer a lista de @precisa acompanhar o texto novo. */
  function afterHistory(target: HTMLTextAreaElement | null) {
    const el = target ?? element;
    if (!el) return;
    updateMentions(el.value, el.selectionStart);
    wordHidden = false;
    syncSelection();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && (findOpen || gotoOpen)) {
      event.preventDefault();
      findOpen = false;
      findReplace = false;
      gotoOpen = false;
      return;
    }
    /* Alt+Shift+F formata; Alt+Shift+Seta duplica; Alt+Seta troca a linha. */
    if (event.altKey && !event.ctrlKey && !event.metaKey && event.shiftKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      void formatCurrentDocument();
      return;
    }
    if (event.altKey && !event.ctrlKey && !event.metaKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      if (event.shiftKey) editor.duplicateLines(direction);
      else editor.moveLines(direction);
      afterHistory(event.currentTarget as HTMLTextAreaElement | null);
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    if (mod && !event.altKey && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) editor.redo();
      else editor.undo();
      afterHistory(event.target as HTMLTextAreaElement | null);
      return;
    }
    if (mod && !event.altKey && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      editor.redo();
      afterHistory(event.target as HTMLTextAreaElement | null);
      return;
    }
    if (mention && mentions.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      moveAutocompleteSelection('mention', event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (!mention && wordCandidates.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      moveAutocompleteSelection('word', event.key === 'ArrowDown' ? 1 : -1);
      return;
    }
    if (event.key === 'Tab' && wordCandidates.length && !mention) {
      event.preventDefault();
      acceptWord(wordCandidates[activeWordIndex]);
      return;
    }
    if (event.key === 'Tab' && suggestion) {
      event.preventDefault();
      acceptSuggestion();
      return;
    }
    if (event.key === 'Escape' && mention) {
      event.preventDefault();
      mention = null;
      return;
    }
    if (event.key === 'Escape' && wordCandidates.length) {
      event.preventDefault();
      wordHidden = true;
      return;
    }
    if (event.key === 'Escape' && suggestion) {
      event.preventDefault();
      suggestion = null;
      return;
    }
    if (mention && (event.key === 'Enter' || event.key === 'Tab') && mentions.length) {
      event.preventDefault();
      insertMention(mentions[activeMentionIndex].insert);
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === ' ') {
      event.preventDefault();
      void requestSuggestion();
    }
  }
</script>

<svelte:window onkeydown={onGlobalKeydown} />

<section class="pane">
  <header class="pane-head">
    <span class="pane-title">
      <FileText size={13} strokeWidth={1.7} />
      Editor
    </span>

    {#if prompt}
      <span class="pane-file" title={prompt.name}>
        <span class="pane-name">{stripFileExtension(prompt.name) || prompt.name}</span>
        <FileKindBadge kind={kind} />
      </span>

      {#if info.structured}
        <span class="syntax-state" data-ok={validation.ok}>
          {#if validation.ok}
            <CheckCircle2 size={12} strokeWidth={1.9} />
            <span>Sintaxe válida</span>
          {:else}
            <AlertTriangle size={12} strokeWidth={1.9} />
            <span>{issues.length} {issues.length === 1 ? 'erro' : 'erros'}</span>
          {/if}
        </span>
      {/if}
    {/if}
  </header>

  {#if prompt}
    {#if info.structured && !validation.ok}
      <div class="validation-bar" role="alert">
        <span class="validation-label">
          <AlertTriangle size={12} strokeWidth={1.9} />
          Corrija para validar
        </span>
        <div class="validation-jumps">
          {#each issues.slice(0, 2) as issue, index (index)}
            <button type="button" onclick={() => jumpToIssue(issue)} title={issue.message}>
              <span class="jump-place">linha {issue.line}{issue.column > 0 ? `:${issue.column}` : ''}</span>
              <span class="jump-message">{issue.message}</span>
            </button>
          {/each}
          {#if issues.length > 2}
            <button type="button" class="jump-more" onclick={() => jumpToIssue(issues[2])}>
              +{issues.length - 2} {issues.length - 2 === 1 ? 'erro' : 'erros'}
            </button>
          {/if}
        </div>
      </div>
    {/if}

    <div class="editor-wrap">
      {#if findOpen}
        <div class="find-panel" role="search" aria-label="Localizar e substituir">
          <div class="find-row">
            <Search size={13} strokeWidth={1.8} />
            <input
              bind:this={findInput}
              class="find-input"
              type="text"
              placeholder="Localizar"
              aria-label="Localizar"
              bind:value={findQuery}
              oninput={resetFind}
              onkeydown={onFindKey}
            />
            <span class="find-count" aria-live="polite">
              {matchCount ? `${currentMatch + 1}/${matchCount}` : '0/0'}
            </span>
            <button
              type="button"
              class="find-icon find-case"
              class:active={matchCase}
              aria-pressed={matchCase}
              title="Diferenciar maiúsculas e minúsculas"
              onclick={toggleCase}
            >
              Aa
            </button>
            <button
              type="button"
              class="find-icon"
              title="Ocorrência anterior"
              aria-label="Ocorrência anterior"
              disabled={!matchCount}
              onclick={prevMatch}
            >
              <ChevronUp size={13} strokeWidth={2} />
            </button>
            <button
              type="button"
              class="find-icon"
              title="Próxima ocorrência"
              aria-label="Próxima ocorrência"
              disabled={!matchCount}
              onclick={nextMatch}
            >
              <ChevronDown size={13} strokeWidth={2} />
            </button>
            <button
              type="button"
              class="find-icon"
              title="Fechar"
              aria-label="Fechar busca"
              onclick={closeFind}
            >
              <X size={13} strokeWidth={2} />
            </button>
          </div>

          {#if findReplace}
            <div class="find-row">
              <input
                bind:this={replaceInput}
                class="find-input"
                type="text"
                placeholder="Substituir por"
                aria-label="Substituir por"
                bind:value={replaceQuery}
                onkeydown={onReplaceKey}
              />
              <button
                type="button"
                class="find-action"
                disabled={!matchCount}
                onclick={replaceCurrent}
                title="Substituir esta ocorrência (Enter)"
              >
                Substituir
              </button>
              <button
                type="button"
                class="find-action"
                disabled={!matchCount}
                onclick={replaceAll}
                title="Substituir todas as ocorrências"
              >
                Tudo
              </button>
            </div>
          {/if}
        </div>
      {/if}

      {#if gotoOpen}
        <div class="goto-panel" role="dialog" aria-label="Ir para a linha">
          <span class="goto-label">Ir para linha</span>
          <input
            bind:this={gotoInput}
            class="find-input goto-input"
            type="text"
            inputmode="numeric"
            bind:value={gotoValue}
            onkeydown={onGotoKey}
          />
          <span class="goto-total">de {lineCount}</span>
          <button
            type="button"
            class="find-action"
            onclick={goToLine}
          >
            Ir
          </button>
        </div>
      {/if}

      <div class="gutter" style:width="{gutterWidth}px" aria-hidden="true">
        <div class="gutter-inner" style:transform="translateY(-{scrollTop}px)">
          {#each lineHeights as height, index (index)}
            <button
              type="button"
              class="gutter-line"
              tabindex="-1"
              data-active={index + 1 === activeLine}
              data-issue={issueByLine.has(index + 1)}
              style:height="{height}px"
              onclick={() => jumpToLine(index + 1)}
            >
              <span class="gutter-number" style:line-height="{lineHeightPx}px">{index + 1}</span>
            </button>
          {/each}
        </div>
      </div>

      {#if findSegments.length}
        <div class="highlight-layer" style:left="{gutterWidth}px" aria-hidden="true">
          <div
            class="highlight-inner"
            style="width: {editorWidth}px; transform: translate(-{scrollLeft}px, -{scrollTop}px);"
          >
            {#each findSegments as segment (segment.key)}
              {#if segment.match}
                <mark class:hl-current={segment.current}>{segment.text}</mark>
              {:else}<span>{segment.text}</span>{/if}
            {/each}
          </div>
        </div>
      {/if}

      <textarea
        bind:this={element}
        bind:value={text}
        bind:clientWidth={editorWidth}
        class="editor"
        spellcheck="false"
        autocapitalize="off"
        autocomplete="off"
        aria-label={`Conteúdo do arquivo ${prompt.name}`}
        placeholder={placeholder}
        oninput={(event) => {
          const el = event.currentTarget;
          caret = el.selectionStart;
          selection = {
            start: el.selectionStart,
            end: el.selectionEnd,
            text: el.value.slice(el.selectionStart, el.selectionEnd),
          };
          wordHidden = false;
          wordIndex = 0;
          mentionIndex = 0;
          scrollLeft = el.scrollLeft;
          editor.record(el.value, el.selectionStart, el.selectionEnd);
          store.setContent(el.value);
          updateMentions(el.value, el.selectionStart);
          editor.refresh();
          scheduleMeasure();
          scheduleSuggestion();
          scrollTop = el.scrollTop;
        }}
        onscroll={syncScroll}
        onkeydown={onKeydown}
        onkeyup={syncSelection}
        onmouseup={syncSelection}
        onclick={syncSelection}
        onselect={syncSelection}
        onblur={() =>
          setTimeout(() => {
            mention = null;
            wordHidden = true;
          }, 150)}
      ></textarea>

      {#if mention && mentions.length}
        <div
          bind:this={mentionListEl}
          class="mention"
          role="listbox"
          aria-label="Referências"
          data-above={mentionPos.above}
          style:left="{mentionPos.x}px"
          style:top="{mentionPos.y}px"
        >
          <p class="mention-label">Referenciar</p>
          {#each mentions as item, index (item.insert)}
            <button
              type="button"
              class="mention-row"
              class:selected={index === activeMentionIndex}
              role="option"
              aria-selected={index === activeMentionIndex}
              data-selected={index === activeMentionIndex}
              onmouseenter={() => (mentionIndex = index)}
              onclick={() => insertMention(item.insert)}
            >
              <span class="mention-kind">{item.kind === 'attachment' ? 'anexo' : 'arquivo'}</span>
              <span class="mention-name">{item.name}</span>
            </button>
          {/each}
          <p class="word-suggest-hint"><kbd>↑</kbd><kbd>↓</kbd> navegar · <kbd>Enter</kbd> inserir</p>
        </div>
      {/if}

      {#if wordCandidates.length}
        <div
          bind:this={wordListEl}
          class="mention word-suggest"
          role="listbox"
          aria-label="Palavras frequentes"
          data-above={wordPos.above}
          style:left="{wordPos.x}px"
          style:top="{wordPos.y}px"
        >
          <p class="mention-label">Palavras frequentes</p>
          {#each wordCandidates as entry, index (entry.word)}
            <button
              type="button"
              class="mention-row word-suggest-row"
              class:selected={index === activeWordIndex}
              role="option"
              aria-selected={index === activeWordIndex}
              data-selected={index === activeWordIndex}
              onmouseenter={() => (wordIndex = index)}
              onmousedown={(event) => event.preventDefault()}
              onclick={() => acceptWord(entry)}
            >
              <span class="mention-name">{entry.word}</span>
              <span class="word-count">{entry.count}×</span>
            </button>
          {/each}
          <p class="word-suggest-hint"><kbd>↑</kbd><kbd>↓</kbd> navegar · <kbd>Tab</kbd> completar · <kbd>Esc</kbd> fechar</p>
        </div>
      {/if}

      {#if suggestion}
        <div class="suggestion">
          <div class="suggestion-head">
            <Sparkles size={12} strokeWidth={1.8} />
            <span>Continuação sugerida</span>
            <span class="suggestion-hint"><kbd>Tab</kbd> aceitar · <kbd>Esc</kbd> ignorar</span>
          </div>
          <p class="suggestion-text">{suggestion.text}</p>
          <div class="suggestion-actions">
            <Button size="sm" variant="soft" onclick={acceptSuggestion}>Aceitar</Button>
            <Button size="sm" variant="ghost" onclick={() => (suggestion = null)}>Ignorar</Button>
            {#if suggesting}
              <Button size="sm" variant="ghost" onclick={cancelSuggestion}>Cancelar</Button>
            {/if}
          </div>
        </div>
      {:else if suggesting}
        <div class="suggestion suggestion--loading">
          <span class="spin"><Sparkles size={12} strokeWidth={1.8} /></span>
          <span>A IA local está lendo o contexto…</span>
        </div>
      {/if}

      {#if textTools && ai.available && selection.text.trim() && !suggestion && !resultOpen && !findOpen}
        <div
          bind:this={selectionToolsEl}
          class="selection-tools"
          role="toolbar"
          aria-label="Revisar seleção com a IA local"
          data-above={selectionAnchor?.above ?? false}
          style={selectionToolsStyle}
        >
          <button type="button" onclick={() => runSelectionAction('reduce')} disabled={selectionBusy}>Reduzir</button>
          <button type="button" onclick={() => runSelectionAction('expand')} disabled={selectionBusy}>Aumentar</button>
          <button type="button" onclick={() => runSelectionAction('grammar')} disabled={selectionBusy}>
            Gramática
          </button>
          {#if selectionBusy}<span class="selection-spinner">…</span>{/if}
        </div>
      {/if}
    </div>
  {:else}
    <div class="empty">
      <div class="empty-mark"><FileText size={22} strokeWidth={1.4} /></div>
      <h2>Nenhum arquivo aberto</h2>
      <p>Escolha um arquivo na lateral ou crie um novo para começar a escrever.</p>
      <Button variant="primary" onclick={() => (modals.createPrompt = true)}>Criar arquivo</Button>
    </div>
  {/if}
</section>

<Dialog bind:open={resultOpen} title={resultTitle} description="Revise o resultado antes de aplicar na seleção.">
  <textarea class="field field-area result" rows="9" bind:value={resultText}></textarea>
  <div class="dialog-actions">
    <Button variant="ghost" onclick={() => (resultOpen = false)}>Descartar</Button>
    <Button variant="primary" onclick={applyResult}>Substituir seleção</Button>
  </div>
</Dialog>

<style>
  .pane {
    display: flex;
    flex-direction: column;
    flex: 1;
    height: 100%;
    min-width: 0;
    min-height: 0;
    background: var(--surface);
  }

  .pane-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    height: 32px;
    padding: 0 12px;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
    flex: none;
  }

  .pane-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: none;
    font-size: 11.5px;
    font-weight: 500;
    color: var(--foreground);
  }

  .pane-file {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    color: var(--muted-foreground);
    font-size: 11px;
  }

  .pane-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 22ch;
  }

  .syntax-state {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-left: auto;
    flex: none;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--accent);
    white-space: nowrap;
  }

  .syntax-state[data-ok='false'] {
    color: var(--danger);
  }

  .validation-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: none;
    min-height: 27px;
    padding: 3px 10px;
    border-bottom: 1px solid color-mix(in srgb, var(--danger) 30%, var(--border));
    background: var(--danger-soft);
    color: var(--danger);
    font-size: 10.5px;
    overflow: hidden;
  }

  .validation-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex: none;
    font-weight: 500;
  }

  .validation-jumps {
    display: flex;
    align-items: center;
    gap: 3px;
    min-width: 0;
    overflow: hidden;
  }

  .validation-jumps button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    padding: 3px 6px;
    border-radius: 4px;
    color: inherit;
    font-size: 10.5px;
    text-align: left;
  }

  .validation-jumps button:hover {
    background: color-mix(in srgb, var(--danger) 12%, transparent);
  }

  .jump-place {
    flex: none;
    font-family: var(--font-mono);
    font-size: 9.5px;
    opacity: 0.85;
  }

  .jump-message {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 32ch;
  }

  .jump-more {
    flex: none;
    opacity: 0.9;
  }

  @media (max-width: 900px) {
    .jump-message {
      display: none;
    }
  }

  .editor-wrap {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
  }

  .gutter {
    flex: none;
    position: relative;
    overflow: hidden;
    background: var(--surface-2);
    border-right: 1px solid var(--border);
    user-select: none;
  }

  .gutter-inner {
    padding: 22px 0 40px;
    will-change: transform;
  }

  .gutter-line {
    display: flex;
    align-items: flex-start;
    justify-content: flex-end;
    width: 100%;
    padding: 0 10px 0 4px;
    overflow: hidden;
    color: var(--muted-foreground);
    font-family: var(--font-mono);
    font-size: 10.5px;
    text-align: right;
  }

  .gutter-line:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .gutter-line[data-active='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .gutter-line[data-issue='true'] {
    color: var(--danger);
  }

  .gutter-line[data-issue='true'][data-active='true'] {
    background: color-mix(in srgb, var(--danger) 11%, transparent);
  }

  .gutter-number {
    display: block;
  }

  .editor {
    position: relative;
    z-index: 1;
    flex: 1;
    width: 100%;
    height: 100%;
    min-width: 0;
    min-height: 0;
    box-sizing: border-box;
    resize: none;
    border: 0;
    outline: none;
    padding: 22px 26px 40px;
    /* Transparente: o fundo amarelo das ocorrências vem da camada atrás. */
    background: transparent;
    color: var(--foreground);
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 1.72;
    overflow-wrap: break-word;
    tab-size: 2;
    caret-color: var(--accent);
  }

  .editor::placeholder {
    color: color-mix(in srgb, var(--muted-foreground) 65%, transparent);
  }

  /*
   * Espelho do texto só para pintar as ocorrências da busca: mesma fonte,
   * mesmo padding e mesma largura útil (clientWidth) do textarea, rolando
   * junto. O texto dele é transparente; só o fundo dos marks aparece.
   */
  .highlight-layer {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 0;
    overflow: hidden;
    background: var(--surface);
    pointer-events: none;
    z-index: 0;
  }

  .highlight-inner {
    box-sizing: border-box;
    padding: 22px 26px 40px;
    font-family: var(--font-mono);
    font-size: 13px;
    line-height: 1.72;
    white-space: pre-wrap;
    overflow-wrap: break-word;
    tab-size: 2;
    color: transparent;
  }

  .highlight-inner mark {
    color: transparent;
    border-radius: 2px;
    background: color-mix(in srgb, var(--marker) 48%, transparent);
  }

  .highlight-inner mark.hl-current {
    background: color-mix(in srgb, var(--marker) 82%, #ffb400);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--marker) 55%, #7a5200);
  }

  .find-panel,
  .goto-panel {
    position: absolute;
    top: 10px;
    right: 14px;
    z-index: 6;
    padding: 6px;
    border: 1px solid var(--border-strong);
    border-radius: 8px;
    background: var(--surface);
    box-shadow: 0 14px 32px -20px rgb(20 24 20 / 0.6);
  }

  .find-panel {
    width: min(360px, calc(100% - 28px));
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .find-row {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    color: var(--muted-foreground);
  }

  .find-input {
    flex: 1;
    min-width: 0;
    padding: 5px 7px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--surface-2);
    color: var(--foreground);
    font-family: var(--font-mono);
    font-size: 11.5px;
  }

  .find-input:focus {
    outline: none;
    border-color: var(--accent);
    background: var(--surface);
  }

  .find-count {
    flex: none;
    min-width: 38px;
    text-align: right;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--muted-foreground);
  }

  .find-icon {
    flex: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 4px;
    color: var(--muted-foreground);
  }

  .find-icon:hover:not(:disabled) {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .find-icon:disabled {
    opacity: 0.35;
  }

  .find-case {
    width: auto;
    padding: 0 5px;
    font-family: var(--font-mono);
    font-size: 10px;
    letter-spacing: -0.02em;
  }

  .find-case.active {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .find-action {
    flex: none;
    padding: 5px 8px;
    border: 1px solid var(--border);
    border-radius: 5px;
    font-size: 10.5px;
    color: var(--foreground);
    white-space: nowrap;
  }

  .find-action:hover:not(:disabled) {
    border-color: var(--border-strong);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .find-action:disabled {
    opacity: 0.45;
  }

  .goto-panel {
    display: flex;
    align-items: center;
    gap: 7px;
  }

  .goto-label,
  .goto-total {
    font-size: 10.5px;
    color: var(--muted-foreground);
    white-space: nowrap;
  }

  .goto-input {
    width: 72px;
    flex: none;
  }

  @media (max-width: 640px) {
    .find-panel {
      left: 8px;
      right: 8px;
      width: auto;
    }
  }

  /* A lista abre acima do cursor, ancorada na posição medida do caret. */
  .mention {
    position: absolute;
    width: min(300px, calc(100% - 16px));
    max-height: 240px;
    overflow-y: auto;
    padding: 5px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 8px;
    box-shadow: var(--shadow-panel);
    z-index: 5;
  }

  .mention[data-above='true'] {
    transform: translateY(calc(-100% - 10px));
  }

  .mention[data-above='false'] {
    transform: translateY(10px);
  }

  .mention-label {
    margin: 3px 7px 5px;
    font-family: var(--font-mono);
    font-size: 9.5px;
    letter-spacing: 0.07em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }

  .mention-row {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 5px 7px;
    border-radius: 5px;
    text-align: left;
  }

  .mention-row:hover,
  .mention-row.selected {
    background: var(--accent-soft);
  }

  .mention-row.selected {
    box-shadow: inset 2px 0 0 var(--accent);
  }

  .mention-kind {
    font-family: var(--font-mono);
    font-size: 9px;
    color: var(--muted-foreground);
    border: 1px solid var(--border);
    border-radius: 3px;
    padding: 1px 4px;
    flex: none;
  }

  .mention-name {
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .word-suggest {
    width: min(260px, calc(100% - 16px));
  }

  .word-suggest-row {
    justify-content: space-between;
  }

  .word-count {
    flex: none;
    font-family: var(--font-mono);
    font-size: 9.5px;
    color: var(--muted-foreground);
  }

  .word-suggest-hint {
    margin: 5px 7px 2px;
    font-size: 9.5px;
    color: var(--muted-foreground);
  }

  .suggestion {
    position: absolute;
    left: 20px;
    right: 20px;
    bottom: 56px;
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-left: 3px solid var(--marker);
    border-radius: 8px;
    background: var(--surface-2);
    box-shadow: 0 10px 24px -16px rgb(20 24 20 / 0.5);
    z-index: 4;
  }

  .suggestion--loading {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .suggestion-head {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 10.5px;
    color: var(--muted-foreground);
  }

  .suggestion-hint {
    margin-left: auto;
    font-size: 10px;
  }

  .suggestion-text {
    margin: 7px 0 9px;
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.6;
    color: var(--foreground);
    max-height: 120px;
    overflow-y: auto;
    white-space: pre-wrap;
  }

  .suggestion-actions {
    display: flex;
    gap: 6px;
  }

  /*
   * A barra flutua ancorada no fim da seleção (posição medida em
   * `measureSelectionAnchor`), não mais centralizada no rodapé do editor.
   */
  .selection-tools {
    position: absolute;
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px 4px;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: 8px;
    box-shadow: 0 12px 30px -18px rgb(20 24 20 / 0.55);
    white-space: nowrap;
    z-index: 6;
    animation: selection-tools-in 110ms ease-out;
  }

  .selection-tools[data-above='true'] {
    transform: translateY(-100%);
  }

  .selection-tools button {
    padding: 4px 8px;
    border-radius: 4px;
    font-size: 11.5px;
    color: var(--foreground);
  }

  .selection-tools button:hover {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .selection-tools button:disabled {
    opacity: 0.45;
  }

  .selection-spinner {
    font-size: 11px;
    color: var(--muted-foreground);
    padding-left: 4px;
  }

  .empty {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    padding: 40px;
    text-align: center;
  }

  .empty-mark {
    display: grid;
    place-items: center;
    width: 46px;
    height: 46px;
    border-radius: 12px;
    background: var(--accent-soft);
    color: var(--accent);
    margin-bottom: 4px;
  }

  .empty h2 {
    margin: 0;
    font-family: var(--font-serif);
    font-size: 20px;
    font-weight: 500;
  }

  .empty p {
    margin: 0 0 6px;
    color: var(--muted-foreground);
    font-size: 12.5px;
    max-width: 34ch;
  }

  .result {
    font-family: var(--font-mono);
    font-size: 12.5px;
    line-height: 1.6;
  }

  .dialog-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 14px;
  }

  .spin {
    display: grid;
    place-items: center;
    animation: pulse 1s ease-in-out infinite;
  }

  @keyframes pulse {
    50% {
      opacity: 0.35;
    }
  }

  @keyframes selection-tools-in {
    from {
      opacity: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .selection-tools,
    .spin {
      animation: none;
    }
  }
</style>
