# Fase 1B — persistência, isolamento e recuperação

Data: 05/12/2026. Branch local `feature/bolso-evolucao-financeira`.
Base Git: `fe79112d66c58617c12f4ba1c8758e33a9ac2ef6`, preservando as
correções locais da fase 1A. O adaptador da branch `codex/neon-backend` foi
usado como referência e reforçado; não houve merge ou promoção daquela branch.

**Situação: implementação e verificação locais aprovadas. Neon real não
homologado.** Nenhuma variável remota, tabela, dado real ou deployment foi alterado.

## Arquitetura implementada

- `storage-config.js`: resolve ambiente, backend, escopo e manutenção.
- `storage-runtime.js`: monta o handler com configuração validada antes de
  qualquer acesso ao armazenamento; configuração inválida retorna 503.
- `vercel-storage.js`: Blob privado com CAS e erros sanitizados.
- `neon-storage.js`: somente o documento financeiro usa PostgreSQL/JSONB;
  autenticação permanece no Blob. Queries parametrizadas e timeout de 15 segundos.
- `finance-transfer.js`: snapshots, planejamento e transferência verificada
  entre stores. Não há endpoint público nem migração automática.
- `drizzle/0001_neon_finances.sql`: esquema proposto, **não aplicado**.

Não há fallback financeiro automático: erro de Neon retorna 503, sem consultar
nem sobrescrever a cópia Blob. A opção ausente `FINANCE_STORAGE` seleciona Blob;
um valor desconhecido é erro, não fallback.

## Isolamento por ambiente

| Ambiente | Blob autenticação/finanças | Chave financeira SQL |
|---|---|---|
| Produção | `auth/owner.json`, `finance/owner.json` | `owner` |
| Preview com ID `teste-a` | `preview/teste-a/auth/owner.json`, `preview/teste-a/finance/owner.json` | `preview:teste-a` |
| Development com ID `teste-a` | `development/teste-a/auth/owner.json`, `development/teste-a/finance/owner.json` | `development:teste-a` |

A separação não depende de nome de branch nem de usar Blob ou Neon. Cada espaço
que precise ser independente deve receber um `FINANCE_ENV_ID` diferente. Reusar
o mesmo ID no mesmo tipo de ambiente compartilha intencionalmente aquele espaço.
Alterar o ID cria outro espaço lógico; não migra dados ou autenticação existentes.

Os caminhos específicos antigos da branch Neon não são importados silenciosamente.
Dados e credenciais de previews anteriores exigem inventário e decisão explícita.

**Namespace não é uma barreira contra credenciais comprometidas.** Bancos,
branches Neon e tokens Blob de testes devem ser exclusivos de testes. O código
reduz compartilhamento acidental, mas não consegue comprovar a origem de um
segredo ou seu alcance. Isso permanece parte da homologação operacional.

## Contrato de configuração

Configuração somente no servidor. Não colocar valores de conexão em mensagens,
logs, frontend, screenshots, Git ou documentação. A Skill `vercel:env-vars` foi
consultada; nenhuma configuração Vercel foi alterada.

| Variável | Regra |
|---|---|
| `VERCEL_ENV` | Obrigatória no runtime Vercel: `production`, `preview` ou `development`. Ausente/desconhecida retorna 503 antes de acessar dados |
| `FINANCE_STORAGE` | `blob` (padrão) ou `neon` |
| `FINANCE_ENV_ID` | Obrigatória fora de produção: 1–48 letras minúsculas, dígitos ou hífens, começando com letra/dígito; `owner` e `production` reservados |
| `FINANCE_SETUP_HOST` | Host Vercel autorizado para primeiro cadastro do espaço não produtivo; alternativa a `VERCEL_BRANCH_URL` |
| `VERCEL_BRANCH_URL` | Usada como host inicial quando não há override; não pode ser o host principal de produção |
| `DATABASE_URL` | Segredo obrigatório apenas no backend Neon; deve apontar ao banco correto daquele ambiente |
| `BLOB_READ_WRITE_TOKEN` | Segredo usado pelo SDK Blob; autenticação ainda depende dele |
| `FINANCE_READ_ONLY` | `true` bloqueia PUT financeiro, preservando leitura, exportação pelo cliente e login; `false`/ausente mantém gravação |
| `FINANCE_PRODUCTION_NEON_CONFIRMED` | Valor `true` exigido adicionalmente para Neon em produção; declaração operacional, não prova de homologação nem autorização automática |

Produção Blob mantém host de primeiro cadastro e caminhos anteriores. Hosts de
preview devem ser protegidos antes do primeiro cadastro: conhecer o host não
autoriza alguém a definir a senha inicial. O bloqueio externo existente deve ser
verificado pelo proprietário antes de abrir o ambiente.

`npm run dev` continua usando a variante Worker/SQLite de desenvolvimento;
não usa esse runtime Vercel. Scripts Node não carregam arquivos `.env` por conta
própria. O exemplo `.env.example` não é configuração remota nem credencial.

## Backup e transferência

O utilitário recebe apenas stores do documento `finance/owner.json`; não copia
autenticação. `createFinanceSnapshot(document)` valida o estado e produz digest
SHA-256 canônico, revisão, ETag, contagens e totais. Ordem de chaves JSON não muda
o digest; ordem de registros é preservada. Dados inválidos não são normalizados.

