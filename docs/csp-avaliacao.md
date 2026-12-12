# Avaliação da CSP do Bolso

## Onde a página depende de conteúdo embutido

O cabeçalho em `vercel.json` mantém `'self'` e `'unsafe-inline'` em
`script-src` e `style-src`. Nenhuma diretiva mudou nesta entrega.

| Origem | Dependência e efeito de retirar a permissão hoje |
| --- | --- |
| `app.html` | O bloco `<script>` inicializa a interface, registra eventos e carrega os dados. Bloqueá-lo impede a inicialização. O bloco `<style>` define temas, layout e responsividade. |
| `scripts/build-spreadsheet.mjs` | Insere pacotes locais do esbuild no marcador `spreadsheet-module` como scripts embutidos. O navegador aplica a política de scripts embutidos mesmo quando as dependências vêm do npm. |
| `scripts/vercel-login.mjs` | `withVercelLogin` insere `showLogin`, o desbloqueio, o tratamento de erro e a saída no script principal. Acrescenta `accessStyle` ao bloco CSS. Sem o script, a página fica bloqueada. Sem o CSS, perde inclusive a ocultação visual do painel. A autorização de dados deve continuar no servidor. |
| Atributos de estilo | Há nove ocorrências literais de `style="` em `app.html`, incluindo progresso de reservas, barras dos gráficos, espaçamento, tipografia e link de saída. Outros estilos vêm de templates empacotados, instalação do PWA e download no build da Vercel. |

Na verificação local de `public/index.html`, após `npm run build:vercel`, contei
17 blocos de script embutidos, um bloco de CSS e 20 ocorrências literais de
`style="`. São contagens no código gerado, que inclui templates, e não no DOM
de uma tela. O arquivo local `/install-*.js` já usa `src`. Eventos atribuídos por
JavaScript como `form.onsubmit` dependem da execução do pacote. Não encontrei
atributos HTML de evento como `onclick="…"` que exigissem exceções próprias.

## Caminhos para uma política mais restrita

1. **Arquivos locais externos, opção recomendada para o site estático.**
   Gerar JS e CSS versionados depois de aplicar as transformações de login e
   PWA. Preservar a ordem de execução e as dependências globais. Migrar estilos
   fixos para classes e dimensões variáveis para propriedades CSS específicas
   atribuídas pelo DOM. Testar o carregamento com cache antigo do PWA, pois
   HTML e pacotes de versões diferentes podem impedir o acesso.
2. **Hashes por build.** Calcular SHA-256 sobre os bytes finais de cada bloco e
   publicar os hashes no cabeçalho junto com o HTML. Mudanças de minificação
   ou espaços invalidam hashes. Muitos blocos aumentam o cabeçalho. Hashes de
   blocos não liberam os atributos de estilo dinâmicos.
3. **Nonce por resposta.** Gerar um valor imprevisível por resposta e incluí-lo
   no cabeçalho e nos elementos autorizados. Exige geração dinâmica e controle
   do cache. Um nonce fixo no build seria reutilizável e inadequado. Atributos
   de estilo ainda precisam ser migrados.

Antes de aplicar a restrição, testar uma política candidata em
`Content-Security-Policy-Report-Only` na prévia isolada. Conferir as violações
sem registrar credenciais, URLs com dados privados ou conteúdo financeiro.
Validar cadastro, login, erros, saída, carregamento, diálogos, gráficos,
tooltips, importação e instalação do PWA nos dois temas. Remover a permissão
de cada diretiva separadamente após corrigir as violações.

Referências técnicas na MDN sobre [CSP, hashes e nonces](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CSP)
e [estilos e atributos em style-src](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/style-src).
