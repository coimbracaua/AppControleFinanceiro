# Fase 4 — orçamentos, reservas e compras planejadas

Implementação local em 07/12/2026, branch `feature/bolso-evolucao-financeira`. Sem publicação, integração paga, dados reais ou alteração da memória externa.

## 4A — Orçamentos

Calendário → Orçamentos. Cadastro por mês, geral ou por categoria; edição e exclusão somente do planejamento. Não movimenta caixa. Um orçamento por par mês/categoria; geral e categorias são limites paralelos, nunca somados entre si. Categorias incluem os rótulos existentes dos lançamentos.

Regime de caixa: realizado líquido = despesas realizadas − estornos em conta no mês efetivo; previsto = despesas ainda pendentes no mês de vencimento. Comprometimento = realizado líquido + previsto. Restante = limite − comprometimento; percentual = comprometimento / limite × 100. Alertas a partir de 80% e 100%. Comparação mostra realizado líquido do mês anterior e diferença absoluta. Estornos podem produzir despesas e percentuais negativos. Receitas, transferências e reservas não compõem gastos. Faturas permanecem na categoria “Fatura de cartão”; compras não são somadas novamente. Crédito de cartão já aplicado reduz a fatura e, consequentemente, sua despesa de caixa.

## 4B — Reservas

Preserva aportes/resgates e metas existentes. Acrescenta evolução realizada por movimento, saldo projetado e primeira data em que aportes/resgates previstos atingem a meta. Pendências vencidas são assumidas hoje; o cálculo agrupa os movimentos previstos do mesmo dia. Resgates posteriores podem reduzir novamente o saldo: a primeira conclusão não garante manutenção da meta.

Aporte mensal necessário = teto em centavos de (meta − saldo realizado, mínimo zero) / meses de calendário entre hoje e prazo, incluindo mês atual. Prazo vencido exige o restante agora. Essa sugestão não desconta aportes previstos: é o total mensal necessário desde a posição realizada. Sem prazo, não inventa aporte recomendado. Não extrapola rentabilidade ou novos depósitos.

Botão Planejar aporte abre o lançamento existente como previsto. Emergência é uma marcação explícita no cadastro; exige despesa essencial mensal positiva informada pelo usuário. Cobertura = saldo realizado dessa reserva / despesas essenciais mensais. Não infere despesas essenciais por categoria nem mistura metas.

## 4C — Planejamento de compras

Calendário → Planejar compras (também acessível por Reservas). Desejo tem nome, valor, categoria, prioridade, prazo opcional e reserva opcional. Progresso = saldo realizado da reserva / valor desejado, limitado a 100%. Vários desejos podem referenciar a mesma reserva: o indicador não é uma nova alocação de dinheiro. Reserva vinculada não pode ser excluída até desvincular os desejos.

Simulação à vista (uma parcela) ou em até 120 parcelas mensais, divididas em centavos exatos, datas ancoradas e último dia em meses curtos. São despesas hipotéticas na conta escolhida, não compras em cartão. Sem juros adicionais. A simulação considera todos os compromissos existentes até a última parcela, inclusive vencidos, e mostra disponível consolidado antes/depois, disponível da conta, primeira insuficiência em uma data de pagamento, parcelas e impacto nos orçamentos cadastrados dos meses afetados.

Saldo disponível desconta reservas. Metas, aportes e progresso não mudam; usar reserva exigiria um resgate separado, que a simulação não executa. Não afirma detectar todo vale entre pagamentos: o alerta é conferido nas datas de cada parcela. Nenhum lançamento ou alteração de revisão é persistido pela simulação.

## Integridade e compatibilidade

Novas listas opcionais `budgets` (até 1200) e `wishes` (até 100). Campos opcionais `emergency` e `essentialMonthly` nas metas. Validação compartilhada no Worker/Vercel e backup: IDs globais, limites, centavos, datas, categorias, prioridades, orçamento único por escopo e referências de reserva. Dados antigos sem campos novos continuam válidos. Backup JSON preserva planejamento; CSV continua sendo extrato financeiro, sem substituir backup.

## Verificação executada

- Verificação final em 08/12/2026: 194/194 testes passaram (182 anteriores, 11 novos de domínio e uma regressão da interface).
- Novos cenários: caixa por data efetiva, previstos, alertas, comparação mensal, estorno pago, cartão sem dupla contagem, transferências, categoria/escopo duplicado, IDs, meta órfã, emergência, evolução, aportes e prazo vencido, simulação sem mutação, centavos/mês curto, insuficiência, limite de datas, JSON, escape HTML e rejeição de API antes de armazenamento.
- Builds Worker/Vercel, sintaxe e diff-check executados na entrega. Teste de segurança da UI usa o módulo de insights real; dados legados inválidos mostram aviso escapado em vez de quebrar a seção.
- Auditoria independente final aprovada, sem achados pendentes. Revisão inicial: 17 testes e 30 cenários extras de simulação; após corrigir planejamento de aporte sem conta, 18/18 testes focados aprovados. Regressão executa o script real da interface, abre cadastro de conta sem acessar campo inexistente.
- Playwright local com SQLite em memória: orçamento geral R$200, realizado R$100, previsto R$50, restante R$50 e utilização 75%. Cadastro de desejo R$120 vinculado a reserva. Simulação em três parcelas: disponível projetado R$650 → R$530, dados e revisão da API integralmente inalterados.
- Retomada da homologação em 08/12/2026 com novo estado sintético: reserva R$200, meta R$600, despesas essenciais R$100/mês, cobertura 2,0 meses e aporte necessário R$133,34. Aporte previsto R$400 em 31/01/2027 persistiu após recarga (revisão 2), projetando R$600 e conclusão em 31/01/2027, sem mudar os R$200 realizados.
- Simulação à vista R$120: disponível R$800 → R$680, mantendo dados e revisão inalterados. Desktop 1280×900 e mobile 390×844; mobile sem overflow horizontal da página nas consultas de reservas/desejos. Console após recarga sem erros; primeiro acesso teve somente favicon 404. Percentuais e cobertura formatados em português brasileiro.
- Builds Worker/Vercel e sintaxe confirmados após as correções. Servidor sintético encerrado ao concluir. Sem escrita de memória externa, commit, push, deploy ou alteração de dados reais.

## Limitações

Não há renovação automática de orçamento, consumo por categoria de compra em cartão, rentabilidade presumida, execução de compra, resgate automático, juros de parcelamento ou novas conexões externas. Não houve homologação em produção, Neon real ou dispositivo físico.
