<script lang="ts">
  import {
    AlertTriangle,
    CheckCircle2,
    Minimize2,
    Search,
    ShieldCheck,
    Sparkles,
  } from '@lucide/svelte';
  import {
    formatJsonText,
    formatXmlText,
    formatYamlText,
    minifyJsonText,
    minifyXmlText,
    minifyYamlText,
    parseJson,
    parseYaml,
    type FileKind,
  } from '$lib/formats';

  let {
    text,
    kind,
    onchange,
  }: {
    text: string;
    kind: FileKind;
    onchange: (next: string) => void;
  } = $props();

  type ToolTab = 'schema' | 'query';

  let tab = $state<ToolTab>('query');
  let schemaText = $state('');
  let schemaKind = $state<'json' | 'xsd'>('json');
  let schemaResult = $state<{ ok: boolean; messages: string[] } | null>(null);
  let validating = $state(false);

  let query = $state('');
  let queryResult = $state<{ ok: boolean; items: string[]; message: string } | null>(null);
  let querying = $state(false);
  let notice = $state('');
  let formatRun = 0;

  const isJsonLike = $derived(kind === 'json' || kind === 'yaml');
  const supportsQuery = $derived(isJsonLike || kind === 'xml');
  const showSchema = $derived(isJsonLike || kind === 'xml');

  const schemaLabel = $derived(
    kind === 'xml' ? 'XSD' : isJsonLike ? 'JSON Schema' : 'Esquema',
  );
  const queryLabel = $derived(kind === 'xml' ? 'XPath' : 'JSONPath');
  const querySample = $derived(
    kind === 'xml' ? '//item[price > 10]' : kind === 'json' ? '$..name' : '$..*',
  );

  $effect(() => {
    const nextKind = kind;
    if (nextKind === 'xml') schemaKind = 'xsd';
    else schemaKind = 'json';
    schemaResult = null;
    query = '';
    queryResult = null;
  });

  async function formatDocument(mode: 'format' | 'minify'): Promise<void> {
    notice = '';
    // Formatar XML carrega o módulo sob demanda: um clique novo cancela o antigo.
    const run = ++formatRun;
    const source = text;
    try {
      let next = source;
      if (kind === 'json') next = mode === 'format' ? formatJsonText(source) : minifyJsonText(source);
      else if (kind === 'yaml') next = mode === 'format' ? formatYamlText(source) : minifyYamlText(source);
      else if (kind === 'xml')
        next = mode === 'format' ? await formatXmlText(source) : minifyXmlText(source);
      else return;
      if (run !== formatRun) return;
      if (next !== source) onchange(next);
    } catch (error) {
      if (run !== formatRun) return;
      notice =
        mode === 'format'
          ? `Não deu para formatar: ${error instanceof Error ? error.message : String(error)}`
          : `Não deu para minificar: ${error instanceof Error ? error.message : String(error)}`;
    }
  }

  async function validateSchema(): Promise<void> {
    const schema = schemaText.trim();
    if (!schema) {
      schemaResult = { ok: false, messages: ['Cole um esquema antes de validar.'] };
      return;
    }
    validating = true;
    schemaResult = null;
    try {
      if (schemaKind === 'json') {
        const Ajv = (await import('ajv')).default;
        const ajv = new Ajv({ allErrors: true, strict: false });
        const validate = ajv.compile(JSON.parse(schema));
        const data = kind === 'yaml' ? parseYaml(text) : parseJson(text);
        if (validate(data)) {
          schemaResult = { ok: true, messages: ['O documento segue o JSON Schema.'] };
        } else {
          const messages = (validate.errors ?? []).slice(0, 8).map((error) => {
            const path = error.instancePath || '/';
            return `${path} · ${error.message ?? 'valor inválido'}`;
          });
          schemaResult = { ok: false, messages: messages.length ? messages : ['O documento não é válido.'] };
        }
      } else {
        const { XmlDocument, XsdValidator, XmlValidateError } = await import('libxml2-wasm');
        const xsd = XmlDocument.fromString(schema);
        const doc = XmlDocument.fromString(text);
        const validator = XsdValidator.fromDoc(xsd);
        try {
          validator.validate(doc);
          schemaResult = { ok: true, messages: ['O XML segue o XSD.'] };
        } catch (error) {
          if (error instanceof XmlValidateError) {
            schemaResult = {
              ok: false,
              messages: error.details.slice(0, 8).map((detail) => {
                const place = detail.line ? `linha ${detail.line}${detail.col ? `:${detail.col}` : ''} · ` : '';
                return `${place}${detail.message}`;
              }),
            };
          } else {
            throw error;
          }
        } finally {
          validator.dispose();
          doc.dispose();
          xsd.dispose();
        }
      }
    } catch (error) {
      schemaResult = {
        ok: false,
        messages: [error instanceof Error ? error.message : 'Não foi possível validar.'],
      };
    } finally {
      validating = false;
    }
  }

  async function runQuery(): Promise<void> {
    const expression = query.trim();
    if (!expression) {
      queryResult = { ok: false, items: [], message: 'Escreva uma consulta.' };
      return;
    }
    querying = true;
    queryResult = null;
    try {
      if (kind === 'xml') {
        const { XmlDocument } = await import('libxml2-wasm');
        const doc = XmlDocument.fromString(text);
        try {
          const result = doc.eval(expression);
          if (Array.isArray(result)) {
            const items = result.slice(0, 40).map((node) => node.toString().trim());
            queryResult = {
              ok: true,
              items,
              message: `${result.length} ${result.length === 1 ? 'resultado' : 'resultados'}`,
            };
          } else {
            queryResult = { ok: true, items: [String(result)], message: '1 resultado' };
          }
        } finally {
          doc.dispose();
        }
      } else {
        const { JSONPath } = await import('jsonpath-plus');
        const data = kind === 'yaml' ? parseYaml(text) : parseJson(text);
        const result = JSONPath({
          path: expression,
          json: data as object,
          resultType: 'value',
          eval: 'safe',
          wrap: true,
        }) as unknown;
        const list = Array.isArray(result) ? result : [result];
        const items = list
          .slice(0, 40)
          .map((item) => (typeof item === 'string' ? item : JSON.stringify(item, null, 2)));
        queryResult = {
          ok: true,
          items,
          message: `${list.length} ${list.length === 1 ? 'resultado' : 'resultados'}`,
        };
      }
    } catch (error) {
      queryResult = {
        ok: false,
        items: [],
        message: error instanceof Error ? error.message : 'Consulta inválida.',
      };
    } finally {
      querying = false;
    }
  }

  function copyQuery(): void {
    if (!queryResult?.items.length) return;
    const payload = queryResult.items.join('\n---\n');
    void navigator.clipboard.writeText(payload);
  }
