# Bolso — Controle financeiro pessoal

Aplicativo em português para cadastrar contas, acompanhar receitas e despesas e separar dinheiro para objetivos diferentes. Os valores são registrados em reais, com armazenamento em centavos inteiros.

## Funcionalidades

- Visão geral com saldo total, saldo disponível, reservas e resultado mensal.
- Contas e carteiras com saldo inicial.
- Cadastro, edição e exclusão de lançamentos por data, conta e categoria.
- Extrato mensal com busca, filtro por tipo e exportação CSV.
- Reservas com nome, motivo, meta, prazo opcional, aportes e resgates.
- Evolução de receitas e despesas em seis meses.
- Exportação e restauração de backup JSON.
- Layout responsivo e identificação de usuário no servidor.
- Controle de revisão para evitar que duas abas sobrescrevam dados simultaneamente.

## Executar localmente

Requisito: **Node.js 22.13 ou superior**, com suporte ao módulo `node:sqlite`. A versão da Vercel utiliza `@vercel/blob`. Instale as dependências com `npm install` antes de executar.

```sh
git clone https://github.com/coimbracaua/AppControleFinanceiro.git
cd AppControleFinanceiro
npm install
npm run dev
```

Abra **http://127.0.0.1:3000**. O servidor local simula um usuário de desenvolvimento e salva os registros em `.local/finance.sqlite`, ignorado pelo Git. Ele escuta somente em loopback; não o exponha na internet. O SQLite do Node pode apresentar um aviso de recurso experimental em algumas versões.

Cadastre uma conta com seu saldo inicial, adicione receitas e despesas e crie suas reservas. Não registre o saldo inicial novamente como uma receita.

## Modelo financeiro

| Conceito | Cálculo ou comportamento |
| --- | --- |
| Saldo total | Saldos iniciais + receitas − despesas de todas as contas |
| Dinheiro reservado | Aportes − resgates de todos os objetivos |
| Disponível | Saldo total − dinheiro reservado |
| Resultado mensal | Receitas − despesas do mês selecionado |
| Aporte | Separa virtualmente um valor de uma conta para um objetivo |
| Resgate | Libera o valor reservado no objetivo e na mesma conta de origem |

Aportes e resgates não movimentam dinheiro no banco nem alteram o saldo total. Para gastar uma reserva, registre primeiro o resgate e depois a despesa. O servidor rejeita despesas que consumam o saldo reservado e resgates acima da alocação do objetivo na conta.

Os cartões de saldo mostram os valores acumulados de todos os lançamentos cadastrados, inclusive lançamentos com data futura. O mês selecionado filtra o extrato e o resultado mensal; não muda os saldos acumulados.

## Estrutura do código

```text
app.html                     Interface, estilos e lógica do navegador
worker/index.js              API, autorização e validações financeiras
scripts/build.mjs            Gera Worker com HTML incorporado
scripts/dev.mjs              Servidor local com SQLite e usuário de teste
scripts/check.test.mjs       Testes das regras financeiras e API
drizzle/0000_finances.sql    Esquema inicial do banco
.openai/hosting.json          Identidade e configuração do Site privado
dist/                        Artefatos gerados para hospedagem
```

## Banco e API

A tabela `finance_state` mantém um documento JSON por usuário e uma revisão de concorrência:

- `user_id`: chave primária do usuário autenticado.
- `data`: contas (`accounts`), objetivos (`goals`) e lançamentos (`transactions`).
- `revision`: versão incrementada a cada gravação.

`GET /api/state` consulta os dados do usuário. `PUT /api/state` recebe `{ data, revision }`, valida os registros e atualiza somente se a revisão coincidir. Conflitos retornam HTTP 409; ausência de identidade retorna HTTP 401. Gravações exigem `Origin` correspondente ao endereço do app.

## Build e testes

```sh
npm test
npm run build
node --check dist/server/index.js
```

Os testes cobrem operações financeiras válidas, proteção das reservas, limites de resgate, valores e referências inválidos, datas inválidas, identidade, origem e concorrência.

## Hospedagem na Vercel

A versão online usa Functions Node.js 24 e **Vercel Blob privado** para os documentos de credenciais e registros financeiros. O SDK fica exclusivamente no servidor; nenhuma credencial de armazenamento é enviada ao navegador. O projeto precisa estar conectado a um store privado com a variável `BLOB_READ_WRITE_TOKEN` ou `BLOB_STORE_ID` com OIDC.

- `npm run build:vercel` gera `public/index.html`.
- `vercel.json` define o build, diretório estático, Functions e cabeçalhos de segurança.
- `api/auth.js` oferece configuração inicial, login e logout.
- `api/state.js` usa sessão autenticada e validação financeira.
- `lib/vercel-core.js` contém autenticação e regras da API.
- `lib/vercel-storage.js` acessa o armazenamento privado com ETag e gravações condicionais.

O primeiro acesso em **https://appfinanceiro-coimbracaua.vercel.app** permite criar a senha pessoal (12 a 128 caracteres). **Mantenha a proteção de implantação da Vercel ativada**, especialmente até essa configuração inicial. A criação da senha só é aceita pelo hostname principal definido no servidor e o documento inicial não pode ser sobrescrito. Depois disso, é exigida uma sessão válida, inclusive em outras URLs da implantação.

