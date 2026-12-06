<script lang="ts">
  import { ChevronRight, ChevronsDownUp, ChevronsUpDown } from '@lucide/svelte';

  type XmlNodeKind = 'element' | 'text' | 'comment' | 'cdata';

  interface XmlAttribute {
    name: string;
    value: string;
  }

  interface XmlNode {
    path: string;
    kind: XmlNodeKind;
    depth: number;
    tag: string;
    attributes: XmlAttribute[];
    text: string;
    children: XmlNode[];
  }

  type XmlRow =
    | {
        key: string;
        kind: 'leaf';
        depth: number;
        tag: string;
        attributes: XmlAttribute[];
        text: string;
        path: string;
      }
    | {
        key: string;
        kind: 'open' | 'close';
        depth: number;
        tag: string;
        attributes: XmlAttribute[];
        path: string;
        childCount: number;
        collapsed: boolean;
      }
    | {
        key: string;
        kind: 'text' | 'comment' | 'cdata';
        depth: number;
        text: string;
        path: string;
        tag: string;
        attributes: XmlAttribute[];
      };

  let { document }: { document: Document } = $props();

  function attributesOf(element: Element): XmlAttribute[] {
    return Array.from(element.attributes).map((attribute) => ({
      name: attribute.name,
      value: attribute.value,
    }));
  }

  function buildNode(node: Node, path: string, depth: number): XmlNode | null {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const element = node as Element;
      const childNodes = Array.from(element.childNodes);
      const children = childNodes
        .map((child, index) => buildNode(child, `${path}/${index}`, depth + 1))
        .filter((child): child is XmlNode => Boolean(child));
      return {
        path,
        kind: 'element',
        depth,
        tag: element.nodeName,
        attributes: attributesOf(element),
        text: '',
        children,
      };
    }

    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.nodeValue?.trim() ?? '';
      if (!text) return null;
      return { path, kind: 'text', depth, tag: '#texto', attributes: [], text, children: [] };
    }

    if (node.nodeType === Node.COMMENT_NODE) {
      const text = node.nodeValue?.trim() ?? '';
      if (!text) return null;
      return { path, kind: 'comment', depth, tag: '#comentário', attributes: [], text, children: [] };
    }

    if (node.nodeType === Node.CDATA_SECTION_NODE) {
      const text = node.nodeValue?.trim() ?? '';
      if (!text) return null;
      return { path, kind: 'cdata', depth, tag: '#cdata', attributes: [], text, children: [] };
    }

    return null;
  }

  function visibleChildren(node: XmlNode): XmlNode[] {
    return node.children;
  }

  function isLeaf(node: XmlNode): boolean {
    if (node.children.length === 0) return true;
    return node.children.length === 1 && node.children[0].kind === 'text';
  }

  function collectContainers(node: XmlNode, out: string[] = []): string[] {
    if (node.kind === 'element' && !isLeaf(node)) {
      out.push(node.path);
      for (const child of node.children) {
        if (child.kind === 'element') collectContainers(child, out);
      }
    }
    return out;
  }

  function flatten(node: XmlNode, open: Set<string>, out: XmlRow[] = []): XmlRow[] {
    if (node.kind !== 'element') {
      out.push({
        key: node.path,
        kind: node.kind,
        depth: node.depth,
        text: node.text,
        path: node.path,
        tag: node.tag,
        attributes: [],
      });
      return out;
    }

    if (isLeaf(node)) {
      out.push({
        key: node.path,
        kind: 'leaf',
        depth: node.depth,
        tag: node.tag,
        attributes: node.attributes,
        text: node.children[0]?.text ?? '',
        path: node.path,
      });
      return out;
    }

    const isOpen = open.has(node.path);
    out.push({
      key: node.path,
      kind: 'open',
      depth: node.depth,
      tag: node.tag,
      attributes: node.attributes,
      path: node.path,
      childCount: node.children.length,
      collapsed: !isOpen,
    });

    if (isOpen) {
      for (const child of visibleChildren(node)) flatten(child, open, out);
      out.push({
        key: `${node.path}/fim`,
        kind: 'close',
        depth: node.depth,
        tag: node.tag,
        attributes: [],
        path: `${node.path}/fim`,
        childCount: 0,
        collapsed: false,
      });
    }

    return out;
  }

  const root = $derived(document.documentElement ? buildNode(document.documentElement, '$', 0) : null);
  const containerPaths = $derived(root ? collectContainers(root) : []);
  let expanded = $state<Set<string>>(new Set(['$']));

  const rows = $derived(root ? flatten(root, expanded) : []);
  const elementCount = $derived(root ? collectContainers(root).length : 0);

  function toggle(path: string): void {
    const next = new Set(expanded);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    expanded = next;
  }

  function expandAll(): void {
    expanded = new Set(containerPaths);
  }

  function collapseAll(): void {
    expanded = new Set();
  }
</script>

