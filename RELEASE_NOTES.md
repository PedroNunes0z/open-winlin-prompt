**Tela de Skills: instalar, descobrir e organizar as skills do `.agents`**

Uma tela nova para cuidar das suas skills sem sair do app.

### Suas skills instaladas

- A tela lista o que está em `~/.agents/skills` — a mesma pasta que o `npx skills add -g` usa: nome, descrição do `SKILL.md`, origem (quando o lock do CLI registra), número de arquivos e data.
- **Adicionar skill** por arquivo `.md`, por pasta com `SKILL.md` (uma ou várias skills de uma vez) ou por `.zip`, que é descompactado e gravado dentro da pasta da skill.
- Cada skill abre o `SKILL.md` numa prévia, mostra a pasta no explorador ou pode ser removida.

### Descobrir skills novas

- **Em alta:** as mais instaladas do índice, juntando termos populares e sem repetir a mesma skill.
- **Todas as skills:** a lista completa com campo de filtro.
- **Pesquisar:** busca no índice do skills.sh, a mesma fonte que o `npx skills find` consulta.
- **Ver o prompt** mostra o conteúdo de uma skill sem instalar (`npx skills use`); **Instalar** roda `npx skills add … -g -y`.

### Node.js

- Se o Node não estiver instalado, a tela avisa e oferece instalá-lo: com a sua confirmação, roda `winget install OpenJS.NodeJS.LTS` (no Linux, indica o gerenciador da distribuição).

### Instaladores

- **Windows 10/11:** baixe o `.exe` (NSIS) ou o `.msi`. O instalador não é assinado; o SmartScreen pode pedir confirmação.
- **Linux:** baixe o `.deb` (Debian/Ubuntu) ou o `.AppImage`. O `.deb` depende do WebKitGTK.

O app é local, gratuito e open source. A IA é opcional e roda no Ollama em `127.0.0.1:11434`.

Site e documentação: https://pedronunes0z.github.io/open-winlin-prompt/
