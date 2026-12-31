# Fase 7 — Evolução v2 (Fases 0 a G)

Consolidação local concluída em 30/12/2026 na branch `feat/roadmap-bolso-v2`, a partir de `main` (`7765424`). **Nenhuma alteração foi publicada em produção, integrada em `main` ou enviada por `git push`.**

## Entregas por fase

| Fase | Commit local | Escopo |
| --- | --- | --- |
| **Fase 0** | `44f5b3a` | Bundle único de cliente (`lib/client-bundle.js`), redução de 53% em `public/index.html` e 50% em `dist/server/index.js`, CI em `.github/workflows/ci.yml` com SHAs pinados e `--ignore-scripts`, CSP alinhada com `frame-ancestors 'none'` em `worker/index.js` e ajuste de seletores `.card-invoice`. |
| **Fase B** | `80456a4` | Novo modo escuro **Alternativa B (Obsidiana + Acentos Dourados)** (`--bg #111315`, `--surface #1a1d20`, `--action-bg #d4a74a`/`#111315`), tema claro preservado, `pwa/offline.html` com suporte a `prefers-color-scheme: dark`, refinamento completo da tela de login (`scripts/vercel-login.mjs`), ícones SVG na `.bottom-nav` e `tabular-nums` em valores monetários. |
| **Fase C** | `c832909` | **G — Praticidade nos lançamentos**: `lib/tx-assist.js`, chips de tipo e categorias frequentes, sugestão local por regra/histórico sem sobrescrever escolha manual, data realizada unificada e confirmação rápida (`data-realize-tx`). |
| **Fase D** | `0e78599` | **A — Compras planejadas** (ciclo de vida em `wishes`, `resolveWish` nos modos `create-tx`/`link-tx`/`manual`, diferença exata em centavos, proteção F-03 contra vínculos órfãos); **B — Consumo consciente** (`reflection` opcional apenas em despesas e compras de cartão, editável após fatura paga); **E — Planejamento e reflexão mensal** (`monthlyPlans`, resumo em Orçamentos e inclusão em `reportText`). |
| **Fase E** | `aacb8e0` | **C — Ritmo de consumo** (`spendingPace` com acumulado diário realizado, 4 faixas semanais, previsto separado e comparação com mesmo ponto do mês anterior) e **D — Hábitos de consumo** (`spendingHabits` por volume/frequência/ticket médio, recorrências neutras na janela e resumo das reflexões avulsas). |
| **Fase F** | `01d2156` | **F — Retrospectiva anual** (`annualRetrospective` e `annualReportText` com 12 meses, reservas por objetivo, comparação com ano anterior, destaques factuais, aviso explícito de ano parcial/em andamento e exportação em `.txt`). |
| **Fase G** | `663ce07` | Auditoria independente final (**Sentinel + Argus**), rodada limpa completa de build e 38 arquivos de teste e documentação consolidada. |
| **Hardening pós-auditoria** | `c34acde` | Correção dos 9 achados não bloqueadores (`G-01` a `G-09`) apontados pela auditoria Sentinel + Argus, com testes de regressão e roteiro de homologação. |
| **Ajustes Pré-Preview** | `cdb1f5b` | Remoção de arquivo untracked acidental (`B-01`), correção da especificidade CSS dos chips no modo escuro (`A-01`), contraste AA de `pwa/offline.html` claro (`M-01`), tokens no gráfico `.planning-chart` (`M-02`) e rótulo de mês futuro em `spendingPace` (`B-02`). |
| **Fix Vercel Blob ETag** | `ba3437e` | Obtenção do ETag canônico via `head()` antes de `get()` em `lib/vercel-storage.js`, eliminando HTTP 409 espúrio em edições manuais após importação (preservando CAS estrito). |
| **Evolução UX/UI** | `c2f9829` | Simplificação de textos dos quadros e modais, centralização documental em **Conciliação e regras** (`#guide-reconciliation`, `#guide-rules`, `.guide-nav`, `data-guide`/`data-jump`, `Desfazer importação`), padronização de microinterações (`aria-busy`, `withButtonBusy`, `flashButtonState`, `#toast.is-success/.is-error`, hover escuro, `button:disabled` `not-allowed`, `#view.page-enter`, `.planning-day.selected` sem shift, `prefers-reduced-motion`). |
| **Experiência Mobile** | *(neste commit)* | Auditoria e evolução mobile exclusiva em `app.html` (`360×800`, `375×812`, `390×844`, `412×915`): safe areas reais e `gap` na `bottom-nav`, topo compacto (`493px → 368px`), grid KPI 2 cols com destaque `Disponível` no topo (`order: -1`) e fechamento simétrico, **Bottom Sheets** com `16px` anti-zoom iOS, chips horizontais roláveis com altura garantida, filtros em 2 colunas, barra flex nas ações `.record-list`, gráficos ajustados e `scripts/ui-mobile-e2e.test.mjs`. |

