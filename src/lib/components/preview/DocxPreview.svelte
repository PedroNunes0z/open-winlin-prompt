<script lang="ts">
  import DOMPurify from 'dompurify';
  import { base64ToArrayBuffer } from '$lib/utils';

  let { data, name }: { data: string; name: string } = $props();

  let html = $state('');
  let loading = $state(true);
  let error = $state('');
  let generation = 0;

  async function renderDocument(token: number) {
    loading = true;
    error = '';
    html = '';
    try {
      const mammoth = (await import('mammoth')).default;
      const result = await mammoth.convertToHtml(
        { arrayBuffer: base64ToArrayBuffer(data) },
        {
          // As imagens embutidas viram data URIs, então nada sai do documento.
          convertImage: mammoth.images.imgElement(async (image) => ({
            src: `data:${image.contentType};base64,${await image.readAsBase64String()}`,
          })),
        },
      );
      if (token !== generation) return;
      html = DOMPurify.sanitize(result.value, {
        ADD_ATTR: ['target'],
        ADD_TAGS: ['img'],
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
    void renderDocument(token);
  });
</script>

<div class="docx-view">
  {#if loading}
    <p class="status">Convertendo documento do Word…</p>
  {/if}
  {#if error}
    <div class="error">
      <p>Não foi possível ler este DOCX: {error}</p>
      <p>Baixe o arquivo e abra no Word ou LibreOffice se o problema continuar.</p>
    </div>
  {:else if html}
    <article class="docx-page doc" aria-label={`Conteúdo de ${name}`}>
      {@html html}
    </article>
  {/if}
</div>

<style>
  .docx-view {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .docx-page {
    width: min(100%, 780px);
    padding: 42px 48px;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: var(--surface);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.05);
  }

  .docx-page :global(img) {
    max-width: 100%;
    height: auto;
    border-radius: 4px;
  }

  .docx-page :global(table) {
    width: 100%;
    border-collapse: collapse;
    margin: 0.8em 0;
    font-size: 13px;
  }

  .docx-page :global(th),
  .docx-page :global(td) {
    border: 1px solid var(--border);
    padding: 5px 8px;
    text-align: left;
    vertical-align: top;
  }

  .docx-page :global(th) {
    background: var(--surface-2);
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

  @media (max-width: 640px) {
    .docx-page {
      padding: 24px 20px;
    }
  }
</style>
