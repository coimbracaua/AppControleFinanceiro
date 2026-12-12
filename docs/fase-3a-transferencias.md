# Fase 3A — transferências entre contas

Implementação local em 06/12/2026, na branch de trabalho. Sem alterações em produção, commit, push ou deploy.

## Regras e interface

- Novo tipo Transferência no formulário existente. `account` identifica a origem e `destinationAccount` o destino. A operação é um único lançamento com valor positivo em centavos.
- Realizado: debita origem e credita destino uma vez. Previsto: modifica somente os saldos projetados. Confirmação, edição e exclusão recalculam ambas as contas.
- O saldo total, as receitas, as despesas e o resultado mensal não são alterados por transferências internas. Os totais mensais expõem transferências separadamente, sem somá-las ao resultado.
- Destino deve existir e ser diferente da origem. Transferências não recebem objetivo nem vínculo de recorrência. Valores e datas seguem o contrato existente.
- Reservas permanecem na conta original. Transferência realizada não pode reduzir seu saldo abaixo do reservado. Para movimentar esse dinheiro, o usuário precisa resgatar a reserva antes.
- Previsto pode indicar indisponibilidade: aviso identifica as contas com disponibilidade projetada negativa, mesmo quando o total geral é positivo. O aviso considera todos os previstos; não é um cálculo de insuficiência intradiária.
- Extrato e calendário mostram origem e destino; filtro por tipo inclui transferência. Contas referenciadas como origem ou destino não podem ser excluídas enquanto houver movimentos vinculados.
- CSV inclui destino, mas é apenas extrato; importação por planilha continua restrita a receitas/despesas. Backup JSON preserva integralmente as transferências.

## Verificação executada

- `npm test`: 117/117 testes passaram. Builds local e Vercel concluídos. `git diff --check` sem erros, além do aviso de normalização de quebra de linha do bundle.
- Testes novos: conservação do total, reservas, previstos sem financiar gastos realizados, confirmação/edição/exclusão, destino inexistente ou igual, IDs especiais, snapshot, calendário, backup e rejeição pela API antes de acessar o banco.
- Playwright no Worker local com SQLite em memória: origem R$1.000, destino R$100 e reserva R$300. Transferência realizada de R$800 rejeitada; R$200 aceita, resultando em R$800/R$300, total R$1.100 e receitas/despesas iguais a zero. Recarga preservou a operação única. Exclusão do destino foi bloqueada.
- Alterar para previsto de R$800 restaurou os saldos realizados R$1.000/R$100 e projetou R$200/R$900, com aviso de disponível −R$100 na origem. Reservas mantidas em R$300 na origem.
- Desktop 1280×900 e contas no mobile 390×844; sem overflow horizontal da página. Console sem erros na verificação final.
- Revisão independente Sentinel aprovada: 31 testes direcionados passaram, mais verificações de CSV protegido contra fórmula e exclusão da conta destino. Sugestão de texto para importação incorporada.

## Limitações e continuidade

Neon real, produção e APK físico não foram homologados. Não há execução bancária, importação automática ou taxas de transferência; eventuais tarifas devem ser registradas como despesa separada. Projeções do calendário permanecem consolidadas; a tela Contas mostra os saldos projetados por conta.

Esta revisão cobre a fase 3A e não substitui a auditoria final pendente da 2A. Próxima subfase sugerida: cartões e faturas, com regras para evitar contabilizar compra e pagamento como duas despesas. Memória externa não foi alterada.
