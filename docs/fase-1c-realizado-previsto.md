# Fase 1C — realizados e previstos

Implementação local em 05/12/2026, na branch `feature/bolso-evolucao-financeira`. Sem commit, push, publicação ou alteração de dados reais.

## Decisões e comportamento

- O usuário escolheu classificar registros antigos com data futura como previstos; os demais, realizados. A referência de data usa America/Sao_Paulo.
- O modelo usa `schemaVersion: 2`, `status: realized | planned` e `realizedDate` (nula para previstos). A data original continua sendo o vencimento/data prevista.
- A conversão ocorre em memória ao carregar. O botão “Confirmar conversão” ou o próximo salvamento fixa os estados no servidor. Antes desse salvamento, uma nova carga reclassifica os dados legados pela data daquele dia. GET não escreve dados.
- Previsto vencido continua previsto até edição explícita. Realizados entram no extrato pela data efetiva. Pagamento antecipado mantém a data prevista original.
- Saldo e disponibilidade realizados excluem previstos. Projeção inclui todos os previstos, inclusive vencidos; saldo projetado negativo gera aviso e não impede planejar.
- Receitas previstas não financiam despesas realizadas. Resgates previstos exigem reserva suficiente até a data planejada, agrupando movimentos do mesmo dia.
- Painel, contas, objetivos, extrato, formulário, CSV, importação e backup usam a distinção. JSON exporta `bolso-v2`; restauração aceita v1 e v2, com validação antes de salvar. Planilhas aceitam situação e data realizada opcionais, e conflitos explícitos de duplicatas exigem revisão.
- Worker e Vercel recusam gravações de clientes antigos sem versão 2. O domínio financeiro é compartilhado entre backend e navegador.

## Verificação executada

- `npm test`: 85 testes passaram, incluindo classificação, datas, vencidos, pagamento antecipado, projeção, reservas, importação, concorrência e equivalência do domínio no navegador.
- `npm run build` e `npm run build:vercel`: concluídos.
- Playwright contra Worker local, SQLite apenas em memória e registros sintéticos: legado convertido e persistido como v2; saldo realizado de R$ 75,00 e projetado de R$ 125,00; confirmação de receita prevista de R$ 50,00 elevou realizado a R$ 125,00 mantendo projeção em R$ 125,00; recarga preservou a classificação e os valores.
- Painel em viewport 390 × 844: seis indicadores presentes, sem overflow horizontal da página. Console apresentou apenas 404 de favicon no servidor Worker local.

## Limitações e continuidade

- Nenhum banco Neon real foi acessado. O usuário dispensou a criação/homologação em Neon de teste para avançar; testes locais não substituem essa homologação.
- Dados legados cuja disponibilidade realizada fique negativa após excluir receitas futuras precisam de correção antes de salvar. O validador não altera valores nem inventa recebimentos para ajustar o saldo.
- A projeção apresentada cobre todos os previstos, sem seletor de horizonte na interface. Não representa conciliação bancária automática.
- Revisão independente identificou bloqueio de leitura Neon para legado com déficit temporal. Corrigido: leitura legada preserva checagens estruturais e permite revisão de saldos; gravações e schema 2 continuam estritos. Regressão incluída. O revisor executou 26 testes na revisão inicial e 24 na verificação da correção; parecer final aprovado no escopo local, sem bloqueadores identificados.
- Publicação e migração real permanecem fora desta entrega local. Atualização da memória depende de autorização.
