# Fase 5 — análises, fechamento e conciliação

Implementação local em 08/12/2026 na branch de evolução. Sem publicação, dados reais, novos serviços ou dependências.

## 5A — indicadores e relatórios

Calendário → Análises e relatórios. O seletor de mês define o período de caixa. Receitas/despesas realizadas usam a data efetiva, previstos usam vencimento; estornos recebidos reduzem despesas. Transferências, aportes e resgates não são receitas/despesas. Compras de cartão não são somadas novamente às faturas.

- Margem/resultado = receitas − despesas líquidas.
- Comprometimento = despesas líquidas / receitas; taxa de economia = margem / receitas. Receitas não positivas deixam taxas sem base. Estornos podem produzir taxas negativas ou maiores que 100%.
- Comparativos com mês anterior, mesmo mês do ano anterior e totais anuais cadastrados; distribuição por categoria e indicação de aumento em reais.
- Patrimônio **parcial atual** = saldos realizados das contas + crédito de cartão ainda não aplicado − faturas pendentes − parcelas pendentes de dívidas. Reservas já pertencem às contas. Não inclui bens, investimentos ou passivos não cadastrados. O cadastro de uma dívida não gera entrada de dinheiro; a situação depende da completude dos registros do usuário.
- Liquidez = disponível realizado / passivos de cartões e dívidas cadastrados. Sem passivos, indicador sem base; não equivale à liquidez contábil de todos os bens.
- Gasto diário do **mês atual**, independentemente do mês consultado: máximo de zero e disponível realizado menos despesas e aportes previstos até o fim do mês (incluindo vencidos), dividido pelos dias restantes incluindo hoje; arredondado para baixo em centavos. Não antecipa receitas ou resgates; é referência consolidada, não garantia por conta.
- Projeção de metas reutiliza os aportes/resgates planejados da fase 4, sem rendimentos presumidos.
- Relatório consolidado exportável em TXT UTF-8, com período, indicadores, totais anuais, categorias, metas e limites. Não substitui backup JSON.

## 5B — fechamento e evolução registrada

Fechamento somente de mês anterior ao mês atual. `monthlyClosures` guarda fotografia do resumo mensal e uma posição patrimonial da **data de captura**, explicitamente indicada. Não existe série retroativa inventada a partir de saldos iniciais sem data. A evolução patrimonial disponível é a sequência dessas fotografias registradas; não é reconstituição do patrimônio no fim de cada mês antigo.

Fechar não bloqueia edição e não altera lançamentos. Comparação do resumo atual com o salvo indica mudanças posteriores. Atualizar fechamento exige confirmação e substitui a fotografia daquele mês; não é livro contábil imutável. Até 120 meses de fotografias. Backup preserva os registros.

## 5C — regras e revisão manual

Análises ou Ajustes → Conciliação e regras. Até 100 regras de texto contido na descrição, normalizado para acentos/maiúsculas, filtradas por receita/despesa; primeira regra ativa na ordem de cadastro vence. Sem regex ou IA. Salvar regra não muda dados financeiros. Revisar categorias mostra sugestões com seleção e confirmação; somente lançamentos avulsos, preservando cartões, recorrências, dívidas e assinaturas.

Possíveis duplicidades: mesma conta, data efetiva/prevista, tipo e valor, mesmo com descrições diferentes. Até 100 grupos exibidos; indícios não são prova e não há exclusão automática. A importação CSV/XLSX preserva seu fluxo de mapeamento e acrescenta aviso de possíveis duplicados, além da deduplicação exata anterior.

Conferência manual registra confirmação de movimento realizado contra comprovante/extrato, sem alterar valor nem realizar pendência. Suporta cada lado de transferência. Valor, conta ou data não podem mudar enquanto a conferência existir; o usuário pode desfazer somente a marca antes de editar. Exclusão de movimento conciliado é bloqueada. Vínculos são validados no servidor.

## 5D — importação OFX e conciliação explícita

