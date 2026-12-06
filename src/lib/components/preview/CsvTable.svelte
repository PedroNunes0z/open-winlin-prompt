<script lang="ts">
  import { parseCsv } from '$lib/formats';

  const MAX_ROWS = 500;

  let { text }: { text: string } = $props();
  let activeColumn = $state<number | null>(null);

  const parsed = $derived(parseCsv(text));

  const table = $derived.by(() => {
    const rows = parsed.rows;
    if (rows.length === 0) {
      return { headers: [] as string[], rows: [] as string[][], width: 0, totalRows: 0 };
    }
    const width = rows.reduce((max, row) => Math.max(max, row.length), 1);
    const headers = Array.from({ length: width }, (_, index) => rows[0]?.[index]?.trim() || `Coluna ${index + 1}`);
    const body = rows.slice(1).map((row) =>
      Array.from({ length: width }, (_, index) => row[index] ?? ''),
    );
    return {
      headers,
      rows: body.slice(0, MAX_ROWS),
      width,
      totalRows: body.length,
    };
  });

  const delimiterLabel = $derived(
    parsed.delimiter === '\t'
      ? 'Tab'
      : parsed.delimiter === ';'
        ? 'ponto e vírgula'
        : parsed.delimiter === '|'
          ? 'barra vertical'
          : 'vírgula',
  );

  function selectColumn(index: number): void {
    activeColumn = activeColumn === index ? null : index;
  }
</script>

{#if table.headers.length === 0}
  <div class="empty">
    <p>O CSV está vazio. Digite a primeira linha de cabeçalho no editor.</p>
  </div>
{:else}
  <div class="csv">
    <div class="csv-meta">
      <span>{table.totalRows + 1} {table.totalRows + 1 === 1 ? 'linha' : 'linhas'}</span>
      <span class="dot">·</span>
      <span>{table.width} {table.width === 1 ? 'coluna' : 'colunas'}</span>
      <span class="dot">·</span>
      <span>separador: {delimiterLabel}</span>
      <span class="csv-hint">Clique no cabeçalho para destacar a coluna</span>
    </div>

    <div class="table-scroll">
      <table>
        <caption class="sr-only">
          Tabela do arquivo CSV, com {table.totalRows} linhas de dados e {table.width} colunas
        </caption>
        <thead>
          <tr>
            <th class="row-number" scope="col"><span class="sr-only">Linha</span></th>
            {#each table.headers as header, index (index)}
              <th scope="col" data-active={activeColumn === index}>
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
              </th>
            {/each}
          </tr>
        </thead>
        <tbody>
          {#each table.rows as row, rowIndex (rowIndex)}
            <tr>
              <th class="row-number" scope="row">{rowIndex + 2}</th>
              {#each row as cell, columnIndex (columnIndex)}
                <td data-active={activeColumn === columnIndex} title={cell}>
                  {cell || '—'}
                </td>
              {/each}
            </tr>
          {/each}
        </tbody>
      </table>
    </div>

    {#if table.totalRows > MAX_ROWS}
      <p class="limit-note">
        Mostrando as primeiras {MAX_ROWS} linhas de {table.totalRows}. Use a visão em código para conferir o
        restante.
      </p>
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
    padding: 7px 14px;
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

  .csv-hint {
    margin-left: auto;
    font-family: var(--font-sans);
    font-size: 10.5px;
  }

  .table-scroll {
    flex: 1;
    min-height: 0;
    overflow: auto;
    padding: 0 0 24px;
  }

  table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-family: var(--font-mono);
    font-size: 11.5px;
    line-height: 1.5;
  }

  caption {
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
    min-width: 96px;
    max-width: 320px;
    padding: 6px 10px;
    border-right: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    text-align: left;
    vertical-align: top;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
  }

  thead .row-number {
    z-index: 3;
  }

  .column-button {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    min-height: 32px;
    padding: 5px 9px;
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

  thead th[data-active='true'] {
    background: var(--accent-soft);
    box-shadow: inset 0 -2px 0 var(--accent);
  }

  thead th[data-active='true'] .column-button {
    color: var(--accent);
  }

  tbody td[data-active='true'] {
    background: color-mix(in srgb, var(--accent-soft) 72%, transparent);
    color: var(--foreground);
  }

  tbody tr:hover td:not([data-active='true']) {
    background: color-mix(in srgb, var(--surface-2) 62%, transparent);
  }

  tbody tr:last-child th,
  tbody tr:last-child td {
    border-bottom: 0;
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

  @media (prefers-reduced-motion: reduce) {
    th,
    td {
      transition: none;
    }
  }
</style>