<div class="tree">
  <div class="tree-tools">
    <span class="tree-count">{elementCount} {elementCount === 1 ? 'nó' : 'nós'} · {rows.length} linhas</span>
    <div class="tree-actions">
      <button type="button" title="Expandir tudo" aria-label="Expandir tudo" onclick={expandAll}>
        <ChevronsUpDown size={13} strokeWidth={1.8} />
      </button>
      <button type="button" title="Recolher tudo" aria-label="Recolher tudo" onclick={collapseAll}>
        <ChevronsDownUp size={13} strokeWidth={1.8} />
      </button>
    </div>
  </div>

  <div class="tree-body">
    {#each rows as row (row.key)}
      <div
        class="tree-row"
        data-kind={row.kind}
        style:padding-left={`${8 + row.depth * 16}px`}
      >
        {#if row.kind === 'open'}
          <button
            type="button"
            class="toggle"
            aria-expanded={!row.collapsed}
            aria-label={`${row.collapsed ? 'Expandir' : 'Recolher'} <${row.tag}>`}
            onclick={() => toggle(row.path)}
          >
            <span class="toggle-icon" class:open={!row.collapsed}>
              <ChevronRight size={12} strokeWidth={2} />
            </span>
          </button>
        {:else}
          <span class="toggle-space"></span>
        {/if}

        {#if row.kind === 'leaf' || row.kind === 'open' || row.kind === 'close'}
          {#if row.kind === 'close'}
            <span class="bracket">&lt;/</span><span class="tag">{row.tag}</span><span class="bracket">&gt;</span>
          {:else}
            <span class="bracket">&lt;</span><span class="tag">{row.tag}</span>
            {#each row.attributes as attribute, attributeIndex (attributeIndex)}
              <span class="attr">{attribute.name}</span>
              <span class="equals">=</span>
              <span class="attr-value">"{attribute.value}"</span>
            {/each}

            {#if row.kind === 'leaf'}
              {#if row.text}
                <span class="bracket">&gt;</span>
                <span class="text">{row.text}</span>
                <span class="bracket">&lt;/</span><span class="tag">{row.tag}</span><span class="bracket">&gt;</span>
              {:else}
                <span class="bracket">&nbsp;/&gt;</span>
              {/if}
            {:else}
              <span class="bracket">&gt;</span>
              {#if row.collapsed}
                <span class="ellipsis">…</span>
                <span class="bracket">&lt;/</span><span class="tag">{row.tag}</span><span class="bracket">&gt;</span>
                <span class="node-count">{row.childCount} {row.childCount === 1 ? 'nó' : 'nós'}</span>
              {:else}
                <span class="node-count">{row.childCount} {row.childCount === 1 ? 'nó' : 'nós'}</span>
              {/if}
            {/if}
          {/if}
        {:else if row.kind === 'comment'}
          <span class="comment">&lt;!-- {row.text} --&gt;</span>
        {:else if row.kind === 'cdata'}
          <span class="comment">&lt;![CDATA[ {row.text} ]]&gt;</span>
        {:else}
          <span class="text">{'text' in row ? row.text : ''}</span>
        {/if}
      </div>
    {/each}
  </div>
</div>

<style>
  .tree {
    display: flex;
    flex-direction: column;
    min-height: 100%;
    font-family: var(--font-mono);
    font-size: 12px;
    line-height: 1.7;
  }

  .tree-tools {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 30px;
    padding: 0 10px 0 14px;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }

  .tree-count {
    flex: 1;
    font-size: 9.5px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--muted-foreground);
  }

  .tree-actions {
    display: flex;
    gap: 1px;
  }

  .tree-actions button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 22px;
    border-radius: 4px;
    color: var(--muted-foreground);
  }

  .tree-actions button:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .tree-body {
    padding: 8px 12px 28px 4px;
  }

  .tree-row {
    display: flex;
    align-items: flex-start;
    flex-wrap: wrap;
    gap: 0 3px;
    min-width: 0;
    padding-top: 1px;
    padding-bottom: 1px;
    border-radius: 4px;
  }

  .tree-row:hover {
    background: color-mix(in srgb, var(--muted) 55%, transparent);
  }

  .toggle,
  .toggle-space {
    display: grid;
    place-items: center;
    width: 15px;
    height: 18px;
    flex: none;
    color: var(--muted-foreground);
    border-radius: 3px;
  }

  .toggle:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .toggle-icon {
    display: grid;
    place-items: center;
    transition: transform 120ms ease;
  }

  .toggle-icon.open {
    transform: rotate(90deg);
  }

  .bracket {
    flex: none;
    color: var(--muted-foreground);
  }

  .tag {
    flex: none;
    color: #2a5a8f;
  }

  .attr {
    flex: none;
    margin-left: 3px;
    color: #5b4b8a;
  }

  .equals {
    color: var(--muted-foreground);
  }

  .attr-value {
    flex: none;
    color: #8a5a12;
  }

  .text {
    min-width: 0;
    max-width: 64ch;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--foreground);
  }

  .comment {
    color: var(--muted-foreground);
    font-style: italic;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .ellipsis {
    color: var(--muted-foreground);
    padding: 0 2px;
  }

  .node-count {
    flex: none;
    margin-left: 5px;
    color: var(--muted-foreground);
    font-size: 10px;
  }

  :global([data-theme='dark']) .tag {
    color: #8fb9d8;
  }

  :global([data-theme='dark']) .attr {
    color: #bfaae8;
  }

  :global([data-theme='dark']) .attr-value {
    color: #e0b271;
  }

  @media (prefers-reduced-motion: reduce) {
    .toggle-icon {
      transition: none;
    }
  }
</style>
