import katexCss from 'katex/dist/katex.min.css?raw';

interface HtmlExportOptions {
  title: string;
  bodyHtml: string;
  source: string;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char,
  );
}

/** Documento HTML autônomo: estilos essenciais embutidos, sem depender do app. */
export function buildMarkdownHtml({ title, bodyHtml, source }: HtmlExportOptions): string {
  const heading = escapeHtml(title || 'Documento');
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${heading}</title>
<style>
${katexCss}
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  padding: 48px 24px 72px;
  background: #fbfbf6;
  color: #191d19;
  font-family: Georgia, 'Iowan Old Style', 'Times New Roman', serif;
  font-size: 16px;
  line-height: 1.7;
}
main { max-width: 72ch; margin: 0 auto; }
h1, h2, h3, h4, h5, h6 { line-height: 1.22; font-weight: 600; margin: 1.6em 0 0.6em; }
h1 { font-size: 2em; margin-top: 0; }
h2 { font-size: 1.5em; border-bottom: 1px solid #dcded2; padding-bottom: 0.25em; }
h3 { font-size: 1.22em; }
p, ul, ol, blockquote, pre, table { margin: 0 0 1em; }
a { color: #1f6449; }
blockquote { margin-left: 0; padding: 0.2em 1em; border-left: 3px solid #c9d6c6; color: #5d6558; }
pre {
  padding: 12px 14px;
  overflow-x: auto;
  border: 1px solid #dcded2;
  border-radius: 6px;
  background: #f4f5ee;
  font-family: 'Cascadia Code', Consolas, monospace;
  font-size: 13px;
  line-height: 1.55;
}
code { font-family: 'Cascadia Code', Consolas, monospace; font-size: 0.9em; }
:not(pre) > code { padding: 1px 4px; border-radius: 3px; background: #eceee3; }
img, svg { max-width: 100%; height: auto; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { border: 1px solid #dcded2; padding: 6px 10px; text-align: left; vertical-align: top; }
th { background: #f4f5ee; }
hr { border: 0; height: 1px; background: #dcded2; margin: 2em 0; }
li > input[type='checkbox'] { margin-right: 6px; }
.mermaid { margin: 0 0 1em; text-align: center; }
.doc > *:first-child { margin-top: 0; }
@media print {
  body { padding: 0; background: #fff; }
  pre { white-space: pre-wrap; }
}
</style>
</head>
<body>
<main class="doc">
${bodyHtml}
</main>
<script type="text/plain" id="source-markdown">${escapeHtml(source)}</script>
</body>
</html>
`;
}

/** PDF pela mesma página impressa do navegador: mantém texto selecionável. */
export async function printMarkdownPdf(title: string, bodyHtml: string): Promise<void> {
  const doc = buildMarkdownHtml({ title, bodyHtml, source: '' });
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;';
  document.body.append(frame);

  await new Promise<void>((resolve) => {
    frame.onload = () => resolve();
    frame.srcdoc = doc;
  });

  try {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  } finally {
    // O diálogo de impressão pode segurar a janela; o quadro só sai depois dele.
    setTimeout(() => frame.remove(), 1500);
  }
}
