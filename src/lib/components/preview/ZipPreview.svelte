<script lang="ts">
  import { Folder, FileArchive } from '@lucide/svelte';
  import { base64ToArrayBuffer, formatBytes } from '$lib/utils';

  let { data, name }: { data: string; name: string } = $props();

  interface Entry {
    path: string;
    size: number;
    directory: boolean;
  }

  const MAX_ENTRIES = 2000;

  let entries = $state<Entry[]>([]);
  let loading = $state(true);
  let error = $state('');
  let truncated = $state(false);
  let totalSize = $state(0);
  let generation = 0;

  const fileCount = $derived(entries.filter((entry) => !entry.directory).length);

  const grouped = $derived.by(() => {
    // Pastas com arquivos aparecem como cabeçalho do grupo; só as vazias precisam de linha própria.
    const foldersWithFiles = new Set<string>();
    for (const entry of entries) {
      if (entry.directory) continue;
      const cut = entry.path.lastIndexOf('/');
      if (cut !== -1) foldersWithFiles.add(entry.path.slice(0, cut + 1));
    }

    const map = new Map<string, Entry[]>();
    for (const entry of entries) {
      if (entry.directory && foldersWithFiles.has(entry.path)) continue;
      if (entry.directory) {
        const parent = entry.path.slice(0, -1);
        const cut = parent.lastIndexOf('/');
        const folder = cut === -1 ? '' : parent.slice(0, cut + 1);
        const list = map.get(folder);
        const row = { ...entry, path: parent };
        if (list) list.push(row);
        else map.set(folder, [row]);
        continue;
      }
      const cut = entry.path.lastIndexOf('/');
      const folder = cut === -1 ? '' : entry.path.slice(0, cut + 1);
      const list = map.get(folder);
      if (list) list.push(entry);
      else map.set(folder, [entry]);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  });

  async function readZip(token: number) {
    loading = true;
    error = '';
    entries = [];
    totalSize = 0;
    truncated = false;
    try {
      const { default: JSZip } = await import('jszip');
      const zip = await JSZip.loadAsync(base64ToArrayBuffer(data));
      if (token !== generation) return;

      const files = Object.values(zip.files);
      totalSize = files.reduce(
        (sum, file) => sum + ((file as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0),
        0,
      );
      truncated = files.length > MAX_ENTRIES;
      entries = files.slice(0, MAX_ENTRIES).map((file) => ({
        path: file.name,
        size: (file as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0,
        directory: file.dir,
      }));
    } catch (cause) {
      if (token === generation) {
        error = cause instanceof Error ? cause.message : String(cause);
      }
    } finally {
      if (token === generation) loading = false;
    }
  }

  $effect(() => {
    void data;
    const token = ++generation;
    void readZip(token);
  });
</script>

<div class="zip-view">
  <div class="zip-head">
    <FileArchive size={14} strokeWidth={1.7} />
    <span class="zip-name">{name}</span>
    <span class="zip-sum">
      {fileCount} {fileCount === 1 ? 'arquivo' : 'arquivos'}
      {#if totalSize}<span class="zip-sep">·</span>{formatBytes(totalSize)} descompactados{/if}
    </span>
  </div>

  {#if loading}
    <p class="status">Lendo o conteúdo do ZIP…</p>
  {/if}

  {#if error}
    <div class="error">
      <p>Não foi possível ler este ZIP: {error}</p>
      <p>Baixe o arquivo e abra num compactador se o problema continuar.</p>
    </div>
  {:else if entries.length}
    <div class="zip-list">
      {#each grouped as [folder, files] (folder)}
        {#if folder}
          <p class="zip-folder"><Folder size={12} strokeWidth={1.7} /> {folder}</p>
        {/if}
        {#each files as file, index (`row:${index}`)}
          <div class="zip-row" data-dir={file.directory}>
            <span class="zip-entry">{file.path.slice(folder.length)}</span>
            <span class="zip-size">{file.directory ? 'pasta vazia' : formatBytes(file.size)}</span>
          </div>
        {/each}
      {/each}
    </div>
    {#if truncated}
      <p class="status">Mostrando os primeiros {MAX_ENTRIES} itens. Baixe para ver o arquivo inteiro.</p>
    {/if}
  {:else if !loading}
    <p class="status">O ZIP está vazio.</p>
  {/if}
</div>

<style>
  .zip-view {
    display: flex;
    flex-direction: column;
    gap: 10px;
    max-width: 820px;
  }

  .zip-head {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--muted-foreground);
    font-size: 11.5px;
  }

  .zip-name {
    font-family: var(--font-mono);
    color: var(--foreground);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .zip-sum {
    margin-left: auto;
    flex: none;
    font-family: var(--font-mono);
    font-size: 10px;
  }

  .zip-sep {
    margin: 0 2px;
  }

  .zip-list {
    border: 1px solid var(--border);
    border-radius: 8px;
    background: var(--surface);
    overflow: hidden;
    max-height: min(66vh, 680px);
    overflow-y: auto;
  }

  .zip-folder {
    display: flex;
    align-items: center;
    gap: 5px;
    margin: 0;
    padding: 5px 12px;
    background: var(--surface-2);
    border-bottom: 1px solid var(--border);
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
    position: sticky;
    top: 0;
  }

  .zip-row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 4px 12px 4px 26px;
    border-bottom: 1px solid color-mix(in srgb, var(--border) 55%, transparent);
    font-size: 12px;
  }

  .zip-row:last-child {
    border-bottom: 0;
  }

  .zip-row:hover {
    background: color-mix(in srgb, var(--surface-2) 60%, transparent);
  }

  .zip-row[data-dir='true'] {
    color: var(--muted-foreground);
  }

  .zip-entry {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-family: var(--font-mono);
    font-size: 11.5px;
  }

  .zip-size {
    flex: none;
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
  }

  .status {
    margin: 0;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .error {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: 620px;
    padding: 18px 20px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--surface);
  }

  .error p {
    margin: 0;
    font-size: 12.5px;
    color: var(--muted-foreground);
  }
</style>
