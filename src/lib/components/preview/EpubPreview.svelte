<script lang="ts">
  import { ChevronLeft, ChevronRight } from '@lucide/svelte';
  import type Book from 'epubjs/types/book';
  import type Rendition from 'epubjs/types/rendition';
  import type { Location } from 'epubjs/types/rendition';
  import { base64ToArrayBuffer } from '$lib/utils';

  let { data, name }: { data: string; name: string } = $props();

  let host = $state<HTMLDivElement | null>(null);
  let loading = $state(true);
  let error = $state('');
  let title = $state('');
  let author = $state('');
  let percent = $state(0);
  let location = $state('');

  let book: Book | null = null;
  let rendition: Rendition | null = null;
  let generation = 0;

  async function openBook(token: number) {
    const element = host;
    if (!element) return;
    loading = true;
    error = '';
    title = '';
    author = '';
    percent = 0;
    location = '';

    try {
      const { default: Epub } = await import('epubjs');
      if (token !== generation) return;

      const instance = Epub(base64ToArrayBuffer(data));
      book = instance;
      const metadata = await instance.loaded.metadata;
      if (token !== generation) {
        instance.destroy();
        return;
      }
      title = metadata.title ?? '';
      author = (metadata.creator as string | undefined) ?? '';

      const view = instance.renderTo(element, {
        width: '100%',
        height: '100%',
        flow: 'scrolled-doc',
        spread: 'none',
        allowScriptedContent: false,
      });
      rendition = view;
      view.themes.default({
        body: {
          'font-family': 'Newsreader, Georgia, "Times New Roman", serif',
          'line-height': '1.7',
          padding: '8px 18px 40px',
          color: '#23261f',
          background: 'transparent',
        },
        'img, svg': { 'max-width': '100%', height: 'auto' },
        a: { color: '#3d6b45' },
      });

      await view.display();
      if (token !== generation) return;

      void instance.locations.generate(600).then(() => {
        if (token === generation) updateProgress();
      });

      view.on('relocated', () => {
        if (token === generation) updateProgress();
      });
    } catch (cause) {
      if (token === generation) {
        error = cause instanceof Error ? cause.message : String(cause);
      }
    } finally {
      if (token === generation) loading = false;
    }
  }

  function updateProgress() {
    const current = rendition?.currentLocation() as unknown as Location | undefined;
    if (!current?.start) return;
    const generated = book?.locations;
    if (generated?.length()) {
      const ratio = generated.percentageFromCfi(current.start.cfi);
      if (typeof ratio === 'number' && Number.isFinite(ratio)) {
        percent = Math.round(ratio * 100);
      }
    }
    location = current.start.href ?? '';
  }

  async function nextPage() {
    await rendition?.next();
  }

  async function prevPage() {
    await rendition?.prev();
  }

  $effect(() => {
    void data;
    const token = ++generation;
    const frame = requestAnimationFrame(() => void openBook(token));

    return () => {
      cancelAnimationFrame(frame);
      generation += 1;
      rendition?.destroy();
      book?.destroy();
      rendition = null;
      book = null;
    };
  });
</script>

<div class="epub-view">
  <div class="epub-head">
    <div class="epub-meta">
      <p class="epub-title">{title || name}</p>
      {#if author}<p class="epub-author">{author}</p>{/if}
    </div>
    <div class="epub-nav">
      <button type="button" title="Página anterior" aria-label="Página anterior" onclick={prevPage}>
        <ChevronLeft size={15} strokeWidth={1.8} />
      </button>
      <span class="epub-percent">{percent}%</span>
      <button type="button" title="Próxima página" aria-label="Próxima página" onclick={nextPage}>
        <ChevronRight size={15} strokeWidth={1.8} />
      </button>
    </div>
  </div>

  <div class="epub-bar" aria-hidden="true">
    <div class="epub-bar-fill" style:width={`${Math.max(percent, 1)}%`}></div>
  </div>

  {#if loading}
    <p class="status">Abrindo o EPUB…</p>
  {/if}
  {#if error}
    <div class="error">
      <p>Não foi possível abrir este EPUB: {error}</p>
      <p>Baixe o arquivo e abra num leitor de e-books se o problema continuar.</p>
    </div>
  {:else}
    <div class="epub-stage">
      <div class="epub-frame" bind:this={host} data-location={location}></div>
    </div>
  {/if}
</div>

<style>
  .epub-view {
    display: flex;
    flex-direction: column;
    gap: 8px;
    height: 100%;
    min-height: 420px;
  }

  .epub-head {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    flex: none;
  }

  .epub-title {
    margin: 0;
    font-family: var(--font-serif);
    font-size: 15px;
    font-weight: 500;
  }

  .epub-author {
    margin: 2px 0 0;
    font-size: 11.5px;
    color: var(--muted-foreground);
  }

  .epub-nav {
    display: flex;
    align-items: center;
    gap: 4px;
    flex: none;
  }

  .epub-nav button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border: 1px solid var(--border);
    border-radius: 5px;
    color: var(--muted-foreground);
  }

  .epub-nav button:hover {
    background: var(--accent-soft);
    color: var(--accent);
  }

  .epub-percent {
    min-width: 38px;
    text-align: center;
    font-family: var(--font-mono);
    font-size: 10px;
    color: var(--muted-foreground);
  }

  .epub-bar {
    height: 2px;
    border-radius: 2px;
    background: var(--border);
    flex: none;
    overflow: hidden;
  }

  .epub-bar-fill {
    height: 100%;
    background: var(--accent);
    transition: width 160ms ease;
  }

  .epub-stage {
    flex: 1;
    min-height: 0;
    border: 1px solid var(--border);
    border-radius: 8px;
    background: #fdfcf8;
    overflow: hidden;
  }

  .epub-frame {
    width: 100%;
    height: 100%;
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
