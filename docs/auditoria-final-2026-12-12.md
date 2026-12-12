# Auditoria consolidada do Bolso — 12/12/2026

**Recomendação de adiar a publicação.** Avaliação local da branch feature/bolso-evolucao-financeira, base fe79112 com mudanças não commitadas. Somente dados sintéticos. Sem alterações no código, ambiente remoto ou dados reais.

## Achados reproduzidos

1. **Alta prioridade — backup válido pode ser irrestaurável.** Em app.html, linhas 145 e 148, a exportação usa JSON indentado e a restauração rejeita arquivos acima de 4.000.000 bytes. Um estado v2 validado com 10.000 receitas de um centavo, IDs numéricos em texto, descrições ASCII de 130 caracteres e categoria Outros gerou 3.019.011 bytes no corpo de gravação e 4.159.108 no backup. O arquivo permanece legível, mas a interface impede a recuperação. Exportar em formato compacto, alinhar limites em bytes UTF-8 entre interface e servidores e prever leitura controlada de backups indentados anteriores. Testar ida e volta no limite, incluindo acentos e o envelope de revisão. Conferir também lib/vercel-core.js:7, que retorna corpos já convertidos em objeto antes da verificação de tamanho, worker/index.js:13, que mede caracteres, e scripts/dev.mjs:17, que mede bytes.

2. **Prioridade média — assinatura ativa pode perder previsão em uma restauração inconsistente.** Em lib/finance-subscriptions.js, linhas 17 a 31, índices suprimidos contam como cobranças presentes. Com referência em 12/12/2026, criar assinatura mensal ativa de duas cobranças iniciada em 01/01/2027. Remover a segunda transação e definir skipped como [1]. O validador aceita o estado mesmo faltando a despesa de fevereiro. O cenário exige dados inconsistentes, sem evidência de ocorrência pelo fluxo normal. Para assinatura ativa, rejeitar índices suprimidos com data igual ou posterior à última ativação. Testar restauração e API preservando pausas passadas legítimas.

## Evidências e limites

- Suíte consolidada com 220 testes aprovados, sem falhas ou exclusões. Sintaxe do Worker, dependências diretas instaladas e git diff --check conferidos. Aviso de normalização de fim de linha no bundle. Builds Worker e Vercel já aprovados na fase 6.
- Fase 1 teve revisão de autenticação, origem, sessão, revisão concorrente e gravação condicional. Ensaio legado confirmou classificação de passado como realizado e futuro como previsto. A simulação de migração não equivale a backup de produção.
- Fase 2A teve parecer independente aprovado. Foram 13 testes e comparação diária de total, reservado e disponível durante 365 dias, com datas extremas na semana. A pendência de revisão anterior está encerrada.
- Fases 3 a 5 tiveram cobertura consolidada dos testes de cartões, dívidas, assinaturas, transferências, orçamento, reservas, simulações, indicadores, fechamento e importações. Os achados acima complementam as revisões anteriores.
- Fase 6 teve revisão independente aprovada. Nos ensaios anteriores, 14 telas sem rolagem horizontal da página em 320 px, navegação mobile em 390 px e menu lateral em 1280 px. Enter, Tab e Escape conferidos em diálogo, com retorno de foco. Contraste dos atalhos escuros corrigido de 1,63 para 5,19 por 1 e medido com a regra aplicada no navegador. A captura após recarga mostrou Escuro selecionado.
- Sem varredura atualizada de vulnerabilidades externas, homologação em produção, Neon real, instalação e atualização PWA, aparelho Android ou leitor de tela. O acompanhamento do tema automático no navegador ficou pendente por limite de uso. A verificação de dependências locais não certifica ausência de vulnerabilidades.

## Critério para nova avaliação

Corrigir os dois achados com regressões, validar restauração integral em ambiente isolado e repetir os testes afetados. Antes de uma publicação autorizada, conferir a versão exata a enviar, excluir artefatos locais de teste e assegurar cópia recuperável e plano de reversão. Nenhuma cópia de dados reais foi acessada.
