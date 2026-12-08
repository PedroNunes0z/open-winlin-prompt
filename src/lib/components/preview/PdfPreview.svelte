<script lang="ts">
  import type { PDFDocumentProxy } from 'pdfjs-dist';
  import { base64ToBytes } from '$lib/utils';

  let { data, name }: { data: string; name: string } = $props();

  let host = $state<HTMLDivElement | null>(null);
  let pages = $state(0);
  let loading = $state(true);
  let error = $state('');

  let pdfDocument: PDFDocumentProxy | null = null;
  let generation = 0;

  async function renderPages(pdf: PDFDocumentProxy, token: number) {
    const element = host;
    if (!element) return;
    element.replaceChildren();

    const width = Math.max(320, Math.min(element.clientWidth || 720, 900));

    for (let number = 1; number <= pdf.numPages; number += 1) {
      if (token !== generation) return;
      const page = await pdf.getPage(number);
      if (token !== generation) return;

      const base = page.getViewport({ scale: 1 });
      /* Escala em CSS: o canvas é desenhado com mais resolução, mas ocupa
         exatamente o tamanho em que a camada de texto é posicionada. */
      const cssScale = width / base.width;
      const cssViewport = page.getViewport({ scale: cssScale });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: cssScale * ratio });

      const pageHost = document.createElement('div');
      pageHost.className = 'pdf-page-wrap';
      pageHost.style.position = 'relative';
      pageHost.style.width = `${Math.floor(cssViewport.width)}px`;
      pageHost.style.height = `${Math.floor(cssViewport.height)}px`;
      /* O pdf.js usa esta variável para posicionar o texto. */
      pageHost.style.setProperty('--scale-factor', String(cssScale));

      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      canvas.className = 'pdf-page';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `Página ${number} de ${pdf.numPages} de ${name}`);
      pageHost.append(canvas);
      /* A camada de texto mede fontes no DOM: a página entra antes de renderizar. */
      element.append(pageHost);

      const context = canvas.getContext('2d');
      if (!context) continue;
      await page.render({ canvasContext: context, viewport }).promise;
      if (token !== generation) return;

      /* Camada de texto: o PDF fica selecionável e copiável. */
      try {
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
        const textContent = await page.getTextContent();
        if (token !== generation) return;
        const layer = document.createElement('div');
        layer.className = 'textLayer';
        layer.setAttribute('aria-hidden', 'true');
        pageHost.append(layer);
        await new pdfjs.TextLayer({
          textContentSource: textContent,
          container: layer,
          viewport: cssViewport,
        }).render();
      } catch (cause) {
        /* Sem a camada de texto a página continua legível como imagem. */
        console.error('A camada de texto do PDF falhou:', cause);
      }

      page.cleanup();
    }
  }

  async function renderDocument() {
    const token = ++generation;
    loading = true;
    error = '';
    pages = 0;

    try {
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
      const workerUrl = (await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')).default;
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

      const task = pdfjs.getDocument({ data: base64ToBytes(data), isEvalSupported: false });
      const pdf = await task.promise;
      if (token !== generation) {
        void pdf.destroy();
        return;
      }

      pdfDocument = pdf;
      pages = pdf.numPages;
      await renderPages(pdf, token);
    } catch (cause) {
      if (token === generation) {
        error = cause instanceof Error ? cause.message : String(cause);
      }
    } finally {
      if (token === generation) loading = false;
    }
  }

  $effect(() => {
    // O conteúdo em base64 é a única dependência: mudar de anexo re-renderiza.
    void data;
    void renderDocument();

    return () => {
      generation += 1;
      void pdfDocument?.destroy();
      pdfDocument = null;
    };
  });
</script>

<div class="pdf-view">
  {#if loading}
    <p class="pdf-status">Renderizando PDF…</p>
  {/if}
  {#if error}
    <div class="pdf-error">
      <p>Não foi possível desenhar este PDF: {error}</p>
      <p>Use “Baixar” ou “Abrir no sistema” para ler no aplicativo padrão.</p>
    </div>
  {:else}
    <div class="pdf-pages" bind:this={host}></div>
    {#if pages > 1 && !loading}
      <p class="pdf-status">{pages} páginas</p>
    {/if}
  {/if}
</div>

<style>
  .pdf-view {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
  }

  .pdf-pages {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
    width: 100%;
  }

  .pdf-pages :global(.pdf-page-wrap) {
    width: min(100%, 900px);
    overflow: hidden;
    border: 1px solid var(--border);
    border-radius: 6px;
    background: #fff;
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.06);
  }

  .pdf-pages :global(.pdf-page) {
    display: block;
    width: 100%;
    height: 100%;
  }

  /*
   * Camada de texto do pdf.js: as letras ficam transparentes sobre o canvas e
   * só a seleção aparece, o que deixa o PDF copiável sem mudar o desenho.
   */
  .pdf-pages :global(.textLayer) {
    position: absolute;
    inset: 0;
    overflow: hidden;
    line-height: 1;
    text-align: initial;
    text-size-adjust: none;
    forced-color-adjust: none;
    transform-origin: 0 0;
    z-index: 1;
  }

  .pdf-pages :global(.textLayer :is(span, br)) {
    position: absolute;
    color: transparent;
    white-space: pre;
    cursor: text;
    transform-origin: 0% 0%;
  }

  .pdf-pages :global(.textLayer span.markedContent) {
    top: 0;
    height: 0;
  }

  .pdf-pages :global(.textLayer ::selection) {
    background: color-mix(in srgb, var(--marker) 70%, transparent);
  }

  .pdf-status {
    margin: 0;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .pdf-error {
    display: flex;
    flex-direction: column;
    gap: 6px;
    max-width: 620px;
    padding: 18px 20px;
    border: 1px solid var(--border);
    border-radius: 10px;
    background: var(--surface);
  }

  .pdf-error p {
    margin: 0;
    font-size: 12.5px;
    color: var(--muted-foreground);
  }
</style>
