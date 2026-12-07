<script lang="ts">
  import { base64ToArrayBuffer } from '$lib/utils';

  let { data, name }: { data: string; name: string } = $props();

  interface SheetView {
    name: string;
    rows: string[][];
    columns: number;
    truncated: boolean;
  }

  const MAX_ROWS = 300;
  const MAX_COLS = 40;

  let sheets = $state<SheetView[]>([]);
  let active = $state(0);
  let loading = $state(true);
  let error = $state('');
  let generation = 0;

  const current = $derived(sheets[active] ?? null);

  function tidy(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return value.toLocaleString();
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
  }

  async function readWorkbook(token: number) {
    loading = true;
    error = '';
    sheets = [];
    try {
      const XLSX = await import('@e965/xlsx');
      const book = XLSX.read(base64ToArrayBuffer(data), { type: 'array', cellDates: true });
      if (token !== generation) return;

      sheets = book.SheetNames.map((sheetName) => {
        const sheet = book.Sheets[sheetName];
        const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
          header: 1,
          raw: false,
          defval: '',
          blankrows: false,
        });
        const width = Math.min(
          MAX_COLS,
          grid.reduce((max, row) => Math.max(max, Array.isArray(row) ? row.length : 0), 0),
        );
        const rows = grid.slice(0, MAX_ROWS).map((row) =>
          Array.from({ length: width }, (_, index) => tidy((row as unknown[])[index])),
        );
        return {
          name: sheetName,
          rows,
          columns: width,
          truncated: grid.length > MAX_ROWS || rows.some((row) => row.length > width),
        };
      });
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
    active = 0;
    void readWorkbook(token);
  });

  function columnLabel(index: number): string {
    let label = '';
    let value = index + 1;
    while (value > 0) {
      const rest = (value - 1) % 26;
      label = String.fromCharCode(65 + rest) + label;
      value = Math.floor((value - 1) / 26);
    }
    return label;
  }
</script>

<div class="xlsx-view">
  {#if loading}
    <p class="status">Lendo a planilha…</p>
  {/if}

  {#if error}
    <div class="error">
      <p>Não foi possível ler esta planilha: {error}</p>
      <p>Baixe o arquivo e abra no Excel ou LibreOffice se o problema continuar.</p>
    </div>
  {:else if sheets.length}
    {#if sheets.length > 1}
      <div class="sheet-tabs" role="tablist" aria-label="Abas da planilha">
        {#each sheets as sheet, index (sheet.name)}
          <button
            type="button"
            role="tab"
            aria-selected={index === active}
            data-active={index === active}
            onclick={() => (active = index)}
          >
            {sheet.name}
          </button>
        {/each}
      </div>
    {/if}

    {#if current}
      <div class="sheet-scroll">
        <table aria-label={`Planilha ${current.name} de ${name}`}>
          <thead>
            <tr>
              <th class="corner" scope="col"></th>
              {#each { length: current.columns } as _, column (column)}
                <th scope="col">{columnLabel(column)}</th>
              {/each}
            </tr>
          </thead>
          <tbody>
            {#each current.rows as row, rowIndex (rowIndex)}
              <tr>
                <th class="corner" scope="row">{rowIndex + 1}</th>
                {#each { length: current.columns } as _, column (column)}
                  <td>{row[column] ?? ''}</td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      {#if current.truncated}
        <p class="status">
          Mostrando as primeiras {MAX_ROWS} linhas e {MAX_COLS} colunas. Baixe para ver a planilha inteira.
        </p>
      {:else}
        <p class="status">{current.rows.length} {current.rows.length === 1 ? 'linha' : 'linhas'}</p>
      {/if}
    {/if}
  {:else if !loading}
    <p class="status">A planilha não tem abas legíveis.</p>
  {/if}
</div>

<style>
  .xlsx-view {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    width: 100%;
  }

  .sheet-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 3px;
    padding: 3px;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--surface);
  }

  .sheet-tabs button {
    padding: 4px 10px;
    border-radius: 5px;
    font-size: 11px;
    color: var(--muted-foreground);
    max-width: 180px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sheet-tabs button:hover {
    background: var(--surface-2);
    color: var(--foreground);
  }

  .sheet-tabs button[data-active='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .sheet-scroll {
    width: 100%;
    max-height: min(70vh, 720px);
    overflow: auto;
    border: 1px solid var(--border);
    border-radius: 7px;
    background: var(--surface);
  }

  table {
    border-collapse: collapse;
    font-family: var(--font-mono);
    font-size: 11.5px;
    min-width: 100%;
    width: max-content;
  }

  th,
  td {
    padding: 4px 9px;
    border-right: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    text-align: left;
    vertical-align: top;
    max-width: 320px;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--surface-2);
    color: var(--muted-foreground);
    font-weight: 500;
    text-align: center;
  }

  tbody tr:nth-child(even) td {
    background: color-mix(in srgb, var(--surface-2) 45%, transparent);
  }

  .corner {
    position: sticky;
    left: 0;
    z-index: 2;
    background: var(--surface-2);
    color: var(--muted-foreground);
    font-weight: 400;
    text-align: right;
    min-width: 34px;
  }

  thead .corner {
    z-index: 3;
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