A senha é derivada com scrypt e salt aleatório. O cookie de sessão usa HMAC, validade de 7 dias, `HttpOnly`, `Secure` e `SameSite=Strict`. A versão online é um espaço financeiro pessoal único: pessoas às quais você conceder a senha compartilham os mesmos dados. Não há recuperação automática de senha ou cadastro de múltiplos usuários. A proteção da Vercel pode exigir também sua conta Vercel antes do login do app.

O armazenamento contém `auth/owner.json` e `finance/owner.json`, ambos privados. As revisões e os ETags impedem sobrescritas concorrentes. Não altere a visibilidade do store para público. O SQLite local e o banco D1 do Sites são ambientes separados; para mover registros use exportar/restaurar backup.

### Alvo original do Sites

O build `npm run build` e o código `worker/index.js` continuam disponíveis para o alvo original Cloudflare Worker + D1, com autenticação fornecida pelo gateway Sites. A migração está em `drizzle/0000_finances.sql`. A publicação no Sites não foi concluída; a implantação atual tem como alvo a Vercel.

### Verificação

`npm test` verifica cálculos financeiros e a API, incluindo configuração de senha, login, sessão, logout, origem e concorrência. Build e sintaxe foram verificados localmente. Testes completos de interação em navegador ainda não foram realizados neste ambiente.

## Instalar no celular ou computador (PWA)

A versão hospedada na Vercel possui manifest, ícones próprios e service worker. Use **https://appfinanceiro-rust-six.vercel.app/** para instalar. O endereço de equipe `appfinanceiro-coimbracaua.vercel.app` pode exigir a autenticação extra da Vercel, impedindo o serviço de instalação do Android de baixar arquivos. O botão **Instalar o Bolso** direciona ao domínio de produção e mostra instruções do dispositivo. Em navegadores compatíveis, o botão **Instalar agora** abre a confirmação nativa.

- **Android / Chrome:** menu ⋮ → Instalar app ou Adicionar à tela inicial. Depois procure Bolso na lista de aplicativos; para colocá-lo na tela inicial, segure o ícone e arraste.
- **iPhone / iPad / Safari:** Compartilhar → Adicionar à Tela de Início → Adicionar. Ative Abrir como App se disponível.
- **Computador / Chrome ou Edge:** ícone de instalação na barra de endereços ou opção de instalar no menu do navegador.

O app abre em janela própria, com ícone na lista de aplicativos. A inclusão automática na tela inicial depende do launcher do Android. Precisa ser acessado por HTTPS, com login na Vercel quando solicitado. Abra no navegador completo, em vez do navegador interno de um mensageiro. A disponibilidade do convite automático depende do navegador, dispositivo e de o app já estar instalado.

A confirmação do diálogo nativo e o evento `appinstalled` não garantem que o Android terminou de criar o pacote. A interface informa que a solicitação foi recebida e mantém disponíveis as instruções para encontrar o ícone ou refazer uma tentativa pendente.

O endpoint de diagnóstico `GET /api/install-status` verifica o acesso sem cookies ao manifest, ícone, service worker e página inicial dos dois endereços fixos do projeto. Ele não consulta registros financeiros e não aceita URLs arbitrárias.

**Sem conexão:** o app mostra uma tela para reconectar. O cache contém somente os arquivos estáticos de instalação e o aviso offline. Saldos, credenciais, respostas da API e páginas autenticadas não são armazenados pelo service worker. Consultar ou gravar lançamentos exige internet; não existe fila de sincronização offline.

**Atualizações:** uma nova versão do service worker fica disponível no diálogo de instalação quando há uma versão aguardando. O botão Atualizar aplicativo pede confirmação antes de recarregar. Salve os formulários em andamento antes de atualizar. Fechar todas as janelas do app também permite a ativação de uma versão pendente.

Os arquivos-fonte estão em `pwa/`; `scripts/build-pwa.mjs` gera os ícones PNG sem dependências extras e integra os arquivos ao build da Vercel. Testes verificam manifest, dimensões dos ícones, cache sem registros privados e comportamento da navegação offline.

## Escopo atual

Cadastro financeiro manual. Não inclui conexão automática com bancos, Open Finance, cartões com fechamento de fatura, recorrências automáticas ou importação de extratos bancários.

Nenhuma credencial, dado financeiro real ou banco de desenvolvimento deve ser enviado ao repositório.

## Persistência e homologação

A evolução local da persistência está documentada em
[fase 1B — persistência, isolamento e recuperação](docs/fase-1b-persistencia.md).
O runtime Vercel exige `VERCEL_ENV` e, fora de produção, um `FINANCE_ENV_ID`
explícito. Produção continua em Blob por padrão. Neon é opt-in e não está
homologado em infraestrutura real nesta etapa. `npm run test:storage` executa
somente testes sintéticos locais; o ensaio externo é separado e exige um banco
exclusivamente de testes. Consulte o procedimento antes de mudar o backend.

