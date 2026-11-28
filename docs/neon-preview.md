# Neon no Preview do Bolso

A produção continua usando Blob enquanto `FINANCE_STORAGE` não for `neon`.
Somente a persistência de `finance/owner.json` muda para `public.finance_state`.
A autenticação permanece no Blob privado. No Preview da branch `codex/neon-backend`,
o documento de autenticação é separado em `auth/preview/neon-backend-owner.json`.
A senha inicial desse espaço deve ser criada no domínio de branch informado pela
Vercel (`VERCEL_BRANCH_URL`). Ele não lê nem substitui `auth/owner.json` de produção.
Na produção e nas demais branches, o comportamento de autenticação não muda.
O espaço continua pessoal,
com o identificador fixo `owner`; esta mudança não implementa múltiplos usuários.

Configuração exclusiva de Preview na Vercel:

- `DATABASE_URL`: Secret contendo a conexão pooled da branch Neon `development`.
- `FINANCE_STORAGE`: Config com o valor `neon`.

Não colocar essas variáveis no cliente ou em arquivos versionados. Não habilitar
o modo Neon na produção antes de planejar e validar a migração dos documentos
existentes. Sem migração, o Neon começa vazio. Não existe fallback automático de
dados para Blob quando o Neon está ativado: erros retornam 503.

O esquema PostgreSQL está em `drizzle/0001_neon_finances.sql`. O documento JSONB
mantém contas, objetivos e lançamentos do modelo atual; as regras financeiras
continuam na API. A revisão é comparada em uma única instrução SQL na gravação.

`GET /api/storage-status` funciona apenas em Preview com Neon ativado. Consulta
somente a existência da tabela, sem ler finanças ou retornar credenciais. Retorna
200 quando a conexão e o esquema estão disponíveis, 503 em falhas e 404 fora
desse ambiente. Nenhum teste deve inserir dados reais.

Validação local: `npm test`, `npm run build`, `npm run build:vercel` e
`node --check dist/server/index.js`. Os testes do adaptador usam transporte SQL
sintético; isso não deve ser confundido com teste de rede contra Neon. A prova
do Preview é o endpoint de conectividade, e o teste SQL no console usa rollback.

Rollback de Preview: remover `FINANCE_STORAGE=neon` e refazer o Preview para
retornar ao Blob; isso volta ao documento Blob anterior, não copia alterações
do Neon. A produção não participa deste procedimento.
