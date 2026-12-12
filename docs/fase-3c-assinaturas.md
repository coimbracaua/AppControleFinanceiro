# Fase 3C — assinaturas

Implementação local em 07/12/2026, na branch `feature/bolso-evolucao-financeira`. Sem commit, push, deploy, contratação de serviço ou dados reais.

## Comportamento

- Cadastro de serviço mensal ou anual, valor por cobrança, conta, categoria, primeiro vencimento e quantidade explícita de 1 a 120 cobranças. Todas começam previstas, inclusive datas passadas.
- Agenda finita: não há geração em segundo plano ou renovação automática. A tela informa o último vencimento e alerta quando não há cobranças futuras. Para continuar, cadastre um novo período sem sobrepor o anterior.
- Datas reaproveitam `occurrenceDate` das recorrências: dia 31 é ajustado ao fim do mês curto e retomado nos meses seguintes; 29 de fevereiro anual é ajustado sem perder a âncora.
- Situações ativa, pausada e cancelada. Pausa/cancelamento suprimem somente previsões com vencimento a partir de hoje, preservando vencidas e realizadas. Cancelamento é definitivo no cadastro. Retomada recria somente datas a partir de hoje na agenda original; períodos passados durante a pausa não são cobrados retroativamente.
- Ações de pausa e cancelamento são somente controles locais. Não suspendem cobranças ou cancelam contratos no fornecedor.
- Edição de nome, categoria, conta e valor atualiza todas as cobranças ainda previstas, inclusive vencidas, preservando pagamentos realizados. Datas, frequência e quantidade permanecem fixas.
- Pagamento é registro manual de uma despesa realizada na conta cadastrada, com data efetiva não futura e proteção das reservas. Não existe integração com cartão ou prestador nesta subfase.
- Próxima cobrança mostra a pendência mais antiga, identificando vencimento atrasado. Histórico apresenta vencimentos, valores e datas efetivas de pagamento; cobranças suprimidas são contabilizadas separadamente.

## Indicadores

Somente cadastros ativos entram na estimativa de custo: total anual = soma dos valores mensais × 12 + soma dos valores anuais. Equivalente mensal = total anual ÷ 12, arredondado em centavos somente após a soma. Cadastros ativos com agenda esgotada continuam nesta estimativa de contrato, com aviso para renovar a agenda. Esses números não representam o valor efetivamente devido no mês nem movimentam saldos.

Cada cobrança usa uma única transação de despesa, portanto extrato, calendário, projeção e saldo utilizam o mesmo registro. Somente a confirmação de pagamento altera o saldo realizado.

## Modelo e integridade

`subscriptions` contém as definições e os índices suprimidos. Transações usam `subscriptionId`, `subscriptionIndex` e ID determinístico. Não são criadas séries paralelas em `recurrences`: apenas o cálculo de datas existente é reutilizado. A validação compartilhada com a API verifica IDs globais, conta, valores, datas, slots completos e únicos, vínculos e correspondência das cobranças previstas. Repetir criação, pagamento ou alteração de situação já aplicada não duplica registros.

Ações genéricas do extrato direcionam para Assinaturas; não editam nem excluem isoladamente cobranças. Conta vinculada permanece protegida contra exclusão. Backup JSON preserva a agenda e os vínculos; CSV continua um extrato, sem substituir o backup.

## Verificação

- 172/172 testes locais passaram (163 anteriores e 9 testes novos).
- Cenários novos: mês curto e dia 31, ano bissexto, frequência anual/mensal, custos equivalentes, pausa/retomada/cancelamento, idempotência, vencidos, preservação dos realizados, vínculo adulterado, IDs, conta e quantidade inválidos, datas futuras, saldo insuficiente, JSON, escape HTML, agenda esgotada e rejeição HTTP antes do armazenamento.
- Builds Worker e Vercel concluídos; `node --check dist/server/index.js` e `git diff --check` aprovados. Apenas aviso LF/CRLF do bundle gerado.
- Revisão independente aprovada: 19/19 testes focados e 18 combinações sintéticas adicionais, sem achados pendentes.
- Playwright em 07/12/2026, Worker loopback com SQLite em memória: cadastro mensal de R$19,99 com quatro cobranças, pagamento, pausa e retomada. Pausa preservou um realizado e suprimiu três previstos; retomada restaurou apenas os três previstos, sem duplicação. Recarga confirmou revisão 5, uma cobrança paga e três previstas (30/12, 30/01 e 28/02), estimativas R$19,99/mês e R$239,88/ano.
- Fluxo em desktop 1280×900 e consulta mobile 390×844; mobile sem overflow horizontal da página e console após recarga sem erros. Servidor sintético encerrado após a validação.

## Limitações

Não há edição da agenda original, exclusão de cobrança avulsa, reajuste histórico automático, cobrança por cartão, reativação de cancelado, integração bancária nem renovação silenciosa. Assinaturas pausadas/canceladas ainda podem ter cobranças vencidas legítimas. Nenhuma validação de produção, Neon real, PWA instalado ou aparelho físico foi executada. Memória externa não alterada.
