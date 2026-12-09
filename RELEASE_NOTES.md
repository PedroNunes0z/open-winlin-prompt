**Correção na tela de Skills: acentos e espaçamento**

Versão de manutenção da tela de Skills.

### Caracteres

- Textos com acento (`é`, `í`, `º`, `…`) apareciam corrompidos (`Ã©`, `Ã­`, `â€¦`) na tela de Skills. Foram corrigidos, e o restante do projeto foi conferido para o mesmo problema.

### Descobrir

- "Em alta" agora é uma faixa horizontal de cartas curtas, em vez de repetir a mesma lista que aparece logo abaixo em "Todas as skills".
- Espaçamentos unificados entre as seções, campos com a mesma altura e melhor quebra de linha em janelas estreitas.

### Prévia da skill

- O `SKILL.md` abre renderizado como Markdown (títulos, listas, tabelas e blocos de código), no mesmo estilo da prévia de arquivos do app, em vez de texto bruto.

### Instaladores

- **Windows 10/11:** baixe o `.exe` (NSIS) ou o `.msi`. O instalador não é assinado; o SmartScreen pode pedir confirmação.
- **Linux:** baixe o `.deb` (Debian/Ubuntu) ou o `.AppImage`. O `.deb` depende do WebKitGTK.

O app é local, gratuito e open source. A IA é opcional e roda no Ollama em `127.0.0.1:11434`.

Site e documentação: https://pedronunes0z.github.io/open-winlin-prompt/