`createTransferPlan({source,target})` lê e registra snapshots dos dois lados.
`executeTransferPlan({source,target,plan,maintenanceConfirmed:true})` verifica o
plano, relê origem/destino, exige fingerprints iguais, grava com CAS e confere
conteúdo/revisão no destino e estabilidade da origem. Não remove a origem.

Na transferência, a revisão passa a **max(origem, destino) + 1**. O adaptador
Neon oferece `writeTransfer` para esse salto monotônico com CAS; escrita normal
continua exigindo incremento de 1. Isso evita que abas autenticadas antigas
reutilizem uma revisão e sobrescrevam dados após mudar de backend.

Falha de transporte pode ocorrer após a escrita ter sido efetivada. O utilitário
informa estado não confirmado, nunca promete rollback automático nem repete a
escrita cegamente. Conferir snapshots antes de qualquer nova tentativa.

Snapshots e planos contêm dados financeiros: guardar somente em local privado
autorizado, nunca em logs, repositório ou artefatos públicos. Hash é conferência
de integridade, não assinatura autenticada; um plano deve vir de origem confiável.

### Procedimento para homologação e futura migração autorizada

1. Identificar origem/destino, credenciais e ambientes; iniciar exclusivamente
   em banco sintético separado. Confirmar esquema e quotas sem alterar planos.
2. Bloquear **todos** os escritores de ambos os stores. `FINANCE_READ_ONLY=true`
   vale para deployments que carregaram essa configuração; deployments antigos,
   sessões de função já iniciadas, scripts e consoles precisam ser controlados.
3. Aguardar requisições em andamento terminarem. Um flag no utilitário não prova
   quiescência; os stores não participam de uma transação distribuída.
4. Exportar e guardar snapshots privados dos dois lados, conferir contagens,
   vínculos, saldos e digest. Não continuar com validação financeira inválida.
5. Gerar plano, revisar o destino e executar a transferência com CAS. Confirmar
   leitura posterior e estabilidade da origem, mantendo manutenção ativa.
6. Trocar backend apenas no ambiente autorizado; impedir uso de deployments
   antigos. Conferir login, dados e comportamento de uma aba antiga (409).
7. Reabrir gravação somente após conferência. Monitorar erros e consumo.
8. Para rollback, bloquear novamente todos os escritores e transferir **o estado
   mais recente do Neon para o Blob**, usando um novo plano. Não basta remover a
   variável Neon: isso reutilizaria a cópia Blob anterior à migração.
9. Conferir o retorno, trocar backend mantendo manutenção e só então reabrir.

## Verificações executadas

- Suíte completa: 70 testes passaram, 0 falhas.
- `npm run test:storage`: 34 testes passaram, incluindo execução independente
  pelo Sentinel após corrigir o risco de reutilização de revisões.
- `npm run build`, `npm run build:vercel` e sintaxe do bundle verificados.
- Sintaxe do script opt-in Neon verificada; bloqueios de execução sem configuração
  e em produção testados em subprocessos, sem conexão de rede.
- Cenários sintéticos: isolamento de autenticação e finanças em duas branches,
  produção intocada, queries parametrizadas, dois escritores concorrentes,
  erros sem fallback, precisão de revisão, manutenção, snapshots alterados,
  planos desatualizados, falha de readback, migração e rollback com dados novos.
- Regressão integrada na API: Blob revisão 2 → Neon revisão 3 → atualização 4
  → rollback Blob revisão 5. Abas antigas de ambos os stores recebem 409 e
  o valor recente é preservado, mesmo com sessão ainda válida.

As implementações SQL/Blob usadas nos testes são simuladas em memória. Não
comprovam a semântica/transação de um PostgreSQL real ou o serviço Blob remoto.
Não foi necessário repetir a inspeção visual da fase 1A: esta fase não altera UI.

## Ensaio Neon real preparado, não executado

`npm run test:neon:integration` é opt-in e está fora de `npm test`. Requer:

- banco Neon exclusivamente sintético, identificado e autorizado;
- esquema preparado nesse banco, por ação separada autorizada;
- `NEON_TEST_DATABASE_URL` configurada privadamente;
- `BOLSO_NEON_TEST_ACK=synthetic-only` e ambiente diferente de produção.

O script não usa `DATABASE_URL`, não cria tabelas e não consulta `owner`.
Usa uma chave aleatória `synthetic-test:<UUID>`, testa migração/CAS/retorno com
Blob simulado e tenta remover somente sua linha. Verifica a ausência após a
limpeza. Falha de teste ou limpeza produz saída não bem-sucedida sem expor conexão.
O reconhecimento `synthetic-only` não comprova sozinho que o banco é de testes.

Esse ensaio valida o adaptador Neon contra o serviço real, mas ainda não substitui
o teste de autenticação/Blob/preview real nem o procedimento completo de cutover.

## Pendências e limites

- Falta identificar um Neon exclusivamente sintético e autorizar/preparar esse
  ambiente. Não houve conexão Neon real nem migração SQL nesta execução.
- Isolamento operacional de credenciais, primeiro cadastro protegido, modo de
  manutenção em todos os deployments e rollback na infraestrutura não homologados.
- Não houve commit, push, PR, deploy, compra, alteração de plano ou memória.
- Fase 1C (realizado/previsto) não iniciada; futuros continuam no saldo atual.
- Orion implementou o adaptador; Nexus, snapshots/transferência; coordenador,
  configuração/runtime/testes/documentação; Sentinel fez revisão independente.

O avanço depende de fechar ou aceitar explicitamente essas pendências. Não
tratar testes simulados como autorização para promover Neon à produção.