## Arquitetura e restrições preservadas

- JavaScript puro sem framework de UI; `schemaVersion: 2`; valores em centavos inteiros; teto `MAX_PAYLOAD = 4_000_000` bytes UTF-8.
- Produção segue em **Vercel Functions Node.js 24 + Vercel Blob privado** (Neon/multiusuário permanece isolado na Trilha Infra P3).
- Zero novas dependências, zero APIs pagas, zero Open Finance e zero IA embutida.
- Service worker (`pwa/sw.js`) não armazena `/`, `/api/*` ou dados financeiros em cache; `localStorage` guarda apenas preferências visuais (`bolso-ui-preferences`, `bolso.passos.dispensados` e estado do menu lateral).
- Compatibilidade TWA Android (`android/`) preservada (`allowBackup="false"`, `usesCleartextTraffic="false"`).

## Evidências finais de build e testes (30/12/2026)

- `node scripts/build.mjs` + `node --check dist/server/index.js`: **OK** — `dist/server/index.js` com **453.556 / 530.000 bytes** (85,6%). *(Artefato restaurado localmente via `git checkout -- dist/server/index.js` para não versionar `dist/` nesta entrega.)*
- `node scripts/build-vercel.mjs`: **OK** — `public/index.html` com **415.987 / 500.000 bytes** (83,2%).
- Suíte completa (`npm test`, **40 arquivos** incluindo `scripts/ui-ux-evolution.test.mjs` e `scripts/ui-mobile-e2e.test.mjs`): **300/300 aprovados**, 0 falhas, 0 cancelados, 0 ignorados (`228,08 s`). Revalidação UI/mobile após ajustes finos (`M-01`, `M-02`, `D-01`..`D-03`): **24/24 aprovados** (`ui-mobile-e2e`, `ui-ux-evolution`, `a11y-axe`, `ui-theme-b`, `login-e2e`, `ui-padrao-e2e`).

## Auditoria independente (Sentinel + Argus)

Veredito global em `feat/roadmap-bolso-v2` (`01d2156`) vs `main` (`7765424`): **SEM VETO** nas 4 classes bloqueantes (`perda_de_dados`, `seguranca_privacidade`, `quebra_offline`, `metrica_enganosa`), sem achados **Críticos** ou **Altos**.

### Achados resolvidos na rodada de hardening (`G-01` a `G-09`)

