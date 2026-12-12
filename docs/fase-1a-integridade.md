# Fase 1A — integridade financeira

Verificação em 05/12/2026. Branch local `feature/bolso-evolucao-financeira`,
base `fe79112d66c58617c12f4ba1c8758e33a9ac2ef6` da `main`.
Neon permanece separado: esta entrega não promove a branch de migração.

## Alterações

- Validação usa `Map` e referências exatas: propriedades herdadas como
  `toString` não substituem uma conta cadastrada.
- A alocação usa mapas separados por objetivo e conta, eliminando colisões
  entre identificadores que contenham `|`.
- IDs continuam strings opacas não vazias e únicas, sem exigir UUID ou
  reescrever registros antigos. IDs com aspas e caracteres HTML recebem escape
  contextual nos atributos da interface. Datas exibidas também são escapadas.
- Prazos de metas passam pela validação de calendário real, inclusive anos
  bissextos. Prazo ausente, `null` ou vazio continua opcional.
- Registros malformados recebem erro de validação controlado.
- A soma dos saldos iniciais e dos valores absolutos de todos os lançamentos
  deve ser menor ou igual a `Number.MAX_SAFE_INTEGER` centavos. Essa magnitude
  bruta conservadora protege somas intermediárias, mensais e por tipo, mesmo
  quando entradas e saídas se cancelam. O limite individual de `1e12` centavos
  permanece. A entrada monetária da interface também respeita esse limite.
- O lockfile foi sincronizado: a `main` já declarava
  `@neondatabase/serverless`, mas não possuía sua entrada no lockfile, impedindo
  `npm ci`. Foi resolvida a versão 1.2.2; outras versões não foram atualizadas.
  Isso não ativa Neon nem modifica bancos ou configurações de ambiente.
- O bundle rastreado `dist/server/index.js` foi regenerado pelo build existente.

## Testes automatizados

Ambiente: Node 24.22.0, npm 11.19.1. Dependências instaladas pelo lockfile com
scripts de instalação desabilitados.

| Verificação | Resultado |
|---|---|
| `npm test` | 39 testes passaram, 0 falhas |
| `npm run build` | Passou |
| `node --check dist/server/index.js` | Passou |
| `npm run build:vercel` | Passou |
| Revisão independente Sentinel | Aprovada para o escopo 1A; 22 testes financeiros/UI reexecutados |

As regressões cobrem referências herdadas, IDs legados, colisão de alocações,
datas impossíveis, bissextos, registros malformados, limite agregado exato,
rejeição antes da escrita, escape de HTML e limites de entrada monetária.
Os testes anteriores de autenticação, concorrência, PWA e planilhas continuam
na suíte. Os testes de autenticação/armazenamento usam implementações sintéticas;
não equivalem a login ou persistência em produção.

## Verificação integrada com Playwright MCP

Servidor temporário em `127.0.0.1:3317`, usando o bundle gerado, o esquema SQL
existente e SQLite **exclusivamente em memória**, com identidade sintética.
Nenhum arquivo de banco, registro financeiro real ou credencial foi usado.

- Inserção de fixture com IDs contendo aspas, `&` e marcação HTML: aceita como
  texto; zero elementos injetados e nenhuma execução do marcador adversarial.
- Clique real em editar conta, alteração de nome e salvamento: ID preservado.
- Clique real em editar lançamento: conta e objetivo selecionados correspondem
  exatamente aos IDs originais.
- Envio de prazo `2026-02-30` e conta inexistente `toString`: ambos HTTP 400;
  revisão e estado permaneceram iguais.
- Exclusão confirmada do lançamento e recarga: lançamento ausente, nome
  editado preservado, revisão 3 e disponível recalculado de 7.500 para
  10.000 centavos.
- Console: apenas 404 de favicon do servidor de teste e dois HTTP 400
  intencionais. Não foi observado erro de JavaScript.

A primeira tentativa de acesso ao servidor dentro do sandbox teve timeout;
o servidor foi reiniciado fora do isolamento, ainda restrito ao loopback e
com banco em memória. A instalação de dependências também exigiu acesso de
rede fora do sandbox; depois da correção do lockfile, `npm ci` passou.
Isso não indica falha da instalação do Node ou do npm.

## Compatibilidade e limites

O schema, os IDs existentes, a autenticação e as regras de cálculo temporal
foram preservados. Não há migração ou limpeza automática de dados.

Estados legados com prazo impossível, referência inválida ou magnitude
excedida terão novas gravações recusadas, pois a validação examina o estado
inteiro. A homologação com o proprietário deve orientar sua correção e manter
backup; não se deve normalizar ou apagar registros silenciosamente.

**Receitas futuras ainda entram no saldo atual.** A separação realizado/previsto
pertence à fase 1C e exige decisão sobre registros existentes. O teste que
preserva esse comportamento delimita o escopo; não o declara financeiramente
adequado ao planejamento futuro.

Não foram homologados Neon, rollback real, produção, instalação PWA/APK,
acessibilidade integral ou vulnerabilidades das dependências. Não houve
commit, push, PR, deploy, alteração de banco real ou atualização da memória.

## Próximo passo

Revisar esta entrega antes de autorizar a fase 1B (isolamento, persistência e
homologação/rollback Neon). A implementação segue local para inspeção. Os
artefatos `.playwright-mcp/` são evidências sintéticas, não fazem parte do código
e devem ficar fora de eventual commit. A publicação depende de autorização.
