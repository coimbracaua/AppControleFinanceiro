# Fase 6 — UX/UI e experiência mobile

Implementação local em 08/12/2026. Product Refinement, preservando identidade verde, arquitetura, dados e fórmulas das fases anteriores. Navegação explicitamente aprovada pelo usuário.

## Escopo adotado

- Mobile abaixo de 1000px: Início, Calendário, Adicionar, Cartões e Mais. Mais expõe todos os módulos agrupados. Desktop a partir de1000px: menu lateral Principal, Planejamento, Análises e Sistema. Navegação mantém os mesmos identificadores de páginas; nenhuma função financeira foi removida.
- Visão geral prioriza indicadores e atalhos em vez do painel promocional. Compromissos previstos vencidos têm aviso textual; alertas de saldo negativo existentes continuam visíveis.
- Tema sistema/claro/escuro por tokens CSS, preservando paleta verde. Somente `theme` e `hiddenIndicators` são persistidos em `bolso-ui-preferences`, no armazenamento local. Dados financeiros, credenciais e respostas de API não são guardados por essa preferência. Indisponibilidade de armazenamento não bloqueia o app.
- Personalização permite ocultar indicadores da visão geral, mantendo pelo menos um. Não altera cálculos, dados ou alertas.
- Gráfico de seis meses ganha tabela de valores em controle expansível acessível ao toque/teclado. Barras continuam acompanhadas de legenda; nenhum cálculo novo.
- Carregamento mostra skeleton e `aria-busy`, sem exibir saldos zero fictícios. Falha e ausência de autenticação removem o skeleton e mantêm mensagem de recuperação.
- Confirmações de exclusão/cancelamento/restauração usam diálogo nativo rotulado, confirmação explícita e opção voltar/Escape. Fluxos que já tinham formulários de confirmação foram preservados.
- Link de pular conteúdo, foco visível, foco no título após navegar, diálogos rotulados, mensagem de erro focalizável, controles com44px, tabela com rolagem regional focalizável, modal limitado pela altura dinâmica da tela e campos em uma coluna no celular.
- Contraste textual melhorado em tokens secundários, cabeçalhos de tabela e tags. Preferência de movimento reduzido respeitada. Sem alegação de conformidade WCAG integral.

## Critérios e evidências

Módulos lidos: product-design, design-systems, design-qa, accessibility, responsive-design. Público: uso pessoal já definido pelo projeto. Hipótese: acesso direto aos módulos e visão geral financeira primeiro facilitam a localização das tarefas; não foram coletadas métricas de uso.

Baseline capturada pelo principal em390×844: seis itens pequenos na navegação e hero promocional acima dos KPIs. Arquivo `.playwright-mcp/fase6-antes-mobile.png`, reportado pelo principal; comparação visual final fica a cargo do principal.

Testes novos executam o script real em VM: navegação homologada, preferências sanitizadas sem finanças, armazenamento indisponível, temasistema, carregamento sem valores fictícios, personalização sem alterar indicadores restantes e confirmação por aceitar/cancelar/Escape. Testes existentes permanecem no escopo de regressão.

## Limitações e homologação

Homologação local com dados sintéticos em 09/12/2026, consolidada em 12/12/2026 na branch `feature/bolso-evolucao-financeira`.

- Em 320 × 740, as 14 telas exercitadas não apresentaram rolagem horizontal da página e a navegação transferiu o foco para o título. A verificação de largura usou acionamento programático dos módulos. Em 390 × 844, a captura clara confirmou os cinco acessos e a remoção do painel promocional. Em 1280 × 900, a captura escura mostrou o menu agrupado e os indicadores.
- Com o foco em Adicionar, Enter abriu o diálogo, Tab destacou o campo Tipo e Escape devolveu o foco à origem. Na exclusão, Voltar recebeu o foco inicial e Escape cancelou sem alterar a revisão 1.
- Os atalhos do Calendário em tema escuro passaram de 1,63:1 para 5,19:1. A regra corrigida foi aplicada na sessão do navegador e incorporada aos builds. Nenhum botão visível de #view na amostra escura das 14 telas ficou abaixo de 4,5:1. A medição clara estabilizada cobriu Início, Calendário, Mais e Cartões. Não constitui certificação WCAG.
- A captura após recarga em `.playwright-mcp/page-2026-12-09T04-48-01-937Z.yml` confirmou Escuro selecionado. O console após recarga não indicou erros. A revisão automática atingiu a cota durante a tentativa de repetir a captura escura em 390 px e conferir o modo Sistema no navegador. A imagem salva como dark-390 não comprova essa largura. O modo Sistema tem cobertura automatizada em VM.
- Suíte anterior de 220 testes aprovada antes do ajuste de contraste. Após a correção passaram 14 testes de interface e segurança, builds Worker e Vercel, sintaxe e verificação de diferenças. Revisão independente aprovada no escopo de navegação, preferências e confirmações, com 7 testes focados.

Na próxima verificação, abrir o build final em 390 px, conferir o Calendário escuro e alternar o tema do sistema com a preferência Sistema selecionada. Leitor de tela, teclado virtual físico, instalação/atualização PWA e APK Android físico permanecem sem homologação. Service worker, autenticação, backend, infraestrutura e regras financeiras foram preservados.

Sem commit, push, deploy, conexão paga, novos pacotes ou dados reais. Memória externa não alterada.
