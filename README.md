<p align="center">
  <img src="docs/assets/mark.svg" alt="Open Winlin Prompt" width="96" height="96">
</p>

<h1 align="center">Open Winlin Prompt</h1>

<p align="center">
  Editor local de arquivos de texto — Markdown, TXT, CSV, JSON, XML e YAML<br>
  com prévia por formato, validação, biblioteca de APIs/IDEs/sites e sugestões<br>
  <b>100% offline</b> (Ollama), em uma interface Svelte 5 com núcleo em Rust.
</p>

<p align="center">
  <a href="https://github.com/PedroNunes0z/open-winlin-prompt/releases/latest"><img src="https://img.shields.io/github/v/release/PedroNunes0z/open-winlin-prompt?style=flat-square&label=release" alt="Release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-2ea44f?style=flat-square" alt="Licença MIT"></a>
  <img src="https://img.shields.io/badge/Tauri-v2-24C8DB?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2">
  <img src="https://img.shields.io/badge/Svelte-5-FF3E00?style=flat-square&logo=svelte&logoColor=white" alt="Svelte 5">
  <img src="https://img.shields.io/badge/Rust-000?style=flat-square&logo=rust&logoColor=white" alt="Rust">
  <img src="https://img.shields.io/badge/Windows%20%7C%20Linux-0078D4?style=flat-square" alt="Windows e Linux">
  <img src="https://img.shields.io/badge/100%25%20local-2ea44f?style=flat-square" alt="100% local">
</p>

---

## Sobre

O **Open Winlin Prompt** é um aplicativo de desktop para criar, organizar e revisar arquivos de texto. Cada arquivo pode ser `.md`, `.txt`, `.csv`, `.json`, `.xml` ou `.yaml`, e o editor adapta a visualização ao formato. Ele roda em **Tauri v2**: a interface é web (Svelte 5 + TypeScript) e o que precisa do sistema — gravar arquivos, abrir diálogos, chamar o Ollama — é feito em **Rust**, direto na máquina.

O aplicativo é só para **desktop (Windows e Linux)**.

**Por que Tauri:** o aplicativo usa a WebView do sistema (WebView2 no Windows, WebKitGTK no Linux) em vez de embutir um navegador inteiro. O binário fica pequeno e o consumo de memória é baixo, sem abrir mão de uma interface moderna.

> O backup em nuvem foi removido. Agora o backup é um **`.json` local**, além do arquivo do workspace; Backups antigos continuam sendo importados.

## Recursos

- **Arquivos de texto** — `.md`, `.txt`, `.csv`, `.json`, `.xml` e `.yaml`, com numeração de linhas e prévia lado a lado;
- **Prévia por formato** — Markdown renderizado (GFM, tabelas, tarefas, realce e KaTeX); CSV em tabela com ordenação, filtro, edição de células e exportação da visão; JSON/XML/YAML com validação de sintaxe, realce, árvore recolhível, formatar/minificar, consultas (JSONPath/XPath) e validação por JSON Schema ou XSD; TXT sem validação;
- **Markdown completo** — sumário lateral clicável, tarefas que gravam `[x]`/`[ ]` no documento, diagramas Mermaid e exportação para HTML ou PDF;
- **Barra de formatação** — negrito, itálico, títulos (H1–H3), código (inline e em bloco), link, lista e citação nos arquivos Markdown, com atalhos; o botão acende no formato em que o cursor está e clicar de novo desfaz;
- **Projetos e arquivos** — árvore por projeto, abas de trabalho, renomear, excluir e buscar;
- **Anexos** — texto, imagem, PDF, áudio e vídeo (até 50 MB), além de DOCX, XLSX, EPUB e ZIP numa prévia legível; arraste, solte ou cole arquivos, com miniatura na barra lateral, e referencie por `@`;
- **Busca e atalhos** — localizar e substituir (`Ctrl+F` / `Ctrl+H`, o painel já abre com a linha de substituição, a ocorrência atual em amarelo forte e as demais em amarelo claro) com contagem de ocorrências e diferença entre maiúsculas, ir para uma linha (`Ctrl+G`), formatar o documento (`Alt+Shift+F`, Markdown/JSON/XML/YAML) e duplicar/mover linhas (`Alt+Shift+↑↓` / `Alt+↑↓`);
- **Biblioteca** — APIs (com provedor, URL, chave local e modelos), IDEs e sites, com escolha rápida do tipo no `+` da seção; os links abrem no navegador do sistema;
- **Quadro de tarefas** — post-its arrastáveis entre *A fazer*, *Em andamento* e *Concluído*;
- **Notas e lembretes** — folhas pautadas com cor de papel e data/hora de lembrete;
- **Sugestões de palavras** — o editor aprende as palavras mais usadas em `word-frequency.json` e completa o que você está digitando; `↑`/`↓` navegam entre as sugestões (palavras e referências `@`), `Tab` aceita, `Esc` fecha;
- **Arquivos por projeto** — no desktop, cada projeto ganha uma pasta em `projects/` com os arquivos de texto, notas em Markdown, `projeto.json` e versões anteriores em `historico/`;
- **IA local opcional** — sugestões de continuação (`Ctrl+Espaço`), além de *Reduzir*, *Aumentar* e *Gramática* sobre o texto selecionado, com a barra aparecendo junto da seleção;
- **Skills do `.agents`** — gerencia as skills de `~/.agents/skills`: adiciona por `.md`, pasta ou `.zip`, abre o `SKILL.md`, mostra a pasta e remove; e descobre novas no índice do skills.sh (em alta, busca, ver o prompt e instalar pelo `npx skills`, com aviso e instalação do Node.js quando falta);
- **Temas claro e escuro** com seis cores de destaque, sem glassmorphism (funciona bem também em WebKitGTK/Wayland);
- **Layout responsivo** — barra de título, de formatação e painéis se ajustam a janelas estreitas;
- **Workspace salvo automaticamente** em arquivo no desktop, com exportar/restaurar em `.json`.

