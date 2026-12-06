<script lang="ts">
  import { ChevronRight, ChevronsDownUp, ChevronsUpDown } from '@lucide/svelte';

  type JsonValueType =
    | 'object'
    | 'array'
    | 'string'
    | 'number'
    | 'boolean'
    | 'null'
    | 'undefined'
    | 'circular';

  interface TreeNode {
    path: string;
    label: string;
    depth: number;
    type: JsonValueType;
    value: unknown;
    children: TreeNode[];
  }

  let { value }: { value: unknown } = $props();

  function typeOf(input: unknown): JsonValueType {
    if (input === null) return 'null';
    if (Array.isArray(input)) return 'array';
    if (input instanceof Date) return 'string';
    return typeof input === 'object' ? 'object' : (typeof input as JsonValueType);
  }

  function pathKey(path: string, key: string): string {
    return `${path}/${key.replace(/~/g, '~0').replace(/\//g, '~1')}`;
  }

  function buildTree(root: unknown): TreeNode {
    const build = (input: unknown, path: string, label: string, depth: number, ancestors: object[]): TreeNode => {
      const type = typeOf(input);

      if (type === 'object' || type === 'array') {
        if (ancestors.includes(input as object)) {
          return { path, label, depth, type: 'circular', value: null, children: [] };
        }
        const nextAncestors = [...ancestors, input as object];
        const entries =
          type === 'array'
            ? (input as unknown[]).map((child, index) => ({ key: String(index), label: `[${index}]`, child }))
            : Object.entries(input as Record<string, unknown>).map(([key, child]) => ({
                key,
                label: key,
                child,
              }));
        return {
          path,
          label,
          depth,
          type,
          value: input,
          children: entries.map((entry) =>
            build(entry.child, pathKey(path, entry.key), entry.label, depth + 1, nextAncestors),
          ),
        };
      }

      return { path, label, depth, type, value: input, children: [] };
    };

    return build(root, '$', 'raiz', 0, []);
  }

  function flatten(node: TreeNode, open: Set<string>, out: TreeNode[] = []): TreeNode[] {
    out.push(node);
    if (node.children.length && open.has(node.path)) {
      for (const child of node.children) flatten(child, open, out);
    }
    return out;
  }

  function collectContainers(node: TreeNode, out: string[] = []): string[] {
    if (node.children.length) out.push(node.path);
    for (const child of node.children) collectContainers(child, out);
    return out;
  }

  const tree = $derived(buildTree(value));
  const containerPaths = $derived(collectContainers(tree));
  let expanded = $state<Set<string>>(new Set(['$']));

  const rows = $derived(flatten(tree, expanded));
  const hasContainers = $derived(containerPaths.length > 0);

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

  function formatValue(node: TreeNode): string {
    if (node.type === 'null') return 'null';
    if (node.type === 'circular') return '[referência circular]';
    if (node.type === 'string') {
      const text = node.value instanceof Date ? node.value.toISOString() : String(node.value ?? '');
      return JSON.stringify(text);
    }
    if (node.type === 'number') {
      const number = Number(node.value);
      return Number.isFinite(number) ? String(number) : String(node.value);
    }
    return String(node.value);
  }

  function countLabel(node: TreeNode): string {
    const total = node.children.length;
    if (node.type === 'array') return `${total} ${total === 1 ? 'item' : 'itens'}`;
    return `${total} ${total === 1 ? 'chave' : 'chaves'}`;
  }
</script>

<div class="tree">
  {#if hasContainers}
    <div class="tree-tools">
      <span class="tree-count">{rows.length} linhas visíveis</span>
      <div class="tree-actions">
        <button type="button" title="Expandir tudo" aria-label="Expandir tudo" onclick={expandAll}>
          <ChevronsUpDown size={13} strokeWidth={1.8} />
        </button>
        <button type="button" title="Recolher tudo" aria-label="Recolher tudo" onclick={collapseAll}>
          <ChevronsDownUp size={13} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  {/if}

  <div class="tree-body">
    {#each rows as node (node.path)}
      <div class="tree-row" data-type={node.type} style:padding-left={`${8 + node.depth * 16}px`}>
        {#if node.children.length}
          <button
            type="button"
            class="toggle"
            aria-expanded={expanded.has(node.path)}
            aria-label={`${expanded.has(node.path) ? 'Recolher' : 'Expandir'} ${node.label}`}
            onclick={() => toggle(node.path)}
          >
            <span class="toggle-icon" class:open={expanded.has(node.path)}>
              <ChevronRight size={12} strokeWidth={2} />
            </span>
          </button>
        {:else}
          <span class="toggle-space"></span>
        {/if}

        <span class="key" data-root={node.depth === 0}>{node.label}</span>
        <span class="colon">:</span>

        {#if node.children.length}
          <span class="bracket">{node.type === 'array' ? '[' : '{'}</span>
          <span class="container-meta">{countLabel(node)}</span>
          {#if !expanded.has(node.path)}
            <span class="ellipsis">…</span>
            <span class="bracket">{node.type === 'array' ? ']' : '}'}</span>
          {/if}
        {:else}
          <span class="value" title={formatValue(node)}>{formatValue(node)}</span>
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
    line-height: 1.65;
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
    gap: 3px;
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

  .key {
    flex: none;
    max-width: 34ch;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--accent);
  }

  .key[data-root='true'] {
    color: var(--foreground);
    font-weight: 500;
  }

  .colon {
    flex: none;
    color: var(--muted-foreground);
    padding-right: 2px;
  }

  .bracket {
    flex: none;
    color: var(--muted-foreground);
    font-weight: 500;
  }

  .container-meta {
    flex: none;
    padding: 0 4px;
    color: var(--muted-foreground);
    font-size: 10.5px;
  }

  .ellipsis {
    color: var(--muted-foreground);
    padding: 0 3px;
  }

  .value {
    min-width: 0;
    max-width: 72ch;
    color: var(--foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tree-row[data-type='string'] .value {
    color: #327052;
  }

  .tree-row[data-type='number'] .value {
    color: #8a5a12;
  }

  .tree-row[data-type='boolean'] .value {
    color: #5b4b8a;
  }

  .tree-row[data-type='null'] .value,
  .tree-row[data-type='circular'] .value {
    color: var(--muted-foreground);
    font-style: italic;
  }

  :global([data-theme='dark']) .tree-row[data-type='string'] .value {
    color: #9bd2b2;
  }

  :global([data-theme='dark']) .tree-row[data-type='number'] .value {
    color: #e0b271;
  }

  :global([data-theme='dark']) .tree-row[data-type='boolean'] .value {
    color: #bfaae8;
  }

  @media (prefers-reduced-motion: reduce) {
    .toggle-icon {
      transition: none;
    }
  }
</style>
