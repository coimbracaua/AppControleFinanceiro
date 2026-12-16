# Bolso por convite

Apenas o preview de codex/neon-multiusuario-convites usa BOLSO_PREVIEW_URL. A variável é exclusiva da branch. O banco bolso_convites fica separado do armazenamento anterior. Instale scripts/convites.sql uma vez em banco vazio com um papel dedicado bolso_runtime sem privilégios administrativos. Aplique scripts/convites-acessos.sql como proprietário em bolso_convites antes de publicar esta versão. A migração é repetível e não exclui registros. Nunca dê ao aplicativo a conexão do proprietário.

O primeiro acesso exige um único registro de propósito owner em bolso.links, com UUID, e-mail vazio, SHA-256 de 32 bytes aleatórios representados em hexadecimal e expiração curta. O link privado usa /#invite= seguido do segredo hexadecimal. A primeira pessoa que tiver o link poderá definir o e-mail de administrador. Não publique o link nem registre seu conteúdo. Para reemitir, confirme a ausência de administrador e substitua o registro anterior. Não existe cadastro público.

## Uso

- Em Ajustes, abra Minha conta e acessos. Informe o e-mail, gere o convite e entregue o link à pessoa por um canal privado verificado. A entrega é manual. O link expira em 48 horas e um novo invalida o anterior.
- Abra o convite em uma janela sem sessão ativa. Cadastre nome, e-mail correspondente e senha de 12 a 128 caracteres. A posse do link e o conhecimento do e-mail permitem criar a conta.
- Para recuperar a senha de um convidado, verifique sua identidade antes de gerar o link de 30 minutos. Quem recebe esse link pode assumir a conta. O administrador tem esse poder indireto. Não existe leitura administrativa das finanças no painel.
- Ao suspender ou encerrar as sessões, o próximo pedido exige nova autenticação. Uma tela já carregada pode continuar visível até recarregar. Em dispositivo compartilhado, saia e feche as abas. Os arquivos exportados continuam no dispositivo.
- Em Minha conta e acessos, confirme a senha para gerar um código pessoal. Guarde-o fora do Bolso. O banco armazena apenas o resumo criptográfico. O código vence em 180 dias. Gerar outro, trocar a senha ou suspender a conta invalida o anterior.
- Na tela de login, use Esqueci minha senha com o e-mail, código e nova senha. Entre novamente e gere outro código. Todas as sessões anteriores perdem acesso. Sem código, o administrador depende de procedimento manual do operador do banco.
- Para excluir um convidado, suspenda a conta, abra Excluir definitivamente, digite o e-mail do convidado e a sua senha de administrador. Confirme a remoção. A operação é atômica e remove o perfil, sessões, links, finanças e histórico de importações do banco ativo. As cópias exportadas e a retenção de backups do provedor não são afetadas. Um novo convite cria um perfil vazio com outro identificador. Não há envio de e-mail, MFA ou migração automática do usuário anterior.

## Antes de produção

Validar retenção e limpeza de sessões, monitoramento, política de privacidade, backup e restauração isolada. Preparar vinculação explícita do proprietário antigo com verificação de titularidade. Não promover este preview diretamente. A ativação depende de revisão e autorização separadas. Reverter o preview exige retirar o alias ou restaurar uma versão compatível, preservando o banco novo.
