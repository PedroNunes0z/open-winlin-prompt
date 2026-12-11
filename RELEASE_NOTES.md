**Atalhos de edição, busca com destaque e descoberta mais viva**

Esta versão soma os atalhos que faltavam no editor, arruma o destaque da busca e dá sinal de vida à aba Descobrir enquanto o índice carrega.

### Atalhos do editor

- **Alt+Shift+F** formata o documento inteiro conforme a linguagem: Markdown (títulos, listas, citações e linhas em branco, sem tocar nas cercas de código), JSON, XML e YAML. Com a sintaxe inválida, nada é alterado.
- **Alt+Shift+↑/↓** duplica a linha atual — ou as linhas selecionadas — para cima ou para baixo, com o cursor acompanhando a cópia.
- **Alt+↑/↓** troca a linha atual (ou o bloco selecionado) com a de cima ou a de baixo.
- As operações entram no desfazer do editor (`Ctrl+Z`).

### Busca e autocompletar

- **Ctrl+F** agora abre o painel já com a linha de substituição: **Substituir** troca a ocorrência atual e **Tudo** substitui todas (`Ctrl+H` continua focando direto no campo de substituição).
- A ocorrência atual aparece em amarelo forte e as demais em amarelo claro, mesmo com o foco no campo de busca — o destaque não depende mais da seleção do texto.
- Com uma sugestão aberta (palavras frequentes ou referências `@`), **↑** e **↓** navegam entre os itens e **Tab**/**Enter** aceita o selecionado.

### Descobrir e prévias

- A aba **Descobrir** ganhou animação de carregamento: spinner na aba e no título, cartões-fantasma pulsando enquanto o índice do skills.sh responde e aviso ao atualizar a lista.
- A divisão entre o sumário e o conteúdo renderizado na prévia Markdown ficou com traço mais forte e fundo sólido, separando os dois lados com clareza nos temas claro e escuro.

### Instaladores

- **Windows 10/11:** baixe o `.exe` (NSIS) ou o `.msi`. O instalador não é assinado; o SmartScreen pode pedir confirmação.
- **Linux:** baixe o `.deb` (Debian/Ubuntu) ou o `.AppImage`. O `.deb` depende do WebKitGTK.

O app é local, gratuito e open source. A IA é opcional e roda no Ollama em `127.0.0.1:11434`.

Site e documentação: https://pedronunes0z.github.io/open-winlin-prompt/
