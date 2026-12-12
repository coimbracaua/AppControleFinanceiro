# Fase 2B — receitas e despesas recorrentes

Implementação e verificação local em 06/12/2026, na branch de trabalho. Nenhum commit, push, deploy ou acesso a dados reais.

## Comportamento

- Cadastro no Calendário: semanal, mensal ou anual, de 2 a 120 ocorrências por série, até 100 séries e respeitando o limite global de 10.000 lançamentos.
- Todas as ocorrências são geradas como previstas, inclusive vencimentos passados. A quantidade inclui a primeira; não há renovação infinita ou processo agendado remoto.
- Datas mensais e anuais preservam a âncora: 31/01 → 28/02 → 31/03; 29/02 usa o último dia de fevereiro nos anos não bissextos.
- O identificador de cada ocorrência deriva da série e de sua posição. Repetir a criação com a mesma identificação/definição não duplica nem restaura ocorrências excluídas.
- Editar uma ocorrência preserva seu vínculo e a marca como exceção. Editar a série modifica descrição, categoria, conta e valor somente nos previstos sem exceção, preservando realizados. Frequência, início e quantidade são fixos: para mudar a agenda, cancele os previstos e crie outra série.
- Cancelamento remove os previstos, preserva realizados e registra as posições excluídas. Exclusão individual também registra a posição, evitando reaparecimento.
- Definições canceladas permanecem para rastreabilidade e continuam referenciando sua conta. Contas referenciadas por séries não podem ser excluídas.

## Integridade e compatibilidade

O modelo v2 ganha campos opcionais `recurrences`, `recurrenceId`, `occurrenceIndex` e `recurrenceException`. Registros existentes sem recorrência continuam válidos. O validador compartilhado exige vínculos válidos, posições únicas e cobertura completa por ocorrência ou exclusão registrada. IDs colidentes, séries incompletas, datas/valores inválidos e limites excedidos são rejeitados antes de gravar. O controle de revisão existente preserva a proteção contra abas concorrentes.

Backup JSON preserva definições, vínculos e exclusões. CSV continua sendo extrato de movimentos e não substitui o backup integral de séries. Criar duas séries distintas com descrições iguais é permitido; a idempotência é por identificação, não por similaridade textual.

## Evidências

- `npm test`: 108/108 testes passaram. `npm run build` e `npm run build:vercel`: concluídos. `git diff --check`: sem erros, apenas aviso LF/CRLF do bundle.
- Testes cobrem calendário, idempotência, preservação de realizados/exceções, cancelamento, exclusão, backup JSON, validações e rejeição pela API antes do acesso ao banco.
- Playwright, Worker loopback com SQLite em memória: criação de receita e despesa; série iniciada em 31/01 gerou 31/01, 28/02 e 31/03; alteração da série preservou ocorrência realizada de R$120 e atualizou somente previstos para R$140; cancelamento manteve apenas o realizado e as exclusões persistiram após recarga.
- Desktop 1280×900 e mobile 390×844. Sem overflow da página no mobile; tabelas com rolagem regional. Após correção e recarga, console sem erros observados.
- Falha encontrada e corrigida: helper do formulário de transação tentava acessar campos ausentes no formulário de recorrência. Foi reproduzida pelo navegador e pelo revisor; regressão automatizada adicionada. Uma tentativa de seleção Playwright também foi corrigida por haver dois botões correspondentes; não era falha do aplicativo.
- Revisão independente Sentinel aprovada no escopo local: 26 testes inicialmente e 15 após a correção, além de assertions independentes de restauração e API. Domínio produzido por Orion e integração/verificação pelo coordenador.

## Limitações e continuidade

Neon real, produção, APK físico e instalação PWA não foram homologados nesta subfase. Não foram adicionados serviços, bibliotecas ou custos. A auditoria final pendente da fase 2A não é substituída por esta revisão focada em recorrências. Próxima fase do roadmap: controle financeiro avançado, a começar por transferências internas ou cartões, mediante continuidade autorizada. Memória externa não foi alterada.
