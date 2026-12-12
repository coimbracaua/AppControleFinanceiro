# Fase 3B2 — parcelamentos no cartão

Implementação local em 06/12/2026, com delegação sequencial: implementação encerrada antes de iniciar o revisor. Sem publicação, commit, push ou dados reais.

## Regras

- Compra informa valor total final e quantidade de 1 a 120 parcelas. Registros antigos sem quantidade equivalem a uma parcela.
- Distribuição inteira: base = piso(total/quantidade); os primeiros total % quantidade pagamentos recebem um centavo extra. R$100/3 = R$33,34 + R$33,33 + R$33,33. Cada parcela deve ter pelo menos um centavo.
- Primeira fatura segue o ciclo do cartão; as demais usam fechamentos mensais sucessivos, mantendo o dia original e ajustando meses curtos. A compra é um único registro; parcelas e faturas são derivadas, sem duplicar receitas/despesas.
- O total não pago compromete o limite. Pagar uma fatura libera somente o valor de suas parcelas e registra uma despesa de caixa pelo pagamento. O saldo projetado já considera todas as faturas previstas.
- Antes de salvar, a interface mostra valores e vencimentos. Cada fatura identifica a parcela como 1/3, 2/3 etc.
- Edição ou exclusão de uma compra sem pagamento recalcula todas as suas faturas. Após qualquer parcela paga, a compra inteira fica protegida, inclusive nas faturas futuras.
- Limite de 10.000 parcelas derivadas no conjunto de compras, verificado antes de expandir os grupos; mantidos os limites financeiros e de registros existentes.
- Não há cálculo de juros: informar o total final contratado. Antecipações, estornos e pagamentos parciais permanecem fora desta entrega.

## Evidências

- `npm test`: 141/141 testes passaram. Builds local e Vercel concluídos. Testes cobrem centavos, ciclos, limites, legado, bloqueio após pagamento, backup e API.
- Revisão independente aprovada no escopo 3B2: 24 testes direcionados e varredura de 600 combinações de datas, fechamento, vencimento e quantidade, sem bloqueadores identificados.
- Playwright no Worker local com SQLite em memória: prévia e salvamento de R$100 em três parcelas geraram 3334/3333/3333 centavos, uma compra e três faturas. Saldo realizado R$1.000, projetado R$900 e limite comprometido R$100.
- Pagamento da primeira fatura: saldo realizado R$966,66, projetado R$900, despesa mensal R$33,34, limite comprometido R$66,66 e disponível R$433,34 sobre limite R$500. Recarga preservou uma fatura paga e duas previstas; edição da compra ficou indisponível.
- Desktop 1280×900 e mobile 390×844. Sem overflow horizontal da página no mobile, com rolagem regional das tabelas. Console final sem erros.
- Correção adjacente: mudança de data futura em formulário sem campo de situação não acessa seletor inexistente.

## Limitações e continuidade

A aprovação 3B2 não substitui a auditoria integral pendente da 3B1. Neon real, produção, instalação PWA e APK físico não foram homologados. Backup JSON preserva o parcelamento; CSV continua sendo extrato de caixa. Nenhuma integração externa ou custo foi adicionado, e a memória externa não foi alterada.

Próxima subfase sugerida: antecipação de parcelas e estornos, com rastreabilidade e preservação das faturas já pagas.
