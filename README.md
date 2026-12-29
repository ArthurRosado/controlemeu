# Meu dinheiro — Painel financeiro 2027

## Ideia do projeto

O **Meu dinheiro** é um painel pessoal para ajudar um jovem a enxergar melhor o que recebe, o que gasta, quais dívidas precisa acompanhar e como pode avançar em direção aos próprios objetivos. A proposta é deixar o controle financeiro claro e acolhedor, sem tratar renda eventual como garantida e sem misturar a reserva de emergência com o dinheiro planejado para a moto.

O painel parte dos dados do planejamento informado para 2027. Os campos são editáveis para que a pessoa substitua estimativas pelos valores e datas reais conforme o ano avança.

## O que o site oferece

- **Início:** resumo de entradas, despesas, saldo, dívidas e reserva, com gráfico anual e atalhos para as áreas principais.
- **Movimentos:** registro de receitas e despesas por data, descrição, tipo, categoria e valor.
- **Dívidas:** acompanhamento do valor inicial, valor pago, saldo, vencimento e status de cada compromisso.
- **Serviços:** controle de atendimentos de informática, clientes, valor cobrado, custos, deslocamento e pagamento. O lucro líquido é calculado a partir desses campos.
- **Metas:** acompanhamento separado da reserva financeira de R$ 5.000 e da meta da moto de aproximadamente R$ 20.000.
- **Plano 2027:** previsão mensal de salário, renda extra recebida, despesas, dívidas, depósitos na reserva e saldo planejado.

## Dados iniciais

O painel começa com salário líquido mensal de R$ 800, faculdade de R$ 250 e academia de R$ 60. As despesas fixas somam R$ 310 por mês. O limite de R$ 50 para pequenos gastos com alimentação aparece como orientação; ele não é lançado como despesa automaticamente.

As dívidas começam com Itaú (R$ 300), Nubank (R$ 805,42 no total informado) e quatro parcelas estimadas de R$ 100 da placa de vídeo. As faturas de janeiro e fevereiro do Nubank já fazem parte dos R$ 805,42 e não são somadas de novo. Como não foram fornecidas as datas reais das quatro parcelas da placa, os meses iniciais são sugestões editáveis.

A renda de serviços começa zerada. Um serviço estimado em R$ 100 não é incluído como renda até ser registrado e marcado como recebido.

## Como usar

1. Abra `index.html` em um navegador atualizado.
2. Use a navegação lateral (ou a faixa de navegação no celular) para abrir uma área.
3. Edite diretamente os campos ou use os botões de novo lançamento, atendimento, dívida ou depósito.
4. Saia do campo editado para confirmar a alteração. O indicador no topo mostra quando os dados foram salvos no navegador.
5. Atualize datas e valores estimados à medida que confirmar as informações reais.

## Tecnologias e estrutura

O projeto é uma página estática, sem instalação de dependências, servidor ou conta de usuário. A estrutura da página fica em `index.html`, os estilos em `styles.css` e a lógica em `app.js`. O CSS controla o visual responsivo e os temas claro e escuro; o JavaScript renderiza as tabelas, calcula indicadores, atualiza o gráfico e alterna o tema.

A aparência escolhida (clara ou escura) também fica lembrada no navegador, separada dos dados financeiros. Os dados ficam no `localStorage` do navegador com a chave `meuDinheiro2027`. Assim, costumam continuar disponíveis ao fechar e reabrir o site no mesmo navegador e dispositivo. Eles não são sincronizados entre aparelhos e podem ser removidos ao limpar os dados do navegador. Para não perder o histórico, evite o modo privado e faça cópias do arquivo ou dos dados importantes. O comportamento do armazenamento pode variar quando a página é aberta diretamente como arquivo local; se o navegador não mantiver os dados, abra o projeto sempre pelo mesmo navegador e local.

## Limites do planejamento

O painel organiza informações pessoais, mas não consulta bancos nem confirma vencimentos. Valores identificados como estimados e datas sugeridas devem ser conferidos antes de marcar pagamentos. O saldo dos movimentos considera somente receitas e despesas registradas nessa área; dívidas são acompanhadas em separado para evitar que sejam contadas duas vezes. Transporte não recebe valor inicial porque o custo ainda não foi informado.

## Arquivos

- `index.html` — estrutura da página e ligações para os arquivos de estilo e lógica.
- `styles.css` — estilos, responsividade e paleta dos temas.
- `app.js` — comportamento, cálculos, gráficos, salvamento e alternância de tema.
- `README.md` — visão geral, regras dos dados iniciais e instruções de uso.


*TUDO IMAGINÁRIO*
