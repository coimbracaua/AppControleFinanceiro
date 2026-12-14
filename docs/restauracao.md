# Restauração de backup do Bolso em ambiente isolado

## Antes de começar

1. Use uma conta sintética e uma origem separada de produção. Não use credenciais, dados ou arquivos pessoais em testes. Nunca carregue o backup em sites de validação externos.
2. Na Vercel, confirme o projeto, o endereço de teste, o ambiente, a proteção de acesso e o host autorizado para cadastro. [PREENCHER: passo específico do ambiente]
3. Verifique que o namespace de autenticação e de dados é exclusivo. No Blob, confirme armazenamento privado e prefixo de teste. No Neon, confirme o destino de teste e o isolamento do proprietário. Nunca aponte para produção. [PREENCHER: passo específico do ambiente]
4. Se o teste usar Neon, confirme retenção, ponto recuperável e procedimento de retorno do banco antes da restauração. [PREENCHER: passo específico do ambiente]
5. Interrompa outras edições no destino de teste. Se o destino não estiver vazio, guarde uma exportação anterior dele. Restaurar substitui os registros do destino. Um JSON do Bolso não restaura credenciais ou configuração do servidor.

## Obter e validar

1. Na origem de teste, anote em registro privado a data, o mês selecionado e os indicadores de Início. Confira o saldo realizado, o dinheiro reservado e o disponível para usar. Use os mesmos filtros e data de referência ao comparar.
2. Em Ajustes → Exportar backup, guarde o JSON fora do Git e de pastas compartilhadas. Não use o arquivo bruto do armazenamento como se fosse uma exportação.
3. Em um leitor JSON local, confira formato `bolso-v2` ou legado `bolso-v1` na propriedade `format`, com o objeto `data`. Compare os comprimentos de `accounts`, `transactions` e `goals`, além das coleções opcionais presentes, como cartões, assinaturas e dívidas. Conte os lançamentos realizados e previstos separadamente. Não copie registros para logs.
4. Verifique o hash contra o original se houver uma soma registrada. O importador limita o arquivo a 16 MB e também valida o tamanho da requisição compactada, o esquema e a consistência dos registros. Não edite ou trunque o arquivo para contornar uma rejeição.

## Restaurar e conferir

1. Confirme novamente o endereço isolado. Em Ajustes → Restaurar backup, escolha o JSON de teste e leia a confirmação de substituição. Cancele se houver dúvida sobre o destino.
2. Confirme a restauração. Se houver conflito de revisão, recarregue e investigue a mudança antes de repetir. Não force a gravação.
3. Recarregue a página, saia e entre novamente. Exporte o resultado, compare as contagens das coleções e verifique as datas e situações de uma amostra sintética. Para arquivos legados, considere a normalização do app.
4. Compare os três indicadores de Início com a origem, até o centavo. Disponível realizado deve ser o saldo realizado menos o reservado. Não substitua esses valores por projeções. Confira também os saldos por conta, os objetivos e as faturas em aberto.
5. Se houver divergência, preserve as duas cópias, suspenda o teste e investigue em isolamento. Para desfazer, use somente a cópia anterior do destino de teste. Registre a versão, a data e o resultado sem dados financeiros. Não promova o ambiente usado para o ensaio.
