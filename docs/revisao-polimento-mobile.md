# Revisão de interface: controles, navegação e menu Mais

Base: `7765424`. O objetivo não foi redesenhar o Bolso, mas tornar a navegação previsível e deixar mais espaço para a informação financeira.

| Onde | Antes | Decisão |
| --- | --- | --- |
| Barra inferior | Símbolos tipográficos de estilos diferentes; a reticência ocupava mais espaço que os vizinhos. | Cinco destinos/ações originais, símbolos SVG de 21 px, reticência de três pontos contida e rótulos mantidos. Ao entrar num módulo secundário, Mais continua marcado. |
| Menu Mais | O primeiro botão praticamente encostava no título e todos os destinos tinham a mesma aparência. | 12 px entre título e primeira linha, 20 px entre grupos no celular. Linhas de pelo menos 48 px, ícone da mesma família da barra lateral, nome e seta discreta. |
| Fechar e instalar | Texto repetia o ícone. O foco automático podia projetar um tooltip sobre o título ao tocar em Instalar. | Botões apenas com símbolo, nome acessível e área de 44 × 44 px. A explicação de instalação continua no diálogo; o tooltip está disponível via mouse e teclado, sem interferir no toque. |
| Ações do dia a dia | Editar, excluir e outros atalhos usavam caracteres diferentes conforme a fonte. | Ícones locais com traço arredondado nos atalhos de lançamento, conta, reserva e arquivo; o texto das operações financeiras não foi removido. |

## O que serviu de referência

- O [YNAB](https://www.ynab.com/whats-new/set-up-ynab-at-your-own-pace) descreve correções de navegação com VoiceOver no menu More e nos títulos de seção. No Bolso, isso motivou a distinção entre a aba Mais e uma tela acessada por ela, em vez de oferecer apenas um destaque visual.
- No [Copilot Money](https://help.copilot.money/en/articles/6045480-dashboard-tab-overview), o Dashboard funciona como ponto de partida e as linhas das seções levam a telas detalhadas. No Bolso, preservamos o Início e demos às linhas do Mais uma indicação consistente de destino.
- As [diretrizes de botões da Apple](https://developer.apple.com/design/human-interface-guidelines/buttons) distinguem o símbolo visível da área que recebe o toque. O Bolso usa essa distinção com medidas CSS, sem importar ícones ou acrescentar dependências.

## Como conferir

Execute `npm test`, `npm run build` e `npm run build:vercel`. Para os testes em navegador, aponte `CHROME_PATH` para Chrome ou Chromium se o executável não for encontrado automaticamente.

O teste de regressão percorre os 13 módulos em 360, 390, 430 e 1280 px, nos dois temas, com uma resposta de API fictícia. Em celular verifica também o menu Mais, o tamanho das áreas de toque e dos ícones, modais, nomes acessíveis e o destaque do destino. A rolagem horizontal de tabelas dentro da própria região é válida; a página inteira não deve transbordar.

Os testes de navegador não substituem a instalação em Android/iOS físico nem uma sessão manual com TalkBack ou VoiceOver. Não houve mudança de paleta, autenticação, regras financeiras ou armazenamento.