</script>

<div class="tools">
  <div class="tool-tabs" role="tablist" aria-label="Ferramentas do documento">
    <button
      type="button"
      role="tab"
      aria-selected={tab === 'query'}
      data-active={tab === 'query'}
      onclick={() => (tab = 'query')}
    >
      <Search size={12} strokeWidth={1.9} /> Consulta {queryLabel}
    </button>
    {#if showSchema}
      <button
        type="button"
        role="tab"
        aria-selected={tab === 'schema'}
        data-active={tab === 'schema'}
        onclick={() => (tab = 'schema')}
      >
        <ShieldCheck size={12} strokeWidth={1.9} /> Validar {schemaLabel}
      </button>
    {/if}
    <div class="tool-format">
      <button type="button" title="Formatar com indentação" onclick={() => void formatDocument('format')}>
        <Sparkles size={12} strokeWidth={1.9} /> Formatar
      </button>
      <button type="button" title="Remover espaços desnecessários" onclick={() => void formatDocument('minify')}>
        <Minimize2 size={12} strokeWidth={1.9} /> Minificar
      </button>
    </div>
  </div>

  {#if notice}
    <p class="tool-notice" role="status">{notice}</p>
  {/if}

  {#if tab === 'query'}
    {#if supportsQuery}
      <div class="tool-body">
        <form
          class="query-row"
          onsubmit={(event) => {
            event.preventDefault();
            void runQuery();
          }}
        >
          <input
            class="tool-input"
            type="text"
            spellcheck="false"
            placeholder={querySample}
            aria-label={`Consulta ${queryLabel}`}
            bind:value={query}
          />
          <button type="submit" class="tool-run" disabled={querying}>
            {querying ? 'Consultando…' : 'Executar'}
          </button>
        </form>
        <p class="tool-hint">
          Exemplo: <code>{querySample}</code>
          {#if kind === 'json' || kind === 'yaml'} · expressões são avaliadas em modo seguro{/if}
        </p>
        {#if queryResult}
          <div class="tool-result" data-ok={queryResult.ok}>
            <p class="result-head">{queryResult.message}</p>
            {#if queryResult.items.length}
              <pre class="result-body">{queryResult.items.join('\n\n')}</pre>
              <button type="button" class="result-copy" onclick={copyQuery}>Copiar resultados</button>
            {/if}
          </div>
        {/if}
      </div>
    {:else}
      <p class="tool-empty">Consultas ficam disponíveis para JSON, YAML e XML.</p>
    {/if}
  {:else}
    <div class="tool-body">
      <textarea
        class="tool-schema"
        rows="6"
        spellcheck="false"
        placeholder={schemaKind === 'xsd' ? '<xs:schema …>' : '{ "$schema": "…", "type": "object" }'}
        aria-label={`Esquema ${schemaLabel}`}
        bind:value={schemaText}
      ></textarea>
      <div class="schema-actions">
        <button type="button" class="tool-run" disabled={validating} onclick={() => void validateSchema()}>
          {validating ? 'Validando…' : `Validar contra ${schemaLabel}`}
        </button>
        <span class="tool-hint">
          {schemaKind === 'xsd' ? 'XSD pelo libxml2 (WASM)' : 'JSON Schema via Ajv'}
        </span>
      </div>
      {#if schemaResult}
        <div class="tool-result" data-ok={schemaResult.ok}>
          <p class="result-head">
            {#if schemaResult.ok}
              <CheckCircle2 size={13} strokeWidth={2} />
            {:else}
              <AlertTriangle size={13} strokeWidth={2} />
            {/if}
            {schemaResult.ok ? 'Documento válido' : 'Documento inválido'}
          </p>
          <ul class="result-list">
            {#each schemaResult.messages as message, index (index)}
              <li>{message}</li>
            {/each}
          </ul>
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .tools {
    flex: none;
    border-bottom: 1px solid var(--border);
    background: var(--surface);
  }

  .tool-tabs {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 4px 10px;
    background: var(--surface-2);
    border-bottom: 1px solid var(--border);
  }

  .tool-tabs button {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 7px;
    border-radius: 4px;
    font-size: 10.5px;
    color: var(--muted-foreground);
  }

  .tool-tabs button:hover {
    background: var(--muted);
    color: var(--foreground);
  }

  .tool-tabs button[data-active='true'] {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .tool-format {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-left: auto;
  }

  .tool-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 12px 10px;
  }

  .query-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .tool-input,
  .tool-schema {
    flex: 1;
    min-width: 0;
    padding: 5px 8px;
    border: 1px solid var(--border);
    border-radius: 5px;
    background: var(--surface-2);
    color: var(--foreground);
    font-family: var(--font-mono);
    font-size: 11px;
  }

  .tool-input:focus,
  .tool-schema:focus {
    outline: none;
    border-color: var(--accent);
    background: var(--surface);
  }

  .tool-schema {
    resize: vertical;
    line-height: 1.5;
  }

  .tool-run {
    flex: none;
    padding: 5px 10px;
    border: 1px solid var(--border-strong);
    border-radius: 5px;
    background: var(--surface);
    font-size: 10.5px;
    color: var(--foreground);
    white-space: nowrap;
  }

  .tool-run:hover:not(:disabled) {
    background: var(--accent-soft);
    color: var(--accent);
    border-color: var(--accent);
  }

  .tool-run:disabled {
    opacity: 0.5;
  }

  .tool-hint {
    margin: 0;
    font-size: 10px;
    color: var(--muted-foreground);
  }

  .tool-notice {
    margin: 0;
    padding: 5px 12px;
    border-bottom: 1px solid var(--border);
    background: var(--danger-soft);
    color: var(--danger);
    font-size: 10.5px;
  }

  .tool-hint code {
    font-family: var(--font-mono);
    font-size: 9.5px;
    padding: 1px 4px;
    border-radius: 3px;
    background: var(--surface-2);
  }

  .schema-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .tool-result {
    border: 1px solid var(--border);
    border-radius: 6px;
    overflow: hidden;
  }

  .tool-result[data-ok='false'] {
    border-color: color-mix(in srgb, var(--danger) 45%, var(--border));
  }

  .result-head {
    display: flex;
    align-items: center;
    gap: 5px;
    margin: 0;
    padding: 5px 9px;
    background: var(--surface-2);
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
  }

  .result-head :global(svg) {
    color: var(--accent);
  }

  .tool-result[data-ok='false'] .result-head {
    color: var(--danger);
    background: var(--danger-soft);
  }

  .tool-result[data-ok='false'] .result-head :global(svg) {
    color: var(--danger);
  }

  .result-list {
    margin: 0;
    padding: 6px 9px 7px 24px;
    font-size: 10.5px;
    line-height: 1.5;
    color: var(--muted-foreground);
    max-height: 180px;
    overflow-y: auto;
  }

  .result-body {
    margin: 0;
    padding: 8px 10px;
    max-height: 220px;
    overflow: auto;
    font-family: var(--font-mono);
    font-size: 10.5px;
    line-height: 1.55;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--foreground);
  }

  .result-copy {
    margin: 0 10px 8px;
    padding: 3px 7px;
    border: 1px solid var(--border);
    border-radius: 4px;
    font-size: 10px;
    color: var(--muted-foreground);
  }

  .result-copy:hover {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .tool-empty {
    margin: 0;
    padding: 10px 12px;
    font-size: 11px;
    color: var(--muted-foreground);
  }

  @media (max-width: 640px) {
    .tool-format {
      display: none;
    }
  }
</style>
