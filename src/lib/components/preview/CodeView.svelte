<script lang="ts">
  import { highlightCode } from '$lib/highlight';

  let { code, language }: { code: string; language: string | null } = $props();

  const html = $derived(language ? highlightCode(code, language) : highlightCode(code, 'plaintext'));
</script>

<div class="code-view">
  <pre><code class="hljs">{@html html}</code></pre>
</div>

<style>
  .code-view {
    min-height: 100%;
    background: var(--code-bg, #161a17);
    color: #e6e9df;
    font-family: var(--font-mono);
    font-size: 12.5px;
    line-height: 1.65;
  }

  pre {
    min-height: 100%;
    margin: 0;
    padding: 18px 20px 40px;
    overflow: visible;
    tab-size: 2;
  }

  code {
    font-family: inherit;
    font-size: inherit;
    white-space: pre;
    background: none;
    padding: 0;
    color: inherit;
  }

  :global([data-theme='dark']) .code-view {
    --code-bg: #101312;
  }
</style>
