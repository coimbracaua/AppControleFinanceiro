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
| **Fase G** | *(pendente de commit)* | Auditoria independente final (**Sentinel + Argus**), rodada limpa completa de build e 38 arquivos de teste e documentação consolidada. |

## Arquitetura e restrições preservadas

- JavaScript puro sem framework de UI; `schemaVersion: 2`; valores em centavos inteiros; teto `MAX_PAYLOAD = 4_000_000` bytes UTF-8.
- Produção segue em **Vercel Functions Node.js 24 + Vercel Blob privado** (Neon/multiusuário permanece isolado na Trilha Infra P3).
- Zero novas dependências, zero APIs pagas, zero Open Finance e zero IA embutida.
- Service worker (`pwa/sw.js`) não armazena `/`, `/api/*` ou dados financeiros em cache; `localStorage` guarda apenas preferências visuais (`bolso-ui-preferences`, `bolso.passos.dispensados` e estado do menu lateral).
- Compatibilidade TWA Android (`android/`) preservada (`allowBackup="false"`, `usesCleartextTraffic="false"`).

## Evidências finais de build e testes (30/12/2026)

- `node scripts/build.mjs` + `node --check dist/server/index.js`: **OK** — `dist/server/index.js` com **432.717 / 530.000 bytes** (81,6%).
- `node scripts/build-vercel.mjs`: **OK** — `public/index.html` com **395.446 / 500.000 bytes** (79,1%).
- Suíte completa em execução limpa única (`node --test --test-concurrency=1`, 38 arquivos): **293/293 aprovados**, 0 falhas, 0 cancelados, 0 ignorados (155,6 s).

## Auditoria independente (Sentinel + Argus)

Veredito global em `feat/roadmap-bolso-v2` (`01d2156`) vs `main` (`7765424`): **SEM VETO** nas 4 classes bloqueantes (`perda_de_dados`, `seguranca_privacidade`, `quebra_offline`, `metrica_enganosa`), sem achados **Críticos** ou **Altos**.

### Melhorias futuras registradas (não bloqueadoras)

- **G-01 (Médio — `metrica_enganosa`):** em `spendingPace`, diferenciar mês passado vazio (`hasData === false`) de `R$ 0,00` nos cards e sinalizar quando a janela comparada do mês anterior for menor (ex.: mar/31 vs fev/28).
- **G-02 (Médio — `perda_de_dados`):** limpar `wishes[].linkedTransactionId` diretamente dentro de `Recurrence.removeOccurrence` (hoje protegido apenas na UI em `remove()`).
- **G-03 (Médio — `perda_de_dados`):** restaurar `wishes[].linkedTransactionId` quando o usuário acionar **Desfazer** (`offerUndo`) após excluir uma despesa vinculada.
- **G-04 (Médio — `metrica_enganosa`):** tratar exibição de `share > 100%` quando estornos reduzem o líquido semanal/categoria e opcionalmente exibir contagem de meses com despesa além de meses com qualquer registro.
- **G-05 (Baixo — `perda_de_dados`):** rejeitar `mode: 'create-tx'` em `Phase4.resolveWish` quando `w.status === 'purchased'` (a UI já oculta o botão).
- **G-06 (Baixo — `seguranca_privacidade`):** espelhar `X-Frame-Options`, `Strict-Transport-Security`, `Referrer-Policy` e `Permissions-Policy` em `worker/index.js`.
- **G-07 (Baixo — `metrica_enganosa`):** remover ramo morto em `lib/cards-view.js:15`, adicionar `aria-label` descritivo ao botão **Reflexão** e avaliar seção separada para reflexões de compras no cartão.
- **G-08 (Baixo — `quebra_offline`):** ajustar `<meta name="theme-color">` escuro em `pwa/offline.html`.
- **G-09 (Baixo — `perda_de_dados`):** rejeitar `cardInvoiceId` em `mode: 'link-tx'` no domínio `validatePhase4`/`resolveWish` (a UI já filtra).

## Checklist pré-publicação e rollback

Antes de eventual merge em `main` e deploy na Vercel:
1. Commitar a Fase G em `feat/roadmap-bolso-v2` e abrir preview/PR para inspeção visual.
2. Homologar manualmente em dispositivo físico Android (login, tema escuro Alternativa B, instalação/atualização PWA, offline e APK TWA).
3. Exportar backup JSON de segurança antes de promover.
4. **Rollback de produção:** manter referência da produção atual `dpl_7cZ9Xsu44suEj43HKQhK4EGC8BhB` (`main` commit `7765424`, candidato anterior `c10ac54`).
