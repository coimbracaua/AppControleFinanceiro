# Fase 3D — dívidas e acompanhamento da quitação

Implementação local em 07/12/2026 na branch `feature/bolso-evolucao-financeira`. Sem commit, push, deploy, dados reais ou mudanças de infraestrutura.

## Escopo e regras

Acesso por **Calendário → Dívidas e parcelas**. Cadastro manual de descrição, credor, conta, categoria, principal ainda devido, encargos totais contratados em reais, primeiro vencimento e 1–120 parcelas mensais. O principal cadastrado é o saldo do contrato que ainda deve ser acompanhado, não o valor histórico de um empréstimo parcialmente pago. Pagamentos anteriores não são importados automaticamente.

Total contratado = principal cadastrado + encargos informados. Parcelas dividem esse total em centavos inteiros, com sobras nas primeiras parcelas. Vencimentos mantêm o dia original, ajustando meses curtos para o último dia e retornando ao dia original nos seguintes. A prévia mostra total e parcelas antes de salvar. Não calculamos taxa, SAC, Price, multas nem juros futuros automaticamente.

O cadastro gera apenas despesas previstas; não registra entrada de empréstimo nem altera o saldo realizado. O usuário deve cadastrar somente compromissos que ainda não estejam em faturas, compras ou outros lançamentos. Essa verificação entre descrições não é automática. Cada confirmação de pagamento realiza a própria parcela, sem criar segunda despesa. Pagamento é integral; a data realizada não pode ser futura. A proteção das reservas e do saldo disponível continua compartilhada com os demais módulos.

Saldo devedor = soma das parcelas pendentes. Progresso = valor pago / total contratado × 100. Vencidos permanecem pendentes até confirmação. Dívida sem pagamentos pode ser editada ou excluída com todas as suas previsões; após qualquer pagamento, cadastro e histórico ficam protegidos. Ações genéricas do extrato levam à tela de dívidas e não alteram ou excluem a parcela avulsa. Conta vinculada não pode ser excluída.

## Simulação

A simulação usa as primeiras N parcelas ainda pendentes, ordenadas pelo índice/vencimento. Desembolso hipotético = soma selecionada − desconto total informado. Saldo devedor restante = pendências − soma selecionada. Disponível após a hipótese = saldo realizado da conta − reservas dessa conta − desembolso. Não considera outras contas, entradas futuras nem outros pagamentos futuros; indica insuficiência quando negativo.

O desconto deve ser confirmado pelo credor. Não é uma proposta bancária, cálculo de desconto legal ou promessa de economia. A simulação não altera o estado, a revisão, as datas, os saldos ou as parcelas. Não há botão de executar antecipação; a ação do formulário somente fecha a hipótese.

## Modelo e validação

`debts` guarda contratos; lançamentos usam `debtId`, `debtIndex` e ID determinístico. `validateDebts` verifica todas as parcelas, inclusive realizadas, contra valores, datas e conta do contrato, além de slots completos/únicos, IDs globais e ausência de vínculos mistos com cartões, assinaturas ou recorrências. O mesmo validador integra Worker, Vercel e restauração JSON. Limites: 100 dívidas, 120 parcelas por dívida, total por dívida até 1e12 centavos e limite global de lançamentos vigente.

Backup JSON preserva contratos e histórico. CSV continua representando lançamentos, sem substituir o backup integral. Repetir o mesmo cadastro ou pagamento não duplica registros.

## Verificação executada

- 181/181 testes passaram: 172 anteriores e nove novos.
- Novos testes cobrem centavos, mês curto e bissexto, projeção sem receita, pagamento idempotente, quitação, bloqueio de edição/exclusão após pagamento, reservas, datas, limites, vínculos mistos/órfãos, restauração JSON, escape HTML, API adulterada e simulação sem mutação.
- Builds Worker e Vercel concluídos; sintaxe do bundle e `git diff --check` aprovados (avisos LF/CRLF em arquivos já acompanhados).
- Na finalização, o agente principal repetiu a suíte: 181/181 aprovados, builds Worker/Vercel, sintaxe e diff-check concluídos.
- Revisão independente parcial: revisor informou 21/21 testes focados e 60 combinações sintéticas aprovadas, sem achados até aquele ponto. A execução foi interrompida por limite de uso antes do parecer final; aprovação final permanece pendente.
- Playwright parcial em Worker local com SQLite em memória: navegação Calendário → Dívidas, abertura do formulário e prévia de principal R$100 + encargos R$0,01 em três parcelas, total R$100,01. Cadastro foi submetido; persistência, pagamento, simulação e mobile não foram confirmados no navegador antes da interrupção. Esses comportamentos têm cobertura automatizada, mas a homologação completa no navegador permanece pendente.
- Nenhum processo de servidor permanecia ativo na finalização, conforme inventário de sessões do ambiente.

## Limitações

Não há pagamento parcial, renegociação, execução de antecipação com desconto, amortização por taxa, juros automáticos, importação de histórico anterior ou conexão bancária. Não houve teste em produção, Neon real ou dispositivo físico. Memória externa não foi alterada.

## Atualização de fechamento — 07/12/2026

As pendências desta subfase foram concluídas na [homologação local da fase 3](fase-3-fechamento.md), com auditoria independente final aprovada. O relatório contém os testes e limites atuais; os registros anteriores acima são históricos.
