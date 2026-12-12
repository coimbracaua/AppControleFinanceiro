# Fase 3B1 — cartões e faturas à vista

Implementação local em 06/12/2026. Acesso pela tela Contas → Cartões e faturas. Sem commit, push, deploy ou dados reais.

## Escopo e decisões

- Cadastro de nome, limite, dia de fechamento, dia de vencimento e conta pagadora. Não são solicitados número, código de segurança ou senha do cartão.
- Compras à vista no crédito, com data até hoje, categoria e valor em centavos. Edição/exclusão recalculam a fatura ainda não paga. Compras de faturas pagas ficam preservadas.
- Uma compra compromete o limite e integra uma fatura prevista. O saldo realizado não muda. Pagamento integral transforma o lançamento dessa fatura em realizado e libera o limite; não há uma segunda despesa pela compra.
- O resultado mensal de caixa inclui o pagamento na categoria “Fatura de cartão”. Categorias de consumo ficam nas compras, sem serem somadas novamente ao resultado de caixa.
- Faturas abertas, fechadas, vencidas e pagas são derivadas das datas. Pagamento disponível somente após fechamento; deve ocorrer entre fechamento e hoje e respeitar saldo disponível/reservas da conta.
- Compra no dia do fechamento entra no próximo ciclo. Dias inexistentes são ajustados ao último dia do mês. O vencimento é a primeira data configurada estritamente posterior ao fechamento.
- A chave da fatura usa cartão + **data de fechamento**, evitando fundir ciclos distintos que possam ter o mesmo vencimento em meses curtos.
- Ao haver compras, apenas o limite do cartão pode ser alterado nesta subfase. Conta, nome e ciclo ficam preservados; não há exclusão de cartões. A conta pagadora não pode ser excluída enquanto estiver vinculada.

## Integridade e compatibilidade

O modelo v2 mantém compatibilidade com registros sem cartões e recebe `cards`, `cardPurchases` e `cardInvoiceId`. Cada grupo de compras exige exatamente um lançamento de fatura, com valor, conta e datas coerentes. IDs colidentes, vínculos órfãos, adulteração de faturas, excesso de limite e datas inválidas são rejeitados pelo validador compartilhado no servidor.

Faturas entram na projeção, no calendário e no extrato como despesas previstas/realizadas. A edição genérica do lançamento encaminha à tela de cartões; sua exclusão direta é bloqueada. Backup JSON preserva cartões, compras e faturas; CSV é extrato de caixa, não backup completo de compras.

Limites: 100 cartões, 10.000 compras, limite e compra até 1e12 centavos; mantidos os limites gerais de lançamentos e precisão agregada.

## Verificação

- `npm test`: **132/132 testes passaram**. Builds local e Vercel concluídos. `git diff --check` sem erros, apenas aviso LF/CRLF do bundle.
- Casos cobertos: fechamento, vencimento, bissextos, meses curtos, ciclos de mesmo vencimento, limite, reservas, pagamento idempotente, ausência de dupla despesa, edição/exclusão, fatura paga, backup JSON, integridade e rejeição pela API antes de acessar banco.
- Playwright, Worker loopback com SQLite em memória: cadastro de cartão com limite R$500; compra de R$100 preservou saldo R$1.000, projetou R$900 e comprometeu R$100 do limite. Pagamento mudou o saldo para R$900, registrou uma única despesa de R$100 e liberou o limite integral.
- Compra de R$600 rejeitada por limite. Compra de R$50 na data do fechamento foi para o ciclo seguinte: realizado R$900, projetado R$850. Fatura aberta não ofereceu pagamento. Recarga preservou duas compras e duas faturas, uma paga e uma aberta.
- Desktop 1280×900 e mobile 390×844; sem overflow horizontal da página no mobile. Console final sem erros observados.

## Pendências e continuidade

A revisão independente foi iniciada, mas o agente atingiu o limite de uso antes de concluir: **parecer final pendente**. O agente de domínio também atingiu o limite durante a conclusão; o coordenador finalizou a integração, a restrição de pagamento após fechamento e os testes. A verificação própria não é apresentada como auditoria independente.

O usuário orientou usar no máximo um subagente por vez; essa preferência passa a reger as próximas delegações. Memória externa não foi atualizada.

Parcelamentos, antecipações, estornos, pagamentos parciais/rotativo, juros e tarifas automáticas não fazem parte desta subfase. Próxima entrega sugerida: parcelamentos com distribuição exata de centavos e projeção por fatura. Neon real, produção, APK físico e instalação PWA não foram homologados.

## Atualização de fechamento — 07/12/2026

As pendências desta subfase foram concluídas na [homologação local da fase 3](fase-3-fechamento.md), com auditoria independente final aprovada. O relatório contém os testes e limites atuais; os registros anteriores acima são históricos.
