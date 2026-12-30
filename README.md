# Controle Meu

Aplicativo web para organizar as finanças pessoais. Ele começa sem valores financeiros pré-preenchidos e monta o painel com as informações registradas pela pessoa.

## O que o programa faz

- **Configuração inicial:** pergunta o nome, o objetivo principal, a renda mensal e a descrição e o total dos gastos fixos e variáveis. A renda e os totais informados viram lançamentos que podem ser editados em **Movimentos**.
- **Início:** mostra um resumo de receitas, despesas, saldo, dívidas e valores guardados, além de um gráfico e atalhos para as outras áreas.
- **Movimentos:** abre um formulário central para registrar entradas e saídas com data, descrição, tipo, categoria e valor. Os lançamentos aparecem no histórico recente e podem ser editados ou removidos.
- **Dívidas:** acompanha valor inicial, quanto já foi pago, saldo restante, vencimento e status.
- **Serviços:** registra atendimentos, valores, custos, deslocamento e status do pagamento. O painel calcula o valor recebido e o lucro dos serviços marcados como recebidos.
- **Cartões de crédito:** permite cadastrar até cinco cartões, escolher e editar suas cores, acompanhar faturas mensais, limites disponíveis estimados e vencimentos, marcar faturas como pagas e ver um gráfico de despesas por cartão. As compras também entram em Movimentos e no planejamento por categoria, sem contar o pagamento da fatura como uma segunda despesa.
- **Metas:** permite criar quantos objetivos quiser, personalizar nome, valor e prazo e acompanhar os depósitos. Calcula quanto guardar por mês e compara esse valor com a renda e as despesas registradas.
- **Plano mensal:** organiza renda, despesas, dívidas e depósitos por período e calcula o saldo planejado.
- **Planejamento financeiro mensal:** cria orçamentos por mês e categoria, compara os limites com as despesas registradas, mantém os meses anteriores e mostra alertas configuráveis quando os gastos se aproximam ou passam do limite.
- **Personalizar:** permite renomear abas, ocultar as áreas que não usa e reorganizar a navegação. **Início** e **Personalizar** ficam sempre disponíveis.
- **Aparência:** alterna entre os temas claro e escuro.

## Planejamento financeiro mensal

Na aba **Planejamento mensal**, selecione o mês e crie um planejamento. Cada mês mantém seu próprio orçamento total e suas categorias, então você pode voltar aos períodos anteriores sem misturar os valores.

Adicione categorias com limites, altere seus nomes e valores ou exclua as que não usa. O painel compara cada limite com as despesas do mesmo mês registradas em **Movimentos**. Ele mostra o total planejado e gasto, o saldo disponível, o percentual utilizado e uma barra de progresso por categoria. Despesas sem uma categoria planejada também aparecem separadas e continuam incluídas no total gasto do mês.

Os alertas padrão são emitidos em 50%, 80% e 100% do limite, além de um aviso quando o limite é ultrapassado. Em **Alertas de orçamento**, você pode mudar os percentuais, desativar os avisos na tela e escolher se o histórico recente aparece no **Início**. Cada categoria também pode desativar alertas ou usar percentuais próprios. O sistema registra os níveis já avisados para evitar repetição; ao alterar os limites ou percentuais, os níveis ficam disponíveis novamente.

O planejamento e o histórico de alertas são salvos junto aos dados existentes no `localStorage` deste navegador.

O gráfico de pizza **Gastos por categoria** resume as despesas do mês selecionado. Ele agrupa categorias ignorando diferenças de maiúsculas, minúsculas e acentos e atualiza quando um movimento é incluído, alterado ou removido.

## Como usar

### Central de movimentações

A aba **Movimentos** reúne receitas, despesas e transferências por mês, com filtros por período, categoria, conta, cartão, forma de pagamento, status e valor. O cadastro aceita despesas parceladas e recorrências, e cada registro pode ser editado, duplicado, liquidado, cancelado ou excluído com opção de desfazer. Categorias e contas podem ser mantidas na própria página.

Contas têm saldo inicial e o saldo disponível considera apenas lançamentos liquidados; pendências entram na projeção. Transferências atualizam as duas contas sem alterar receitas ou despesas. Ao pagar uma fatura, escolha a conta de saída: o sistema registra o débito bancário e o exclui de despesas e do orçamento, pois as compras já foram contabilizadas uma vez.

As exportações consideram os filtros atuais. CSV e OFX podem ser importados com prévia e detecção de duplicidades; o backup JSON inclui todos os dados que estão no navegador. A restauração substitui os dados locais atuais. O armazenamento continua sendo o `localStorage` deste navegador, sem sincronização entre dispositivos.

Os valores de movimentações são normalizados em centavos inteiros e os registros antigos recebem identificadores e status durante a migração automática. Testes de regras financeiras podem ser executados com `node --test tests/finance-core.test.js`.

Limitações atuais: comprovantes não são anexados porque o projeto não tem armazenamento de arquivos; os lançamentos parcelados são mensais e as faturas usam o mês da compra, sem cálculo de ciclo de fechamento. A importação aceita colunas CSV reconhecíveis e OFX padrão, sem editor de mapeamento de colunas.

1. Abra o site pelo [GitHub Pages](https://arthurrosado.github.io/controlemeu/) ou abra `index.html` localmente em um navegador atualizado.
2. Na primeira abertura, preencha a configuração inicial e selecione **Começar**.
3. Use as abas para registrar ou editar seus dados.
4. Personalize os nomes, a visibilidade e a ordem das abas na página **Personalizar**.

As alterações são salvas automaticamente no navegador.

## Armazenamento e privacidade

O nome, os objetivos, as preferências de navegação e os dados financeiros ficam no armazenamento local do navegador (`localStorage`). O tema também é salvo localmente. O aplicativo não sincroniza informações entre navegadores ou aparelhos. Ao abrir o site em um celular, será necessário preencher os dados nesse navegador; os dados cadastrados no computador não aparecem automaticamente.

## Tecnologias

O projeto é estático e não requer instalação de dependências.

- `index.html` — estrutura e conteúdo das páginas.
- `styles.css` — estilos, temas e layout responsivo.
- `app.js` — navegação, personalização, cálculos e armazenamento local.
- `README.md` — documentação do aplicativo.
