# Fase 3B4 — estornos de parcelas pagas

Implementação local na branch `feature/bolso-evolucao-financeira`, em 06/12/2026. Sem push, deploy ou alteração de dados reais.

## Comportamento

- Na fatura paga, cada parcela oferece estorno integral confirmado: crédito no cartão ou dinheiro recebido em uma conta cadastrada.
- A compra e o pagamento original permanecem preservados. Uma parcela admite somente um estorno pago, independentemente da modalidade.
- Devolução em conta gera movimento realizado `refund`, vinculado ao evento. Soma ao saldo da conta, reduz despesas líquidas no mês do recebimento e não compõe receitas. Reservas permanecem intactas.
- Crédito não movimenta conta nem reduz automaticamente o saldo previsto. Fica no indicador **Crédito para faturas** até aplicação manual confirmada em fatura fechada, no mesmo cartão.
- A aplicação usa até o valor devido: o excedente permanece disponível para ciclos seguintes. A fatura totalmente coberta fica **Quitada com crédito**, sem lançamento de valor zero. Quando parcial, somente o restante precisa ser pago em dinheiro.
- Faturas com crédito aplicado ficam protegidas contra edição, exclusão, antecipação e estorno de compras não pagas, evitando alterar o abatimento confirmado. Pagamentos já realizados não recebem novos créditos.

## Integridade

`cardPaidRefunds` registra modalidade, origem, parcela, valor, data e conta quando aplicável. `cardCreditApplications` registra cartão, fatura, valor e data. A validação compartilhada e a API verificam referências, IDs, centavos, duplicidades, vínculos com devoluções, datas e saldo de crédito por data. Repetir o mesmo evento é idempotente; reaproveitar ID com conteúdo diferente é recusado.

Estorno exige data igual ou posterior ao pagamento, sem futuro. Aplicação exige fechamento ocorrido e crédito disponível nessa data. Backup JSON preserva eventos e vínculos. CSV contém o movimento de dinheiro recebido; histórico completo exige JSON.

## Limites desta etapa

Estornos são integrais por parcela; não há estorno parcial, reversão de evento ou integração bancária. Crédito não é aplicado automaticamente. Compras de fatura integralmente quitada com crédito não oferecem novo estorno nesta etapa, pois não existe pagamento em conta a comprovar; o histórico indica a quitação com crédito. Fatura parcialmente abatida admite estorno de parcela somente após o pagamento do restante.

## Verificação

- Verificação final em 07/12/2026: 163/163 testes aprovados, incluindo transporte de crédito entre ciclos e duas regressões da revisão.
- Builds Worker e Vercel, `node --check dist/server/index.js` e `git diff --check` aprovados; apenas aviso habitual LF/CRLF do bundle.
- Cenários sintéticos: devolução em outra conta, despesa líquida negativa sem receita fictícia, crédito total/parcial, excedente, duplicidade entre modalidades, datas, restauração adulterada, API e escape HTML.
- Revisão independente aprovada: 29/29 testes focados. Corrigidos destinos de antecipação protegidos por crédito e botão indevido de estorno pago para parcela já estornada. Nenhum achado pendente neste escopo.
- Playwright com Worker local e SQLite em memória: crédito de R$120, abatimento integral de fatura de R$50, excedente R$70, devolução de R$30 em segunda conta. Pagamento original de R$150 preservado; saldo total R$880 e projeção R$880 após recarga. Persistência confirmada na API local, revisão 4.
- Desktop 1280×900 e mobile 390×844 sem overflow horizontal da página. Console após recarga sem erros; navegação inicial registrou somente favicon ausente (404). As duas correções finais de interface foram verificadas por regressões automatizadas; não repetidas no servidor de navegador, que carregava o bundle anterior às correções.
- Sem homologação em produção, Neon real ou aparelho físico. Servidor sintético encerrado ao concluir. Memória externa não alterada.