## Realizados e previstos

A separação entre realizados e previstos, a conversão dos registros antigos e
as evidências locais estão em [fase 1C](docs/fase-1c-realizado-previsto.md).
Essa evolução permanece local; não foi publicada nem aplicada a dados reais.

## Calendário e projeções

O calendário mensal/semanal/diário e as projeções de 30/60/90/365 dias estão
documentados na [fase 2A](docs/fase-2a-calendario.md). Implementação local validada;
auditoria independente final pendente. As receitas e despesas recorrentes estão
implementadas localmente na [fase 2B](docs/fase-2b-recorrencias.md), com edição,
cancelamento, preservação de realizados e revisão independente aprovada.

## Transferências entre contas

Transferências entre contas estão disponíveis na implementação local:
[fase 3A](docs/fase-3a-transferencias.md). Movimentam origem e destino sem alterar
receitas/despesas, respeitam reservas e distinguem realizado de previsto.

## Cartões e faturas

Cadastro de cartões, compras à vista no crédito e pagamento integral de faturas
estão implementados localmente na [fase 3B1](docs/fase-3b1-cartoes.md).
Testes e navegação local concluídos; auditoria independente final aprovada no fechamento da fase 3.

Os [parcelamentos — fase 3B2](docs/fase-3b2-parcelamentos.md) também estão
implementados localmente: centavos exatos, prévia das faturas e liberação
proporcional do limite após pagamento, com testes e revisão independente.

Antecipações e estornos integrais de parcelas ainda não pagas estão descritos na
[fase 3B3](docs/fase-3b3-ajustes.md), com histórico de ajustes e preservação dos
pagamentos já realizados. Implementação local, sem operação bancária automática.

## APK Android

O projeto Android está em `android/`. Ele utiliza TWA para abrir o app com ícone e identidade Android próprios. O workflow Android APK compila e testa a instalação em emulador. A versão de release é assinada fora do repositório; veja [android/README.md](android/README.md).

### Instalar por APK

[Baixar Bolso 1.0.0 para Android](https://appfinanceiro-rust-six.vercel.app/downloads/bolso-1.0.0.apk). Requer Android 8 ou superior e Chrome ou outro navegador compatível. Abra o arquivo baixado e autorize a instalação dessa origem se o Android solicitar. O mesmo botão aparece no diálogo de instalação do app web. Use sua senha existente.

- [Fase 3B4 — estornos de parcelas pagas](docs/fase-3b4-estornos-pagos.md)

## Assinaturas

Serviços mensais e anuais estão implementados localmente na [fase 3C](docs/fase-3c-assinaturas.md), acessíveis pelo Calendário. Incluem agenda finita de cobranças previstas, pagamento manual, pausa/retomada/cancelamento, histórico e custo mensal equivalente/anual estimado. Pausar no aplicativo não cancela o serviço no fornecedor.

## Dívidas e quitação

A [fase 3D — dívidas](docs/fase-3d-dividas.md) acrescenta cadastro de compromissos ainda a pagar, parcelas mensais, pagamentos, progresso e simulação de antecipação sem alterar registros. Implementação local, acessível pelo Calendário; sem cálculo automático de taxas ou integração bancária.

## Fechamento da fase 3

Transferências, cartões, assinaturas e dívidas concluídos e revisados localmente.
Consulte o [relatório de fechamento da fase 3](docs/fase-3-fechamento.md) para escopo,
evidências e limitações. Inclui indicador estimado de melhor dia de compra.
Nenhuma dessas alterações foi publicada em produção.

## Fase 4 — orçamento, reservas e compras planejadas

Orçamentos mensais por caixa, evolução/projeção das reservas, cobertura de emergência e lista de desejos com simulação sem gravação estão implementados localmente. Veja [fase 4](docs/fase-4-planejamento.md) para fórmulas, evidências e limites. Acesso por Calendário e Reservas.

## Análises, fechamento e conciliação

A [fase 5](docs/fase-5-analises-importacoes.md) implementa localmente indicadores por caixa, relatórios, fotografias de fechamento, regras de categoria, revisão de duplicidades e importação/conciliação OFX bancário BRL. Todas as alterações de importação e categorização exigem revisão e confirmação. Não há integração bancária automática.

## Interface e experiência mobile

A [fase6 — UX/UI](docs/fase-6-ux-mobile.md) implementa navegação aprovada, temas,
personalização de indicadores, acessibilidade e refinamentos locais.
Consulte o relatório para evidências e limites da homologação.

## Evolução v2 (Fases 0 a G)

O resumo técnico das melhorias implementadas localmente na branch `feat/roadmap-bolso-v2` (bundle unificado, CI, modo escuro Alternativa B, tela de login refinada, praticidade nos lançamentos, compras planejadas, reflexão opcional, planejamento mensal, ritmo/hábitos de consumo, retrospectiva anual e auditoria independente Sentinel/Argus) está em [fase 7 — evolução v2](docs/fase-7-evolucao-v2.md). Nenhuma dessas alterações foi publicada em produção ou integrada em `main`.
