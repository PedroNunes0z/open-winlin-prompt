**Correções na prévia de anexos, nos links da biblioteca e na seleção de texto**

Versão de manutenção: conserta o que não abria e reorganiza os controles que aparecem sobre o texto.

### Anexos

- **Imagem, PDF, áudio e vídeo voltam a aparecer.** O conteúdo guardado em base64 podia chegar com o prefixo de data URL ou quebrado em linhas (anexos antigos e arquivos lidos do disco); na hora de decodificar isso falhava e a prévia mostrava "Pré-visualização não disponível para este formato". Agora o texto é limpo antes de decodificar, o que vale também para DOCX, XLSX, EPUB e ZIP.
- A miniatura da barra lateral e o download usam o mesmo tratamento, sem endereço inválido.
- Quando nada pode ser desenhado, o aviso fala do arquivo (imagem, áudio ou vídeo) em vez de culpar o formato.

### Biblioteca

- **Clicar em um site, IDE ou API abre o navegador do sistema.** A permissão de abrir endereços estava sem escopo, então o Tauri recusava todos os links.
- Endereços salvos sem `https://` são completados automaticamente, e um link que não abre agora mostra um aviso em vez de não fazer nada.
- **Abrir no sistema** (anexos) e os botões de pasta passam pelo Rust, sem depender do escopo de caminhos.

### Seleção no editor

- A barra de **Reduzir / Aumentar / Gramática** aparece junto da seleção, não mais presa no rodapé do editor: fica logo abaixo do fim do trecho, sobe quando não há espaço e acompanha a rolagem.
- Saiu a contagem de palavras, e o botão "Corrigir gramática" virou **Gramática**.
- A barra só aparece com a **IA local ativa**.

### Interface

- **Ponteiro de mão** em tudo que é clicável: botões, opções de menu, links e caixas de tarefa.
- **A versão para navegador foi removida.** O aplicativo é só para desktop (Windows e Linux); o workspace e as palavras frequentes ficam em arquivo, com a IA local pelo Rust.

### Instaladores

- **Windows 10/11:** baixe o `.exe` (NSIS) ou o `.msi`. O instalador não é assinado; o SmartScreen pode pedir confirmação.
- **Linux:** baixe o `.deb` (Debian/Ubuntu) ou o `.AppImage`. O `.deb` depende do WebKitGTK.

O app é local, gratuito e open source. A IA é opcional e roda no Ollama em `127.0.0.1:11434`.

Site e documentação: https://pedronunes0z.github.io/open-winlin-prompt/
