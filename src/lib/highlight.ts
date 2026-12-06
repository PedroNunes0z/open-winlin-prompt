import hljs from 'highlight.js/lib/core';
import type { LanguageFn } from 'highlight.js';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import python from 'highlight.js/lib/languages/python';
import xml from 'highlight.js/lib/languages/xml';
import css from 'highlight.js/lib/languages/css';
import json from 'highlight.js/lib/languages/json';
import bash from 'highlight.js/lib/languages/bash';
import powershell from 'highlight.js/lib/languages/powershell';
import sql from 'highlight.js/lib/languages/sql';
import yaml from 'highlight.js/lib/languages/yaml';
import markdown from 'highlight.js/lib/languages/markdown';
import csharp from 'highlight.js/lib/languages/csharp';
import java from 'highlight.js/lib/languages/java';
import go from 'highlight.js/lib/languages/go';
import rust from 'highlight.js/lib/languages/rust';
import diff from 'highlight.js/lib/languages/diff';
import ini from 'highlight.js/lib/languages/ini';

const LANGUAGES: Record<string, LanguageFn> = {
  javascript,
  js: javascript,
  typescript,
  ts: typescript,
  python,
  py: python,
  html: xml,
  xml,
  css,
  json,
  bash,
  sh: bash,
  shell: bash,
  powershell,
  ps1: powershell,
  sql,
  yaml,
  yml: yaml,
  markdown,
  md: markdown,
  csharp,
  cs: csharp,
  java,
  go,
  rust,
  rs: rust,
  diff,
  ini,
  toml: ini,
};

for (const [name, language] of Object.entries(LANGUAGES)) {
  hljs.registerLanguage(name, language);
}

export { hljs };

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char,
  );
}

/** Realce de sintaxe em HTML, com escape garantido quando a linguagem falha. */
export function highlightCode(code: string, language: string): string {
  if (!code) return '';
  const target = language && hljs.getLanguage(language) ? language : 'plaintext';
  try {
    return hljs.highlight(code, { language: target, ignoreIllegals: true }).value;
  } catch {
    return escapeHtml(code);
  }
}
