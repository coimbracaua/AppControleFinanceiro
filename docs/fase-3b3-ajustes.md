# Fase 3B3 — antecipações e estornos de parcelas não pagas

Implementação local em 06/12/2026, com um subagente por vez. Sem commit, push, deploy ou dados reais.

## Escopo e regras

- Antecipação de uma parcela inteira para um fechamento anterior elegível, configurado pelo cartão, não pago e a partir da data do ajuste. O vencimento é recalculado. Não há desconto, juros nem pagamento automático.
- Estorno integral de uma parcela ainda não paga. Reduz a fatura prevista e o comprometimento do limite, sem registrar receita ou entrada de dinheiro na conta.
- A compra e seu parcelamento originais são preservados. `cardAdjustments` registra identificação, compra, número da parcela, tipo, data e fechamento de destino quando aplicável. A tela mostra o histórico e o vencimento original das parcelas ajustadas.
- Ajustes repetidos com a mesma identificação e conteúdo são idempotentes. Identificação reutilizada com conteúdo diferente, estorno duplicado, referências órfãs e datas inválidas são rejeitados.
- Parcelas estornadas não recebem outros ajustes. Compras com qualquer ajuste não podem ser editadas ou excluídas, preservando a rastreabilidade. Faturas de origem ou destino pagas não podem receber ajustes.
- Fatura integralmente estornada continua visível como “Sem valor a pagar”; não gera lançamento financeiro de valor zero nem botão de pagamento.
- Limite de 10.000 ajustes, além dos limites existentes de compras, parcelas e lançamentos. Backend valida vínculos, sequência de datas, ciclos e correspondência entre ajustes e faturas.

## Verificação executada

- `npm test`: 151/151 testes passaram. Builds local e Vercel concluídos.
- Testes cobrem antecipação, estorno, pagamento preservado, limite, zero financeiro, idempotência, histórico, edição/exclusão bloqueadas, datas/ciclos, backup JSON e rejeição pela API antes do acesso ao banco.
- Playwright em Worker loopback com SQLite em memória: compra de R$100 em três parcelas, primeira paga em R$33,34. Antecipar a terceira parcela para janeiro agrupou R$66,66 nessa fatura, mantendo saldo realizado R$966,66 e projetado R$900.
- Estornar a segunda parcela de R$33,33 manteve realizado R$966,66 e aumentou a projeção para R$933,33. Comprometimento remanescente R$33,33. O pagamento histórico de R$33,34 permaneceu intacto.
- Recarga preservou os dois ajustes. Desktop 1280×900 e mobile 390×844, sem overflow horizontal da página no mobile; tabelas com rolagem regional. Console final sem erros; primeira navegação teve apenas 404 de favicon no Worker local.

## Limitações e continuidade

Estornos de valores já pagos, créditos de fatura, devoluções para conta, descontos de antecipação e ajustes parciais de uma parcela ficam fora desta subfase. Não há operação bancária automática: os ajustes são registros manuais do usuário.

Neon real, produção, APK físico e instalação PWA não foram homologados. Backup JSON preserva ajustes; CSV é extrato de caixa e não substitui o backup integral. Memória externa não foi alterada.

Revisão independente aprovada após corrigir a omissão do fechamento de hoje na lista de destinos da interface. O revisor executou 24 testes inicialmente e 25 após a correção, sem achados pendentes. Playwright também confirmou a antecipação para o fechamento do próprio dia, mantendo os totais. Esta revisão não substitui as auditorias integrais pendentes das fases anteriores.
