# Fase 2A — calendário e projeção diária

Evolução local autorizada após a fase 1C. Preserva o modelo v2 e não acrescenta serviços, dependências, custos ou gravações automáticas.

## Escopo

- Calendário mensal, semanal e diário; consulta e edição dos lançamentos pela data efetiva ou prevista.
- Projeção de 30, 60, 90 e 365 dias, incluindo hoje como primeiro dia.
- Saldos total e disponível projetados, compromissos vencidos, próximos vencimentos e primeiro fechamento diário negativo.
- Recorrências pertencem à próxima subfase (2B). Nenhum lançamento é gerado automaticamente nesta entrega.

## Fórmulas

O ponto de partida é o saldo realizado atual, que já contém os registros confirmados. Para cada dia, soma-se a receita prevista e subtrai-se a despesa prevista. A reserva projetada acumula aportes previstos menos resgates previstos. Disponível projetado = saldo total projetado − reserva projetada.

Previstos vencidos entram na estimativa do primeiro dia sem mudança de status ou data original. A projeção não presume uma ordem intradiária: o alerta aponta o primeiro **fechamento diário** negativo, podendo não representar falta temporária de dinheiro dentro do dia. Movimentos posteriores ao horizonte são excluídos.

O calendário histórico exibe movimentos, não reconstrói saldos históricos a partir do saldo atual. Datas civis são calculadas em UTC, com “hoje” definido em America/Sao_Paulo. Valores permanecem em centavos inteiros.

## Validação

Verificação concluída em 06/12/2026, exclusivamente com dados sintéticos locais:

- `npm test`: 97/97 testes passaram. Inclui datas bissextas, extremos de calendário, vencidos, reservas, horizontes, pagamento antecipado, ausência de duplicação e escape de HTML.
- `npm run build` e `npm run build:vercel`: concluídos. `git diff --check`: sem erros (apenas aviso de normalização LF/CRLF do bundle).
- Playwright em 1280 × 900 e 320 × 780: calendário mensal, semanal e diário; seleção de horizontes 30/60/365; tabelas com 60/365 dias; edição pelo calendário e persistência após recarregar. Horizonte 90 coberto em teste automatizado do domínio.
- Cenário: abertura R$100, despesa vencida R$20, receita prevista R$50, reserva prevista R$10 e despesa prevista R$200. Projeção final total −R$70 e disponível −R$80. Confirmar a despesa vencida reduziu realizado para R$80 sem modificar a projeção final. Pendências vencidas passaram de 1 para 0.
- Menu mobile corrigido após observar quebra em duas linhas; nova verificação confirmou uma linha e ausência de overflow horizontal da página. Tabelas têm rolagem regional.
- Console: apenas 404 de favicon no Worker local. Não houve erro de execução JavaScript observado.

## Revisão independente e limitações

Orion produziu domínio e interface em arquivos separados; o coordenador integrou e validou no navegador. Sentinel executou 7/7 testes do domínio, sem achados para registros sob contrato. Na revisão da interface, identificou a contagem de fevereiro no ano 0000 e a semana nos limites do intervalo de datas. O coordenador corrigiu ambos e acrescentou regressões.

O agente revisor atingiu o limite de uso antes do parecer final e da revisão independente das correções. Portanto, a implementação e verificação local estão concluídas, mas a **auditoria independente final permanece pendente**.

Nenhum acesso ao Neon real, preview remoto ou produção foi realizado. APK físico, leitor de tela e instalação PWA não foram retestados nesta subfase; os testes automatizados de PWA existentes passaram. As consultas não reconstroem saldo histórico nem garantem recebimento. Não houve commit, push ou deploy. A atualização da memória depende de autorização.
