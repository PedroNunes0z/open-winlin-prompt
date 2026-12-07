<script lang="ts">
  import { ArrowDown, ArrowUp, Download, FilterX, Pencil } from '@lucide/svelte';
  import { parseCsv, unparseCsv } from '$lib/formats';
  import { saveTextAs } from '$lib/native';

  const MAX_ROWS = 500;

  let {
    text,
    name = 'tabela.csv',
    onchange,
  }: {
    text: string;
    name?: string;
    onchange?: (next: string) => void;
  } = $props();

  let activeColumn = $state<number | null>(null);
  let headers = $state<string[]>([]);
  let rows = $state<string[][]>([]);
  let delimiter = $state(',');
  let lastSynced = $state('');
  let sort = $state<{ column: number; dir: 'asc' | 'desc' } | null>(null);
  let filters = $state<Record<number, string>>({});
  let editing = $state<{ row: number; column: number } | null>(null);
  let draft = $state('');
  let editInput = $state<HTMLInputElement | null>(null);

  const width = $derived(headers.length);

  $effect(() => {
    const source = text;
    if (source === lastSynced) return;
    lastSynced = source;
    const parsed = parseCsv(source);
    const grid = parsed.rows;
    delimiter = parsed.delimiter || ',';
    if (grid.length === 0) {
      headers = [];
      rows = [];
      sort = null;
      filters = {};
      return;
    }
    const columns = grid.reduce((max, row) => Math.max(max, row.length), 1);
    headers = Array.from(
      { length: columns },
      (_, index) => grid[0]?.[index]?.trim() || `Coluna ${index + 1}`,
    );
    rows = grid.slice(1).map((row) => Array.from({ length: columns }, (_, index) => row[index] ?? ''));
    if (sort && sort.column >= columns) sort = null;
  });

  const trimmedFilters = $derived(
    Object.entries(filters)
      .map(([column, value]) => [Number(column), value.trim().toLowerCase()] as const)
      .filter(([, value]) => value.length > 0),
  );

  /** Índices originais na ordem de exibição (filtro + ordenação). */
  const visible = $derived.by(() => {
    let indexes = rows.map((_, index) => index);

    if (trimmedFilters.length) {
      indexes = indexes.filter((index) =>
        trimmedFilters.every(([column, needle]) =>
          (rows[index]?.[column] ?? '').toLowerCase().includes(needle),
        ),
      );
    }

    const order = sort;
    if (order) {
      const factor = order.dir === 'asc' ? 1 : -1;
      indexes = [...indexes].sort((left, right) => {
        const a = rows[left]?.[order.column] ?? '';
        const b = rows[right]?.[order.column] ?? '';
        const na = Number(a.replace(/\s/g, '').replace(',', '.'));
        const nb = Number(b.replace(/\s/g, '').replace(',', '.'));
        const numeric =
          a.trim() !== '' && b.trim() !== '' && Number.isFinite(na) && Number.isFinite(nb);
        const result = numeric ? na - nb : a.localeCompare(b, 'pt-BR', { numeric: true });
        return result * factor || left - right;
      });
    }
    return indexes;
  });

  const shown = $derived(visible.slice(0, MAX_ROWS));
  const filtering = $derived(trimmedFilters.length > 0);

  const delimiterLabel = $derived(
    delimiter === '\t'
      ? 'Tab'
      : delimiter === ';'
        ? 'ponto e vírgula'
        : delimiter === '|'
          ? 'barra vertical'
          : 'vírgula',
  );

  function selectColumn(index: number): void {
    activeColumn = activeColumn === index ? null : index;
  }

  function toggleSort(index: number): void {
    if (!sort || sort.column !== index) {
      sort = { column: index, dir: 'asc' };
    } else if (sort.dir === 'asc') {
      sort = { column: index, dir: 'desc' };
    } else {
      sort = null;
    }
  }

  function setFilter(index: number, value: string): void {
    filters = { ...filters, [index]: value };
  }

  function clearFilters(): void {
    filters = {};
    sort = null;
  }

  async function startEdit(row: number, column: number): Promise<void> {
    editing = { row, column };
    draft = rows[row]?.[column] ?? '';
    await Promise.resolve();
    editInput?.focus();
    editInput?.select();
  }

  function commitEdit(): void {
    const target = editing;
    if (!target) return;
    const next = rows.map((row) => [...row]);
    if (!next[target.row]) return;
    if ((next[target.row][target.column] ?? '') !== draft) {
      next[target.row][target.column] = draft;
      rows = next;
      pushChange(next);
    }
    editing = null;
  }

  function cancelEdit(): void {
    editing = null;
  }

  function onEditKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitEdit();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelEdit();
    }
  }

  /** O documento só é reescrito quando o texto da tabela muda de fato. */
  function pushChange(nextRows: string[][]): void {
    const next = unparseCsv([headers, ...nextRows], delimiter);
    lastSynced = next;
    onchange?.(next);
  }

  async function exportView(): Promise<void> {
    const viewRows = visible.map((index) => rows[index] ?? []);
    const csv = unparseCsv([headers, ...viewRows], delimiter);
    const base = name.replace(/\.[^.\\/]+$/, '') || 'tabela';
    const suffix = filtering || sort ? '-visao' : '';
    await saveTextAs(csv, `${base}${suffix}.csv`);
  }

  function cellValue(rowIndex: number, column: number): string {
    return rows[rowIndex]?.[column] ?? '';
  }