Ajustes ou Conciliação → Importar OFX. Parser de campos OFX SGML/XML, sem executar XML/HTML nem resolver entidades externas. Aceita uma única conta bancária BRL, arquivo até 4 MB e 10.000 movimentos. Rejeita DTD, entidades declaradas, cartões, múltiplos extratos, moeda diferente, valores sem centavos exatos e datas futuras. A data corresponde aos primeiros oito dígitos da data postada pelo banco; não muda de dia pela conversão de fuso do computador. Números de conta e agência não são persistidos; o usuário deve conferir a conta cadastrada escolhida.

FITID é obrigatório e deduplicado por conta cadastrada. Repetição divergente de valor/data é recusada. Prévia mostra data, descrição, valor e alternativas; todas começam **Ignorar**. Não há importação ou conciliação silenciosa.

- Importar como novo cria receita ou despesa realizada por sinal, na categoria Outros. O usuário deve classificar transferências, estornos e pagamentos já existentes pelo fluxo próprio, evitando duplicar.
- Conciliar existente exige valor e conta correspondentes. Realizados exigem a mesma data efetiva; avulsos previstos podem ser sugeridos com vencimento em até sete dias da data do banco. Confirmar avulso previsto realiza a mesma transação na data postada, sem criar outra.
- Previstos vinculados a módulos não são oferecidos: pague pela tela do módulo e depois concilie o realizado. Faturas já pagas e lados de transferências podem ser conciliados sem alterar suas transações.
- Um movimento não pode ser escolhido para duas linhas. Conferidos manualmente devem ter a marca removida antes de receber vínculo OFX. Reimportação ignora FITIDs já conciliados, e divergência é recusada.
- Resultado completo passa pelo validador financeiro e proteção das reservas antes de salvar. `reconciliations` preserva vínculo, valor assinado, data e FITID, sem conteúdo bancário desnecessário.

## Verificação

Testes de domínio, parser, integrações e rejeição API com dados sintéticos. Cobrem bases nulas, caixa/transferências, cartão e crédito sem dupla contagem, captura temporal, regras/prévia, conciliação, vínculos, FITID divergente/conta, SGML/XML, DTD, moedas, datas, centavos, backup e HTML escapado. 213/213 testes da suíte completa passaram (194 anteriores + 19 novos, incluindo as regressões da auditoria). Builds Worker/Vercel, sintaxe do bundle e diff-check concluídos; apenas avisos habituais LF/CRLF. Auditoria independente final aprovada: 19/19 testes focados, sem achados pendentes. Corrigidos parser OFX que aceitava blocos incompletos e validação que aceitava captura de fechamento anterior ao período fechado.

Playwright sintético em Worker loopback/SQLite em memória: criada regra mercado → Alimentação e aplicada por confirmação a uma despesa prevista de R$50. OFX com débito R$50 e crédito R$25: linhas iniciaram ignoradas; confirmação conciliou a mesma despesa e criou somente a receita. API retornou três transações totais e duas conciliações. Reimportação ofereceu somente ignorar para ambos os FITIDs. Fechamento de novembro registrou receita R$200, com patrimônio parcial R$1.175 explicitamente datado em 08/12/2026. Recarga confirmou revisão 5 e todos os registros. Relatório TXT baixado pelo navegador.

Desktop1280×900 e mobile390×844. Detectado e corrigido overflow das ações no cabeçalho de análises/conciliação; estilo final aplicado e verificado na sessão do navegador, sem overflow. Bundle final reconstruído; não houve reinício do servidor para repetir os fluxos com esse último ajuste visual. Console após recarga sem erros; primeira carga apresentou apenas favicon404. Correções do parser e cronologia foram verificadas pelos testes, enquanto o servidor de navegação ainda executava o bundle anterior a elas.

Servidor sintético encerrado após a verificação. Sem commit, push, deploy ou alteração de dados reais.

## Limitações

Sem integração bancária, OFX de cartão/investimentos, câmbio, comprovantes anexados, exclusão automática de duplicados, reconstituição patrimonial anterior às fotografias ou bloqueio contábil dos meses. Sem publicação ou homologação com extratos reais. Memória externa não alterada.
