**Anexos fora do workspace, backup rotativo, PDF copiável e IA em streaming**

Versão de fundo: mexe em onde os dados pesados ficam guardados e deixa várias partes do dia a dia mais leves.

### Anexos em arquivo, não dentro do workspace

- Imagens, PDFs, áudios e vídeos agora ficam em `anexos/` dentro da pasta do projeto, com nome, tipo, tamanho, hash e caminho no workspace. O `workspace.json` deixa de carregar dezenas de MB em base64 a cada gravação.
- Anexos antigos são migrados sozinhos na primeira abertura.
- A prévia, a miniatura e o download continuam lendo o arquivo do disco quando preciso, e o backup `.json` traz os anexos embutidos de novo.

### Chaves de API fora do workspace

- As chaves saem do `workspace.json` e vão para `secrets.json`, gravado pelo Rust com permissão só do dono no Linux.
- As chaves que já estavam salvas no workspace são movidas automaticamente.
- **Backup com as chaves** em Configurações: cifra as chaves com senha (PBKDF2 + AES-GCM) e pede a senha de novo ao restaurar.

### Backup automático rotativo

- Antes de sobrescrever, o app guarda `workspace.json.bak` e mais quatro versões (`.bak.2` a `.bak.5`), uma a cada cinco minutos.
- Se o arquivo principal não abrir, o app restaura o backup mais recente válido em vez de começar do zero.

### PDF copiável

- A prévia do PDF ganhou a camada de texto do pdf.js: dá para selecionar e copiar trechos da página, com o desenho intacto.

### IA local em streaming

- A continuação aparece enquanto o modelo escreve, com botão **Cancelar** para interromper.

### Busca no projeto

- **Ctrl+Shift+F** (ou a paleta de comandos) procura em todos os arquivos do projeto, mostra as ocorrências agrupadas por arquivo com a linha e o trecho, salta direto para a ocorrência e substitui tudo de uma vez.

### Desempenho

- A numeração de linhas só mede as linhas que mudaram, em vez de percorrer o arquivo inteiro a cada tecla.
- O tamanho do workspace mostrado na barra lateral é calculado na gravação, não a cada leitura.

### Instaladores

- **Windows 10/11:** baixe o `.exe` (NSIS) ou o `.msi`. O instalador não é assinado; o SmartScreen pode pedir confirmação.
- **Linux:** baixe o `.deb` (Debian/Ubuntu) ou o `.AppImage`. O `.deb` depende do WebKitGTK.

O app é local, gratuito e open source. A IA é opcional e roda no Ollama em `127.0.0.1:11434`.

Site e documentação: https://pedronunes0z.github.io/open-winlin-prompt/