## Tecnologias

| Camada | O que é usado |
| --- | --- |
| Shell nativo | [Tauri v2](https://v2.tauri.app/) (WebView2 / WebKitGTK) |
| Lógica de sistema | Rust (`src-tauri/src/lib.rs`) — arquivos, diálogos, Ollama |
| Interface | Svelte 5 (runes) + TypeScript |
| Estilo | Tailwind CSS v4 com tokens no padrão shadcn (CSS variables) e primitivas próprias em `src/lib/components/ui` |
| Markdown | `marked`, `highlight.js`, `katex`, `dompurify` |
| Formatos | `papaparse` (CSV), `fast-xml-parser` (XML), `js-yaml` (YAML), `jsonc-parser` (JSON), `ajv` (JSON Schema), `libxml2-wasm` (XSD) |
| Anexos e exportação | `mammoth` (DOCX), `@e965/xlsx` (XLSX), `epubjs` (EPUB), `jszip` (ZIP), `pdfjs-dist` (PDF), `mermaid` (diagramas) |
| IA local | [Ollama](https://ollama.com/) — modelo padrão `qwen2.5-coder:1.5b` |

## Desenvolvimento

Requer Node.js 20+.

```bash
npm install
npm run check        # svelte-check (tipos e acessibilidade)
npm run build        # gera dist/
```

Os comandos do Vite (`npm run dev`, `npm run preview`) servem só para inspecionar a interface: sem o shell do Tauri não há acesso ao sistema, e o aplicativo não funciona no navegador.

## Rodando como aplicativo (desktop)

Requisitos:

1. **Node.js 20+** e **Rust estável** (1.77+);
2. **Windows:** WebView2 (já vem no Windows 10/11) e *Build Tools* do Visual Studio (C++);
3. **Linux:** `libwebkit2gtk-4.1-dev`, `libappindicator3-dev`, `librsvg2-dev`, `patchelf` e o *build-essential*.

```bash
npm install
npm run tauri:dev     # abre a janela do app com recarregamento
npm run tauri:build   # gera instaladores em src-tauri/target/release/bundle
```

O build produz `.msi`/`.exe` (NSIS) no Windows e `.deb`/`.AppImage` no Linux. Os ícones são gerados por `npm run icons` (`scripts/make-icons.mjs`), sem dependências externas.

## Como usar

| Atalho | Ação |
| --- | --- |
| `Ctrl+N` | Novo arquivo |
| `Ctrl+Shift+N` | Novo projeto |
| `Ctrl+K` | Buscar arquivos, anexos, biblioteca e ações |
| `Ctrl+F` / `Ctrl+H` | Localizar / localizar e substituir |
| `Ctrl+Shift+F` | Buscar (e substituir) em todos os arquivos do projeto |
| `Ctrl+G` | Ir para uma linha |
| `Alt+Shift+F` | Formatar o documento (Markdown, JSON, XML e YAML) |
| `Alt+Shift+↑` / `Alt+Shift+↓` | Duplicar a linha atual (ou o texto selecionado) para cima/baixo |
| `Alt+↑` / `Alt+↓` | Mover a linha atual (ou o texto selecionado) para cima/baixo |
| `↑` / `↓` com sugestão aberta | Navegar entre as sugestões de palavra e de `@referência` |
| `Ctrl+S` | Salvar o workspace agora |
| `Ctrl+Z` / `Ctrl+Shift+Z` / `Ctrl+Y` | Desfazer / refazer a edição |
| `Ctrl+B` / `Ctrl+I` | Negrito / itálico (Markdown) |
| `Ctrl+Shift+C` | Copiar o conteúdo do arquivo |
| `Ctrl+Espaço` | Pedir sugestão à IA local |
| `Tab` / `Esc` | Aceitar / fechar sugestão de palavra ou IA |
| `@` | Referenciar arquivo ou anexo |

- Selecione um trecho no editor para usar **Reduzir**, **Aumentar** ou **Corrigir gramática**.
- **Configurações** (engrenagem) reúnem tema, cor de destaque, IA local e backup.
- A barra de título é própria (`data-tauri-drag-region`), com minimizar, maximizar e fechar.

## IA local (Ollama)

1. Instale o [Ollama](https://ollama.com/download);
2. Baixe o modelo: `ollama pull qwen2.5-coder:1.5b`;
3. Em **Configurações → Sugestões com IA**, ligue as sugestões e escolha o modelo.

No desktop, a conversa com o Ollama passa pelo Rust (`ai_status` e `ai_generate`), então não há CORS nem configuração de `OLLAMA_ORIGINS`. Nada do seu texto sai da máquina.

## Onde ficam os dados

No desktop, o workspace é gravado de forma atômica em `workspace.json` dentro da pasta de dados do aplicativo:

- **Windows:** `%APPDATA%\com.pedronunes.openwinlinprompt\workspace.json`
- **Linux:** `~/.local/share/com.pedronunes.openwinlinprompt/workspace.json`

Na mesma pasta ficam `word-frequency.json` (palavras aprendidas), `secrets.json` (chaves de API, fora do workspace) e `projects/`, com uma pasta por projeto:

```text
projects/Meu-projeto-1a2b3c4d/
├── prompts/*.{md,txt,csv,json,xml,yaml}
├── notas/*.md
├── anexos/<id>.<ext>          # imagens, PDFs, áudio, vídeo…
├── historico/<arquivo>-<id>/<data>.<ext>
├── projeto.json
└── LEIA-ME.txt
```

Os backups do workspace ficam ao lado dele (`workspace.json.bak` e `.bak.2` até `.bak.5`, um a cada cinco minutos); se o arquivo principal não abrir, o app restaura o backup mais recente válido.

Os anexos moram em arquivo, não dentro do `workspace.json`: o workspace guarda só nome, tipo, tamanho, hash e o caminho do anexo. O backup em `.json` traz os anexos embutidos de novo, e **Backup com as chaves** cifra as chaves de API com uma senha.

O botão **Pasta do projeto** (barra lateral) abre a pasta do projeto ativo; **Pasta de dados** abre a raiz.

## Estrutura do projeto

```
open-winlin-prompt/
├── index.html                      # entrada do Vite
├── src/
│   ├── main.ts                     # monta o Svelte
│   ├── app.css                     # tokens, base e estilos da prévia
│   ├── App.svelte                  # layout, atalhos e avisos
│   └── lib/
│       ├── workspace.svelte.ts     # estado reativo + persistência
│       ├── wordbook.svelte.ts      # palavras frequentes e sugestões
│       ├── native.ts               # ponte com o Tauri (comandos do Rust)
│       ├── markdown.ts             # GFM, realce, KaTeX e sanitização
│       ├── formats.ts              # tipos de arquivo, validação e parsers
│       ├── highlight.ts            # instância compartilhada do highlight.js
│       ├── normalize.ts            # importa backups novos e antigos
│       ├── editor.svelte.ts        # comandos de formatação
│       ├── ai-state.svelte.ts      # status do Ollama
│       └── components/             # TitleBar, Sidebar, EditorPane, PreviewPane, BoardView, NotesView…
│           └── ui/                 # Button, Dialog, Sheet, Switch, Segmented
├── src-tauri/
│   ├── Cargo.toml
│   ├── tauri.conf.json             # janela sem decoração, CSP, bundle
│   ├── capabilities/default.json   # permissões (janela, diálogo, opener)
│   ├── icons/                      # gerados por npm run icons
│   └── src/
│       ├── main.rs
│       └── lib.rs                  # comandos: workspace, arquivos e Ollama
├── scripts/make-icons.mjs
└── docs/                           # site de apresentação (GitHub Pages) e marca do projeto
```

## Decisões de interface (Windows + Linux)

- **Sem glassmorphism:** superfícies sólidas e transparências simples; nada de `backdrop-filter` em série, que derruba o FPS no WebKitGTK em Wayland/NVIDIA.
- **Cara de aplicativo, não de página:** `user-select: none` em botões e menus, ícones e links sem arrasto, seleção de texto apenas em campos; o menu de contexto padrão é bloqueado fora de inputs/textarea/editáveis.
- **Barra de título customizada** com `data-tauri-drag-region` em uma camada de arraste atrás dos controles, para nenhum botão roubar o clique.
- **Movimento discreto:** uma transição curta na abertura e nos painéis, respeitando `prefers-reduced-motion`.

## Site e documentos

- **Site de apresentação:** https://pedronunes0z.github.io/open-winlin-prompt/ (pasta [`docs/`](docs))
- **Privacidade:** https://pedronunes0z.github.io/open-winlin-prompt/privacidade.html
- **Termos:** https://pedronunes0z.github.io/open-winlin-prompt/termos.html

## Licença

Distribuído sob a licença **MIT** — veja [LICENSE](LICENSE).

Feito por [Pedro Nunes](https://github.com/PedroNunes0z).
