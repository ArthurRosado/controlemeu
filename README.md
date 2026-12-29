# Meu dinheiro — Painel financeiro

## Sobre

Aplicativo estático para organizar receitas, despesas, dívidas, serviços e metas financeiras. O painel não traz valores financeiros de exemplo: cada pessoa começa com os campos vazios e registra os próprios dados.

## Personalização e recursos

- Na configuração inicial, informe seu nome, objetivo principal, renda mensal e descrição e total dos gastos fixos e variáveis. Essas respostas criam lançamentos editáveis e alimentam o resumo e o plano mensal.
- Cadastre receitas, despesas, dívidas, serviços e depósitos usando os botões de cada seção.
- Defina nomes e valores para até dois objetivos na página **Metas**. Os depósitos e o progresso de cada objetivo são acompanhados separadamente.
- Na página **Personalizar**, altere os nomes das abas, oculte as áreas que não usa e reorganize a navegação. **Início** e **Personalizar** permanecem disponíveis.
- Monte o plano mensal com os valores e períodos que desejar.
- Os resumos e gráficos são calculados a partir dos dados cadastrados; quando ainda não há dados, os valores ficam em branco.
- Escolha entre tema claro e escuro.

## Como usar

1. Abra `index.html` em um navegador atualizado.
2. Responda às perguntas iniciais e selecione **Começar**.
3. Use a navegação lateral para abrir cada área e adicionar ou editar informações. Os lançamentos criados pelas respostas iniciais podem ser ajustados em **Movimentos**.
4. Altere o nome e o valor dos objetivos diretamente em **Metas**.
5. As alterações são salvas automaticamente no navegador.

## Armazenamento

O nome, as metas e os dados financeiros ficam no `localStorage` do navegador, na chave `meuDinheiroPersonalizado`. O tema é guardado separadamente. Os dados não são sincronizados entre aparelhos e podem ser removidos ao limpar os dados do navegador. Use o mesmo navegador e dispositivo para reencontrar suas informações.

## Tecnologias e arquivos

O projeto não precisa de instalação de dependências ou servidor.

- `index.html` — estrutura e conteúdo do painel.
- `styles.css` — aparência, responsividade e temas.
- `app.js` — dados, cálculos, renderização e persistência local.
- `README.md` — documentação e instruções de uso.

*TUDO IMAGINÁRIO*
