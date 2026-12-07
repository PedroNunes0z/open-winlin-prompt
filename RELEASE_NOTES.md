**Busca, anexos e ferramentas por formato**

Esta versão reúne o trabalho de edição do dia a dia: encontrar e trocar texto, trazer arquivos para perto do que você escreve, ler formatos de escritório sem sair da janela e conferir dados com mais cuidado.

### Busca no editor

- **Ctrl+F** abre a busca com contagem de ocorrências (`1/3`) e navegação entre elas.
- **Ctrl+H** acrescenta o campo de substituição, com **Substituir** (uma ocorrência) e **Tudo**.
- Opção de diferenciar maiúsculas de minúsculas, e **Esc** fecha o painel devolvendo o foco ao texto.
- **Ctrl+G** vai direto para uma linha; números fora do intervalo são ajustados para o começo ou o fim do arquivo.

### Anexos mais fáceis

- Arraste e solte arquivos na barra lateral ou na área de anexos, com o aviso "Solte para anexar" enquanto o arquivo está sobre a janela.
- **Ctrl+V** cola uma imagem da área de transferência direto no projeto.
- Cada anexo ganhou miniatura: imagem aparece em miniatura, e os outros formatos têm ícone e extensão.
- O cabeçalho da prévia mostra o tipo em português ("Documento do Word", "Planilha do Excel") em vez do identificador técnico.

### Prévia de formatos de escritório

- **DOCX** com títulos, negrito, listas e tabelas.
- **XLSX** com abas por planilha, cabeçalho fixo e rolagem.
- **EPUB** com título, autor, texto do capítulo e navegação com porcentagem lida.
- **ZIP** com pastas agrupadas, tamanho descompactado e contagem de arquivos.
- **PDF** renderizado página a página.

### Tabela CSV

- O separador é detectado sozinho (vírgula, ponto e vírgula ou tabulação).
- Ordene por qualquer coluna e filtre por texto em cada uma.
- Edite a célula na própria tabela; **Enter** confirma e **Esc** cancela.
- Exporte só o que está na tela ou o arquivo completo, mantendo o separador original.

### JSON, XML e YAML

- **Formatar** e **Minificar**, com proteção contra cliques rápidos que aplicariam um resultado antigo.
- Consultas com **JSONPath** (JSON e YAML) e **XPath** (XML), com mensagem clara quando a expressão está errada.
- Validação por **JSON Schema** e **XSD**, apontando o caminho do erro ou a linha do XML.

### Markdown

- Sumário lateral clicável, que acompanha os títulos do documento.
- Caixas de tarefa clicáveis: marcar na prévia grava `[x]` ou `[ ]` no texto.
- Diagramas **Mermaid** desenhados na prévia, com tema claro e escuro.
- Exportação para **HTML** (arquivo único, com o Markdown de origem embutido) e para **PDF** pela janela de impressão do sistema.

### Ajustes

- O sumário do Markdown aparece na divisão padrão da janela e só some em telas bem estreitas.
- A lista do ZIP não repete mais as pastas que já aparecem como cabeçalho.
- O arraste e solte nativo do Tauri foi desligado para o navegador interno receber os arquivos, e a política de segurança libera as prévias de EPUB e PDF.

Obrigado por usar o Open Winlin Prompt.
