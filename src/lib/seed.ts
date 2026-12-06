import type { Note, Project, Workspace } from './types';
import { nowIso, uid } from './utils';

export const BOARD_COLUMNS = () => [
  { id: 'col_todo', name: 'A fazer' },
  { id: 'col_doing', name: 'Em andamento' },
  { id: 'col_done', name: 'Concluído' },
];

const GUIDE = `# Guia rápido de Markdown

Escreva aqui à esquerda e acompanhe a prova à direita. A prévia é instantânea — nada sai do seu computador.

## O que dá para fazer

- [x] Prévia fiel, linha por linha
- [x] Realce de sintaxe nos blocos de código
- [x] Tabelas, listas e citações
- [ ] Digite \`@\` para referenciar um arquivo ou anexo

### Tabela de atalhos

| Ação | Atalho |
| --- | --- |
| Novo arquivo | \`Ctrl+N\` |
| Salvar | \`Ctrl+S\` |
| Buscar | \`Ctrl+K\` |
| Sugestão da IA | \`Ctrl+Espaço\` |

### Código

\`\`\`ts
type Tom = 'direto' | 'didático' | 'formal';

export function abertura(tom: Tom, assunto: string): string {
  return tom === 'direto'
    ? \`Explique \${assunto} em cinco linhas.\`
    : \`Quero entender \${assunto} com calma, passo a passo.\`;
}
\`\`\`

> **Dica:** selecione um trecho e use *Reduzir*, *Aumentar* ou *Corrigir gramática* com a IA local.

Fórmula inline: $E = mc^2$. Em bloco:

$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$
`;

const REFERENCE = `# Análise de contexto

Leia o arquivo @contexto.txt e responda às perguntas abaixo.

1. Quais são os pontos principais?
2. Que recomendações você faria?

## Instruções

- Seja objetivo e use tópicos.
- Cite trechos do anexo quando for relevante.
- Responda em português do Brasil.
`;

function seedProject(): Project {
  const promptGuide = {
    id: uid('doc'),
    name: 'Guia de markdown.md',
    content: GUIDE,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  const promptReference = {
    id: uid('doc'),
    name: 'Análise de contexto.md',
    content: REFERENCE,
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  const note: Note = {
    id: uid('note'),
    text: 'Ideias para a próxima semana\n\n- Organizar os arquivos por cliente\n- Testar o modelo com textos longos\n- Exportar o workspace como backup',
    paper: 'cream',
    remindAt: '',
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };

  return {
    id: uid('proj'),
    name: 'Meu primeiro projeto',
    createdAt: nowIso(),
    folder: '',
    storagePath: '',
    files: [],
    prompts: [promptGuide, promptReference],
    attachments: [
      {
        id: uid('att'),
        name: 'contexto.txt',
        mime: 'text/plain',
        size: 138,
        binary: false,
        data:
          'Contexto de exemplo: este projeto reúne arquivos de texto reutilizáveis, com anexos e referências, em um único espaço rápido e organizado.',
        createdAt: nowIso(),
      },
    ],
    apis: [
      {
        id: uid('api'),
        provider: 'Exemplo de API',
        siteUrl: 'https://exemplo.com',
        baseUrl: 'https://api.exemplo.com/v1',
        apiKey: '',
        modelIds: 'modelo-exemplo',
        createdAt: nowIso(),
      },
    ],
    ides: [
      {
        id: uid('ide'),
        name: 'Exemplo de IDE',
        siteUrl: 'https://exemplo.com/ide',
        description: 'Edite ou exclua este item para organizar suas ferramentas.',
        createdAt: nowIso(),
      },
    ],
    websites: [
      {
        id: uid('web'),
        name: 'Exemplo de site',
        siteUrl: 'https://exemplo.com',
        description: 'Reúna aqui a documentação que você abre todos os dias.',
        createdAt: nowIso(),
      },
    ],
    board: { columns: BOARD_COLUMNS() },
    tasks: [
      {
        id: uid('task'),
        title: 'Revisar o texto do cliente',
        detail: 'Conferir tom de voz e remover repetições.',
        color: 'yellow',
        columnId: 'col_todo',
        createdAt: nowIso(),
      },
      {
        id: uid('task'),
        title: 'Testar as sugestões da IA local',
        detail: 'Escrever um parágrafo e pedir continuação com Ctrl+Espaço.',
        color: 'sky',
        columnId: 'col_doing',
        createdAt: nowIso(),
      },
      {
        id: uid('task'),
        title: 'Criar o primeiro projeto',
        detail: '',
        color: 'mint',
        columnId: 'col_done',
        createdAt: nowIso(),
      },
    ],
    notes: [note],
    activeNoteId: note.id,
  };
}

export function createSeedWorkspace(): Workspace {
  const project = seedProject();
  return {
    version: 2,
    theme: 'light',
    accent: 'verde',
    ai: { enabled: false, when: 'pause', size: 'auto', model: 'qwen2.5-coder:1.5b' },
    activeProjectId: project.id,
    activePromptId: project.prompts[0].id,
    openTabs: project.prompts.map((p) => p.id),
    projects: [project],
    backup: { lastAt: '', fileName: '' },
  };
}
