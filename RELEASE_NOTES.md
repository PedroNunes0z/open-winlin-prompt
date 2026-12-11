**A linha clara ao lado do sumário, removida**

Versão de manutenção com a correção definitiva da divisão entre o sumário e o conteúdo renderizado na prévia Markdown.

### Prévia

- Havia uma linha clara e contínua no lado direito do sumário — principalmente visível no tema escuro — que não era a borda da coluna: o nome da classe do sumário colidia com uma utility do Tailwind de contorno, que desenhava um contorno de 1px sólido na cor do texto ao redor da coluna. A classe foi renomeada e a linha sumiu; resta apenas a borda fina padrão separando o fundo do sumário do conteúdo, igual às demais divisões da janela.

### Instaladores

- **Windows 10/11:** baixe o `.exe` (NSIS) ou o `.msi`. O instalador não é assinado; o SmartScreen pode pedir confirmação.
- **Linux:** baixe o `.deb` (Debian/Ubuntu) ou o `.AppImage`. O `.deb` depende do WebKitGTK.

O app é local, gratuito e open source. A IA é opcional e roda no Ollama em `127.0.0.1:11434`.

Site e documentação: https://pedronunes0z.github.io/open-winlin-prompt/