</script>

{#if headers.length === 0}
  <div class="empty">
    <p>O CSV está vazio. Digite a primeira linha de cabeçalho no editor.</p>
  </div>
{:else}
  <div class="csv">
    <div class="csv-meta">
      <span>{rows.length + 1} {rows.length + 1 === 1 ? 'linha' : 'linhas'}</span>
      <span class="dot">·</span>
      <span>{width} {width === 1 ? 'coluna' : 'colunas'}</span>
      <span class="dot">·</span>
      <span>separador: {delimiterLabel}</span>
      {#if filtering || sort}
        <span class="csv-view">
          {visible.length} na visão{#if sort} · ordenado por {headers[sort.column]}{/if}
        </span>
      {/if}
      <div class="csv-tools">
        {#if filtering || sort}
          <button type="button" class="tool" onclick={clearFilters} title="Limpar filtros e ordenação">
            <FilterX size={12} strokeWidth={1.8} /> Limpar
          </button>
        {/if}
        <button type="button" class="tool" onclick={() => void exportView()} title="Exportar a visão atual como CSV">
          <Download size={12} strokeWidth={1.8} /> Exportar visão
        </button>
      </div>
    </div>

    <div class="table-scroll">
      <table>
        <caption class="sr-only">
          Tabela do arquivo CSV, com {rows.length} linhas de dados e {width} colunas. Clique no cabeçalho para
          ordenar e no filtro para reduzir as linhas.
        </caption>
        <thead>
          <tr>
            <th class="row-number" scope="col"><span class="sr-only">Linha</span></th>
            {#each headers as header, index (index)}
              <th scope="col" data-active={activeColumn === index}>
                <div class="column-head">
                  <button
                    type="button"
                    class="column-button"
                    aria-pressed={activeColumn === index}
                    title={`Destacar a coluna ${header}`}
                    onclick={() => selectColumn(index)}
                  >
                    <span class="column-index">{index + 1}</span>
                    <span class="column-name">{header}</span>
                  </button>
                  <button
                    type="button"
                    class="sort-button"
                    data-sorted={sort?.column === index}
                    title={
                      sort?.column === index
                        ? sort.dir === 'asc'
                          ? 'Ordenado crescente. Clique para decrescente'
                          : 'Ordenado decrescente. Clique para remover'
                        : `Ordenar por ${header}`
                    }
                    aria-label={`Ordenar pela coluna ${header}`}
                    onclick={() => toggleSort(index)}
                  >
                    {#if sort?.column === index && sort.dir === 'desc'}
                      <ArrowDown size={11} strokeWidth={2} />
                    {:else}
                      <ArrowUp size={11} strokeWidth={2} />
                    {/if}
                  </button>
                </div>
                <input
                  class="column-filter"
                  type="search"
                  placeholder="filtrar"
                  aria-label={`Filtrar a coluna ${header}`}
                  value={filters[index] ?? ''}
                  oninput={(event) => setFilter(index, event.currentTarget.value)}
                />
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each shown as rowIndex (rowIndex)}
            <tr data-editing={editing?.row === rowIndex}>
              <th class="row-number" scope="row">{rowIndex + 2}</th>
              {#each headers as _, column (column)}
                <td data-active={activeColumn === column}>
                  {#if editing?.row === rowIndex && editing.column === column}
                    <input
                      bind:this={editInput}
                      class="cell-input"
                      value={draft}
                      oninput={(event) => (draft = event.currentTarget.value)}
                      onkeydown={onEditKey}
                      onblur={commitEdit}
                    />
                  {:else}
                    <button
                      type="button"
                      class="cell"
                      title={cellValue(rowIndex, column) || 'Célula vazia'}
                      onclick={() => void startEdit(rowIndex, column)}
                    >
                      <span class="cell-text">{cellValue(rowIndex, column) || '—'}</span>
                      <span class="cell-pen"><Pencil size={10} strokeWidth={1.8} /></span>
                    </button>
                  {/if}
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
      {#if shown.length === 0}
        <p class="no-match">Nenhuma linha combina com os filtros.</p>
      {/if}
    </div>

    {#if visible.length > MAX_ROWS}
      <p class="limit-note">
        Mostrando as primeiras {MAX_ROWS} linhas de {visible.length} na visão. Exporte para receber todas.
      </p>
    {:else}
      <p class="limit-note">Clique numa célula para editar. A alteração vai direto para o arquivo.</p>
    {/if}
  </div>
{/if}

<style>
  .csv {
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: 100%;
  }

  .csv-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    padding: 7px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--surface-2);
    color: var(--muted-foreground);
    font-family: var(--font-mono);
    font-size: 10px;
    flex: none;
  }

  .dot {
    opacity: 0.55;
  }

  .csv-view {
    color: var(--accent);
  }

  .csv-tools {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-left: auto;
  }

  .tool {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 7px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--surface);
    color: var(--foreground);
    font-family: var(--font-sans);
    font-size: 10px;
  }

  .tool:hover {
    border-color: var(--border-strong);
    background: var(--accent-soft);
    color: var(--accent);
  }

  .table-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 0 0 12px;
  }

  table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-family: var(--font-mono);
    font-size: 11.5px;
    line-height: 1.5;
  }

  caption,
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  th,
  td {
    min-width: 108px;
    max-width: 320px;
    padding: 6px 10px;
    border-right: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    text-align: left;
    vertical-align: top;
    transition: background-color 100ms ease;
  }

  th:last-child,
  td:last-child {
    border-right: 0;
  }

  thead th {
    position: sticky;
    top: 0;
    z-index: 1;
    padding: 0;
    background: var(--surface-2);
    border-bottom-color: var(--border-strong);
  }

  .row-number {
    position: sticky;
    left: 0;
    z-index: 1;
    width: 48px;
    min-width: 48px;
    max-width: 48px;
    text-align: right;
    color: var(--muted-foreground);
    background: var(--surface-2);
    font-weight: 400;
    font-size: 10px;
    border-right: 1px solid var(--border);
    white-space: nowrap;
  }

  thead .row-number {
    z-index: 3;
  }

  .column-head {
    display: flex;
    align-items: stretch;
  }

  .column-button {
    display: flex;
    align-items: center;
    gap: 7px;
    flex: 1;
    min-width: 0;
    min-height: 30px;
    padding: 5px 8px;
    text-align: left;
    color: var(--muted-foreground);
    font-family: var(--font-sans);
    font-size: 11.5px;
    font-weight: 500;
  }

  .column-button:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .column-index {
    font-family: var(--font-mono);
    font-size: 9px;
    color: var(--muted-foreground);
    opacity: 0.7;
  }

  .column-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sort-button {
    display: grid;
    place-items: center;
    width: 22px;
    flex: none;
    color: var(--muted-foreground);
    opacity: 0.55;
  }

  .sort-button:hover {
    background: var(--muted);
    opacity: 1;
  }

  .sort-button[data-sorted='true'] {
    color: var(--accent);
    opacity: 1;
  }

  .column-filter {
    width: 100%;
    box-sizing: border-box;
    padding: 3px 8px 4px;
    border: 0;
    border-top: 1px solid var(--border);
    background: var(--surface);
    color: var(--foreground);
    font-family: var(--font-mono);
    font-size: 10px;
  }

  .column-filter::placeholder {
    color: color-mix(in srgb, var(--muted-foreground) 60%, transparent);
  }

  .column-filter:focus {
    outline: none;
    background: var(--surface);
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  thead th[data-active='true'] {
    background: var(--accent-soft);
  }

  thead th[data-active='true'] .column-button {
    color: var(--accent);
  }

  tbody td {
    padding: 0;
  }

  tbody td[data-active='true'] {
    background: color-mix(in srgb, var(--accent-soft) 72%, transparent);
  }

  tbody tr:hover td:not([data-active='true']) {
    background: color-mix(in srgb, var(--surface-2) 62%, transparent);
  }

  tbody tr[data-editing='true'] td {
    background: color-mix(in srgb, var(--accent-soft) 55%, transparent);
  }

  tbody tr:last-child th,
  tbody tr:last-child td {
    border-bottom: 0;
  }

  .cell {
    display: flex;
    align-items: center;
    gap: 4px;
    width: 100%;
    min-height: 28px;
    padding: 5px 10px;
    text-align: left;
    font-family: inherit;
    font-size: inherit;
    color: var(--foreground);
  }

  .cell-text {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cell-pen {
    flex: none;
    display: inline-flex;
    opacity: 0;
    color: var(--muted-foreground);
  }

  .cell:hover .cell-pen,
  .cell:focus-visible .cell-pen {
    opacity: 0.8;
  }

  .cell-input {
    width: 100%;
    min-width: 0;
    box-sizing: border-box;
    padding: 5px 9px;
    border: 0;
    background: var(--surface);
    color: var(--foreground);
    font-family: var(--font-mono);
    font-size: 11.5px;
    box-shadow: inset 0 0 0 1px var(--accent);
  }

  .cell-input:focus {
    outline: none;
  }

  .no-match {
    margin: 0;
    padding: 22px;
    text-align: center;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .empty {
    flex: 1;
    display: grid;
    place-items: center;
    padding: 30px;
    color: var(--muted-foreground);
    font-size: 12.5px;
    text-align: center;
  }

  .empty p {
    margin: 0;
    max-width: 36ch;
  }

  .limit-note {
    flex: none;
    margin: 0;
    padding: 8px 14px;
    border-top: 1px solid var(--border);
    color: var(--muted-foreground);
    font-size: 10.5px;
    background: var(--surface-2);
  }

  @media (prefers-reduced-motion: reduce) {
    th,
    td {
      transition: none;
    }
  }
</style>