- **G-01 (Médio — `metrica_enganosa`) [Resolvido]:** `spendingPace` retorna `dailyAverage: null` quando `!hasData`, expõe `previousHasData`/`previousCompareDays` e exibe `"Sem registros"` / `"Sem registros no mês anterior"` / janela comparada menor (ex.: `28 dias em 2026-02`).
- **G-02 (Médio — `perda_de_dados`) [Resolvido]:** `Recurrence.removeOccurrence` limpa `wishes[].linkedTransactionId` diretamente no domínio (`lib/finance-recurrence.js`).
- **G-03 (Médio — `perda_de_dados`) [Resolvido]:** `offerUndo` em `app.html` restaura `wishes[].linkedTransactionId` quando o usuário clica em **Desfazer** após excluir uma despesa vinculada.
- **G-04 (Médio — `metrica_enganosa`) [Resolvido]:** `share` fica `null` quando estornos tornam uma semana/categoria maior que o líquido total (evita `> 100%`), `spending-pace` sinaliza `hasRefundAdjustment` e `annualRetrospective` expõe `monthsWithExpense`.
- **G-05 (Baixo — `perda_de_dados`) [Resolvido]:** `Phase4.resolveWish` rejeita `mode: 'create-tx'` quando `w.status === 'purchased'` (exige **Reabrir** antes de registrar novamente).
- **G-06 (Baixo — `seguranca_privacidade`) [Resolvido]:** `worker/index.js` espelha `X-Frame-Options`, `Strict-Transport-Security`, `Referrer-Policy` e `Permissions-Policy` de `vercel.json`.
- **G-07 (Baixo — `metrica_enganosa`) [Resolvido]:** removido ramo morto em `lib/cards-view.js` e adicionado `aria-label="Reflexão de ..."` ao botão **Reflexão**.
- **G-08 (Baixo — `quebra_offline`) [Resolvido]:** `<meta name="theme-color">` em `pwa/offline.html` agora varia entre claro (`#193e36`) e escuro (`#111315`).
- **G-09 (Baixo — `perda_de_dados`) [Resolvido]:** `validatePhase4` e `resolveWish` (`mode: 'link-tx'`) rejeitam vincular `cardInvoiceId` como `linkedTransactionId`.

## Roteiro de homologação (Preview Vercel + Android físico)

1. **Preparação:** commitar o pacote `G-01`..`G-09` em `feat/roadmap-bolso-v2`, exportar um backup JSON de segurança pela produção atual e abrir uma URL de preview da Vercel (sem promover para produção). Para testar a interface mobile diretamente pelo PC sem alterar a CSP (`X-Frame-Options: DENY` / `frame-ancestors 'none'`), acesse `/mobile.html` (emitido exclusivamente em `VERCEL_ENV=preview` ou `MOBILE_PREVIEW=1` por `scripts/build-mobile-preview.mjs`).
2. **Visual e login (claro e escuro):**
   - Testar alternância de tema (`Sistema → Escuro → Claro`) na tela de login (`#loginTheme`) e dentro do app.
   - Conferir legibilidade dos cards, barra inferior com SVGs, foco visível e ausência de rolagem horizontal em 360px/390px.
3. **Fluxos Kakeibo (com dados sintéticos/backup de teste):**
   - Criar despesa via chips + sugestão local + reflexão recolhida e confirmar realização rápida (`✓`).
   - Criar compra planejada, concluir em `Registrar compra` (conferindo badge e diferença em centavos), excluir a despesa vinculada, testar **Desfazer** (vínculo restaurado) e excluir novamente (compra intacta sem órfão).
   - Registrar intenção/reflexão mensal em **Orçamentos** e validar escape de texto.
   - Abrir **Análises** e conferir **Ritmo de consumo**, **Hábitos de consumo** e **Retrospectiva anual** (incluindo mês/ano vazio e exportação `.txt`).
4. **Offline, PWA e APK TWA (Android físico):**
   - Ativar modo avião, recarregar e confirmar `/offline.html` no modo escuro (incluindo barra de status `#111315`) e bloqueio de salvamento offline.
   - Reconectar, confirmar instalação/atualização do PWA e abertura via APK TWA (`appfinanceiro-rust-six.vercel.app`) sem solicitar senha desnecessariamente.
5. **Critério de aprovação e rollback:** somente promover merge em `main` após todos os itens acima OK; em caso de regressão, fazer rollback na Vercel para `dpl_7cZ9Xsu44suEj43HKQhK4EGC8BhB` (`main` commit `7765424`, candidato anterior `c10ac54`).
