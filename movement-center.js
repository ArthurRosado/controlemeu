const MOVEMENT_PAGE_SIZE = 20;
const MOVEMENT_COLUMNS = [
  ['date', 'Data'], ['description', 'Descrição'], ['type', 'Tipo'], ['category', 'Categoria'],
  ['account', 'Conta ou cartão'], ['method', 'Pagamento'], ['status', 'Situação'], ['amount', 'Valor']
];
const MOVEMENT_METHODS = ['Pix', 'Dinheiro', 'Cartão de débito', 'Cartão de crédito', 'Boleto', 'Transferência bancária', 'Débito automático', 'Outro'];
let movementView = { month: '', quickType: 'all', page: 1, sort: 'date', direction: 'desc', selected: new Set(), filtered: [], period: [], pendingImport: [], pendingSeriesAction: null, undo: [] };
let movementUndoTimer;

function movementMoney(cents) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(FinanceCore.fromCents(cents));
}

function movementEscape(value) {
  return escapeHtml(value);
}

function movementCategoryFor(name) {
  const key = FinanceCore.slug(name);
  return state.categories.find((category) => FinanceCore.slug(category.name) === key);
}

function movementAccountName(id) {
  return state.accounts.find((account) => account.id === id)?.name || '';
}

function movementCardName(movement) {
  return state.creditCards.find((card) => card.id === movement.creditCardId)?.name || movement.creditCardName || '';
}

function movementPeriodRange() {
  const from = document.getElementById('movementDateFrom').value;
  const to = document.getElementById('movementDateTo').value;
  if (from || to) return { start: from || '0000-01-01', end: to || '9999-12-31', custom: true };
  const month = movementView.month || todayISO().slice(0, 7);
  const [year, monthNumber] = month.split('-').map(Number);
  const endDay = new Date(year, monthNumber, 0).getDate();
  return { start: `${month}-01`, end: `${month}-${String(endDay).padStart(2, '0')}`, custom: false };
}

function movementPeriodLabel(range) {
  if (range.custom) return `${range.start} — ${range.end}`;
  return new Date(`${movementView.month}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

function setMovementOptions(select, options, placeholder, selected = '') {
  if (!select) return;
  const current = selected || select.value;
  select.innerHTML = `${placeholder === null ? '' : `<option value="">${movementEscape(placeholder)}</option>`}${options.map((item) => `<option value="${movementEscape(item.value)}">${movementEscape(item.label)}</option>`).join('')}`;
  if (options.some((item) => String(item.value) === String(current))) select.value = current;
}

function renderMovementSelectors() {
  const activeCategories = state.categories.filter((category) => category.active !== false);
  const categoryOptions = activeCategories.map((category) => ({ value: category.name, label: `${category.icon || '•'} ${category.name}` }));
  setMovementOptions(document.getElementById('movementCategory'), categoryOptions, 'Selecione uma categoria');
  setMovementOptions(document.getElementById('movementFilterCategory'), categoryOptions, 'Todas as categorias');
  const subcategories = [...new Set(activeCategories.flatMap((category) => category.subcategories || []))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  setMovementOptions(document.getElementById('movementFilterSubcategory'), subcategories.map((name) => ({ value: name, label: name })), 'Todas');
  const accountOptions = state.accounts.filter((account) => account.active !== false).map((account) => ({ value: account.id, label: account.name }));
  setMovementOptions(document.getElementById('movementAccount'), accountOptions, 'Sem conta vinculada');
  setMovementOptions(document.getElementById('movementTransferSource'), accountOptions, 'Selecione a conta');
  setMovementOptions(document.getElementById('movementTransferDestination'), accountOptions, 'Selecione a conta');
  setMovementOptions(document.getElementById('movementFilterAccount'), accountOptions, 'Todas');
  const cardOptions = state.creditCards.filter((card) => card.active !== false).map((card) => ({ value: card.id, label: card.name }));
  setMovementOptions(document.getElementById('movementCreditCard'), cardOptions, 'Selecione um cartão');
  setMovementOptions(document.getElementById('movementFilterCard'), cardOptions, 'Todos');
  const paymentOptions = MOVEMENT_METHODS.map((method) => ({ value: method, label: method }));
  setMovementOptions(document.getElementById('movementPaymentMethod'), paymentOptions, 'Selecione a forma');
  setMovementOptions(document.getElementById('movementFilterMethod'), paymentOptions, 'Todos');
  updateMovementSubcategories();
}

function updateMovementSubcategories(selected = '') {
  const categoryName = document.getElementById('movementCategory')?.value;
  const category = movementCategoryFor(categoryName);
  const options = (category?.subcategories || []).map((name) => ({ value: name, label: name }));
  setMovementOptions(document.getElementById('movementSubcategory'), options, 'Sem subcategoria', selected);
}

function renderMovementManagement() {
  const categoryList = document.getElementById('movementCategoryList');
  if (categoryList) {
    categoryList.innerHTML = state.categories.map((category) => `
      <div class="movement-manager-row" data-category-id="${movementEscape(category.id)}">
        <span class="movement-category-icon" style="--category-color:${movementEscape(category.color || '#829096')}">${movementEscape(category.icon || '•')}</span>
        <label>Nome<input value="${movementEscape(category.name)}" maxlength="40" data-category-field="name"></label>
        <label>Ícone<input value="${movementEscape(category.icon || '•')}" maxlength="4" data-category-field="icon"></label>
        <label>Cor<input type="color" value="${movementEscape(category.color || '#829096')}" data-category-field="color"></label>
        <label>Subcategorias<input value="${movementEscape((category.subcategories || []).join(', '))}" data-category-field="subcategories"></label>
        <button type="button" class="subtlebtn" data-category-toggle="${movementEscape(category.id)}">${category.active === false ? 'Reativar' : 'Desativar'}</button>
      </div>
    `).join('');
  }

  const accountList = document.getElementById('movementAccountList');
  if (accountList) {
    const balances = FinanceCore.computeAccountBalances(state.accounts, state.movements);
    accountList.innerHTML = state.accounts.length ? state.accounts.map((account) => `
      <div class="movement-manager-row movement-account-row" data-account-id="${movementEscape(account.id)}">
        <label>Nome<input value="${movementEscape(account.name)}" data-account-field="name"></label>
        <label>Saldo inicial (R$)<input type="number" step="0.01" value="${FinanceCore.fromCents(account.initialBalanceCents || 0)}" data-account-field="initialBalance"></label>
        <strong>Saldo atual ${movementMoney(balances.get(account.id) || 0)}</strong>
        <button type="button" class="subtlebtn" data-account-toggle="${movementEscape(account.id)}">${account.active === false ? 'Reativar' : 'Desativar'}</button>
      </div>
    `).join('') : '<p class="muted">Adicione uma conta e informe o saldo inicial para calcular o saldo disponível.</p>';
  }

  const columns = document.getElementById('movementColumnSettings');
  if (columns) {
    columns.innerHTML = MOVEMENT_COLUMNS.map(([key, label]) => `
      <label class="movement-check"><input type="checkbox" data-movement-column-setting="${key}" ${state.movementSettings.visibleColumns.includes(key) ? 'checked' : ''}> ${label}</label>
    `).join('');
    document.getElementById('movementGroupByDateSetting').checked = Boolean(state.movementSettings.groupByDate);
    document.getElementById('movementShowValuesSetting').checked = state.movementSettings.showValues !== false;
  }

  const recurringList = document.getElementById('movementRecurrenceList');
  if (recurringList) {
    const rules = state.recurringRules || [];
    recurringList.innerHTML = rules.length ? rules.map((rule) => `
      <div class="movement-recurring-rule"><div><strong>${movementEscape(rule.template.description)}</strong><small>${movementEscape(rule.frequency)} · ${rule.unlimited ? 'sem data final' : `${rule.count || 'até'} repetições`}</small></div><span class="movement-status" data-status="${rule.active ? 'Agendado' : 'Cancelado'}">${rule.active ? 'Ativa' : 'Pausada'}</span><button class="subtlebtn" type="button" data-recurring-toggle="${movementEscape(rule.id)}">${rule.active ? 'Pausar' : 'Reativar'}</button><button class="subtlebtn" type="button" data-recurring-end="${movementEscape(rule.id)}">Encerrar</button></div>
    `).join('') : '<p class="muted">Nenhuma recorrência cadastrada.</p>';
  }
}

function renderMovementCenter() {
  const monthInput = document.getElementById('movementMonth');
  if (!monthInput) return;
  if (!movementView.month) movementView.month = todayISO().slice(0, 7);
  monthInput.value = movementView.month;
  document.getElementById('movementGroupByDate').checked = Boolean(state.movementSettings.groupByDate);
  document.getElementById('movementGroupByDateSetting').checked = Boolean(state.movementSettings.groupByDate);
  document.getElementById('movementShowValuesSetting').checked = state.movementSettings.showValues !== false;
  document.getElementById('movementToggleValues').textContent = state.movementSettings.showValues === false ? 'Mostrar valores' : 'Ocultar valores';
  renderMovementSelectors();
  renderMovementManagement();

  const range = movementPeriodRange();
  const period = state.movements.filter((movement) => movement.date >= range.start && movement.date <= range.end);
  movementView.period = period;
  const summary = FinanceCore.summarizePeriod(state.movements, state.accounts, range.start, range.end, todayISO());
  renderMovementIndicators(summary);
  renderMovementSummary(period, range);

  const filters = {
    search: document.getElementById('movementSearch').value.trim().toLocaleLowerCase('pt-BR'),
    type: document.getElementById('movementFilterType').value,
    category: document.getElementById('movementFilterCategory').value,
    subcategory: document.getElementById('movementFilterSubcategory').value,
    nature: document.getElementById('movementFilterNature').value,
    account: document.getElementById('movementFilterAccount').value,
    card: document.getElementById('movementFilterCard').value,
    method: document.getElementById('movementFilterMethod').value,
    status: document.getElementById('movementFilterStatus').value,
    minimum: document.getElementById('movementAmountMin').value,
    maximum: document.getElementById('movementAmountMax').value
  };
  let records = period.filter((movement) => {
    const status = FinanceCore.effectiveStatus(movement, todayISO());
    const value = FinanceCore.movementCents(movement);
    return (!movementView.quickType || movementView.quickType === 'all'
        || (movementView.quickType === 'income' && movement.type === 'Entrada')
        || (movementView.quickType === 'expense' && movement.type === 'Saída')
        || (movementView.quickType === 'transfer' && movement.type === 'Transferência'))
      && (!filters.search || `${movement.description} ${movement.notes}`.toLocaleLowerCase('pt-BR').includes(filters.search))
      && (!filters.type || movement.type === filters.type)
      && (!filters.category || movement.category === filters.category)
      && (!filters.subcategory || movement.subcategory === filters.subcategory)
      && (!filters.nature || movement.nature === filters.nature)
      && (!filters.account || movement.accountId === filters.account || movement.destinationAccountId === filters.account)
      && (!filters.card || movement.creditCardId === filters.card)
      && (!filters.method || movement.paymentMethod === filters.method)
      && (!filters.status || status === filters.status)
      && (!filters.minimum || value >= FinanceCore.toCents(filters.minimum))
      && (!filters.maximum || value <= FinanceCore.toCents(filters.maximum));
  });
  records.sort((a, b) => {
    let result = 0;
    if (movementView.sort === 'amount') result = FinanceCore.movementCents(a) - FinanceCore.movementCents(b);
    else result = String(a[movementView.sort] || '').localeCompare(String(b[movementView.sort] || ''), 'pt-BR', { numeric: true, sensitivity: 'base' });
    return movementView.direction === 'asc' ? result : -result;
  });
  movementView.filtered = records;
  movementView.page = Math.max(1, Math.min(movementView.page, Math.ceil(records.length / MOVEMENT_PAGE_SIZE) || 1));

  const filteredNet = records.reduce((sum, item) => sum + (item.isCardPayment ? 0 : item.type === 'Entrada' ? 1 : item.type === 'Saída' ? -1 : 0) * FinanceCore.movementCents(item), 0);
  document.getElementById('movementResultCount').textContent = `${records.length} de ${period.length} movimentações`;
  document.getElementById('movementFilteredTotal').textContent = `Resultado dos registros filtrados: ${movementMoney(filteredNet)}`;
  document.querySelectorAll('[data-movement-quick]').forEach((button) => button.classList.toggle('active', button.dataset.movementQuick === movementView.quickType));

  const start = (movementView.page - 1) * MOVEMENT_PAGE_SIZE;
  const pageRecords = records.slice(start, start + MOVEMENT_PAGE_SIZE);
  const desktop = document.querySelector('.movement-table-wrap');
  const mobile = document.getElementById('movementMobileList');
  const empty = document.getElementById('movementEmpty');
  desktop.hidden = !pageRecords.length;
  mobile.hidden = !pageRecords.length;
  empty.hidden = Boolean(pageRecords.length);
  document.getElementById('movementRows').innerHTML = renderMovementTableRows(pageRecords);
  mobile.innerHTML = pageRecords.map(renderMovementMobileCard).join('');
  applyMovementColumnVisibility();
  renderMovementPagination(records.length);
  renderMovementBulkControls();
}

function renderMovementIndicators(summary) {
  const indicators = [
    ['Receitas recebidas', movementMoney(summary.receivedIncomeCents), 'positive'],
    ['Despesas do período', movementMoney(summary.expenseCents), 'negative'],
    ['Resultado financeiro', movementMoney(summary.resultCents), summary.resultCents >= 0 ? 'positive' : 'negative'],
    ['Saldo disponível', summary.availableCents === null ? 'Cadastre uma conta' : movementMoney(summary.availableCents), ''],
    ['Compromissos pendentes', movementMoney(summary.pendingCommitmentCents), 'negative'],
    ['Receitas previstas', movementMoney(summary.expectedIncomeCents), ''],
    ['Saldo projetado', summary.projectedCents === null ? 'Cadastre uma conta' : movementMoney(summary.projectedCents), summary.projectedCents === null || summary.projectedCents >= 0 ? 'positive' : 'negative'],
    ['Movimentações', String(summary.count), '']
  ];
  document.getElementById('movementIndicators').innerHTML = indicators.map(([label, value, tone]) => `
    <article class="movement-indicator"><span>${label}</span><strong class="${tone}">${state.movementSettings.showValues === false && label !== 'Movimentações' ? '••••••' : value}</strong></article>
  `).join('');
  const percent = Math.max(0, summary.commitmentPercent);
  const level = percent >= 90 ? 'high' : percent >= 70 ? 'medium' : 'low';
  document.getElementById('movementCommitmentText').textContent = 'Comprometimento da renda';
  document.getElementById('movementCommitmentPercent').textContent = `${percent.toFixed(1)}%`;
  document.getElementById('movementCommitmentTrack').dataset.level = level;
  document.getElementById('movementCommitmentBar').style.width = `${Math.min(100, percent)}%`;
}

function renderMovementSummary(period, range) {
  const active = period.filter((item) => item.status !== 'Cancelado');
  const income = active.filter((item) => item.type === 'Entrada').reduce((sum, item) => sum + FinanceCore.movementCents(item), 0);
  const expenses = active.filter((item) => item.type === 'Saída' && !item.isCardPayment).reduce((sum, item) => sum + FinanceCore.movementCents(item), 0);
  const fixed = active.filter((item) => item.type === 'Saída' && !item.isCardPayment && item.nature === 'Fixa').reduce((sum, item) => sum + FinanceCore.movementCents(item), 0);
  const variable = active.filter((item) => item.type === 'Saída' && !item.isCardPayment && item.nature !== 'Fixa').reduce((sum, item) => sum + FinanceCore.movementCents(item), 0);
  const pending = active.filter((item) => item.type === 'Saída' && !item.isCardPayment && ['Pendente', 'Agendado', 'Atrasado'].includes(FinanceCore.effectiveStatus(item, todayISO()))).reduce((sum, item) => sum + FinanceCore.movementCents(item), 0);
  const counts = new Map();
  active.filter((item) => item.type === 'Saída' && !item.isCardPayment).forEach((item) => counts.set(item.category || 'Sem categoria', (counts.get(item.category || 'Sem categoria') || 0) + FinanceCore.movementCents(item)));
  const top = [...counts].sort((a, b) => b[1] - a[1])[0];
  const start = new Date(`${range.start}T12:00:00`); const end = new Date(`${range.end}T12:00:00`);
  const days = Math.max(1, Math.floor((end - start) / 86400000) + 1);
  const items = [['Receitas', movementMoney(income)], ['Despesas', movementMoney(expenses)], ['Resultado', movementMoney(income - expenses)], ['Despesas fixas', movementMoney(fixed)], ['Despesas variáveis', movementMoney(variable)], ['Despesas pendentes', movementMoney(pending)], ['Média diária de despesas', movementMoney(Math.round(expenses / days))], ['Maior categoria', top ? `${top[0]} · ${movementMoney(top[1])}` : '—']];
  document.getElementById('movementSummaryGrid').innerHTML = items.map(([label, value]) => `<div><span>${movementEscape(label)}</span><strong>${state.movementSettings.showValues === false ? '••••••' : movementEscape(value)}</strong></div>`).join('');
}

function movementStatusBadge(movement) {
  const status = FinanceCore.effectiveStatus(movement, todayISO());
  return `<span class="movement-status" data-status="${movementEscape(status)}">${movementEscape(status)}</span>`;
}

function movementCategoryMarkup(movement) {
  const category = movementCategoryFor(movement.category);
  return `<span class="movement-category-icon" style="--category-color:${movementEscape(category?.color || '#829096')}">${movementEscape(category?.icon || '•')}</span><span>${movementEscape(movement.category || 'Sem categoria')}${movement.subcategory ? `<small>${movementEscape(movement.subcategory)}</small>` : ''}</span>`;
}

function movementAccountMarkup(movement) {
  if (movement.type === 'Transferência') return `${movementEscape(movementAccountName(movement.accountId) || 'Conta não definida')} → ${movementEscape(movementAccountName(movement.destinationAccountId) || 'Conta não definida')}`;
  if (movement.creditCardId) return movementEscape(movementCardName(movement) || 'Cartão removido');
  return movementEscape(movementAccountName(movement.accountId) || '—');
}

function movementAmountMarkup(movement) {
  if (state.movementSettings.showValues === false) return '••••••';
  const cents = FinanceCore.movementCents(movement);
  const sign = movement.type === 'Entrada' ? '+' : movement.type === 'Saída' ? '−' : '↔';
  const tone = movement.type === 'Entrada' ? 'positive' : movement.type === 'Saída' ? 'negative' : '';
  return `<strong class="movement-amount ${tone}">${sign} ${movementMoney(cents)}</strong>`;
}

function movementActionsMarkup(movement) {
  if (movement.isCardPayment) return `<details class="movement-row-actions"><summary aria-label="Ações da movimentação">⋯</summary><div role="menu"><button type="button" data-movement-action="view" data-id="${movementEscape(movement.id)}">Visualizar pagamento</button></div></details>`;
  const status = FinanceCore.effectiveStatus(movement, todayISO());
  const settlementLabel = movement.type === 'Entrada' ? 'Marcar como recebido' : movement.type === 'Saída' ? 'Marcar como pago' : 'Marcar como concluída';
  return `<details class="movement-row-actions"><summary aria-label="Ações da movimentação">⋯</summary><div role="menu"><button type="button" data-movement-action="view" data-id="${movementEscape(movement.id)}">Visualizar detalhes</button><button type="button" data-movement-action="edit" data-id="${movementEscape(movement.id)}">Editar</button><button type="button" data-movement-action="duplicate" data-id="${movementEscape(movement.id)}">Duplicar</button>${status === 'Pendente' || status === 'Atrasado' || status === 'Agendado' ? `<button type="button" data-movement-action="settle" data-id="${movementEscape(movement.id)}">${settlementLabel}</button>` : ''}<button type="button" data-movement-action="recurrence" data-id="${movementEscape(movement.id)}">${movement.recurrenceId ? 'Editar série' : 'Tornar recorrente'}</button>${movement.installmentSeriesId ? `<button type="button" data-movement-action="installments" data-id="${movementEscape(movement.id)}">Visualizar parcelas</button>` : ''}${status !== 'Cancelado' ? `<button type="button" data-movement-action="cancel" data-id="${movementEscape(movement.id)}">Cancelar movimentação</button>` : ''}<button type="button" class="movement-action-danger" data-movement-action="delete" data-id="${movementEscape(movement.id)}">Excluir</button></div></details>`;
}

function movementRecordCells(movement) {
  const values = {
    date: movement.date ? new Date(`${movement.date}T12:00:00`).toLocaleDateString('pt-BR') : '—',
    description: `<strong>${movementEscape(movement.description)}</strong>${movement.notes ? `<small>${movementEscape(movement.notes)}</small>` : ''}${movement.installmentCount > 1 ? `<small>Parcela ${movement.installmentIndex}/${movement.installmentCount}</small>` : ''}`,
    type: movement.isCardPayment ? 'Pagamento de fatura' : movement.type === 'Entrada' ? 'Receita' : movement.type === 'Saída' ? 'Despesa' : 'Transferência',
    category: movement.type === 'Transferência' ? '—' : movementCategoryMarkup(movement),
    account: movementAccountMarkup(movement),
    method: movement.paymentMethod ? movementEscape(movement.paymentMethod) : '—',
    status: movementStatusBadge(movement),
    amount: movementAmountMarkup(movement)
  };
  return values;
}

function renderMovementTableRows(records) {
  const group = document.getElementById('movementGroupByDate').checked;
  let previousDate = '';
  return records.map((movement) => {
    const values = movementRecordCells(movement);
    let groupRow = '';
    if (group && movement.date !== previousDate) {
      groupRow = `<tr class="movement-date-group"><th colspan="10">${movement.date ? new Date(`${movement.date}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Sem data'}</th></tr>`;
      previousDate = movement.date;
    }
    return `${groupRow}<tr data-movement-id="${movementEscape(movement.id)}"><td><input type="checkbox" data-movement-select="${movementEscape(movement.id)}" ${movementView.selected.has(movement.id) ? 'checked' : ''} aria-label="Selecionar ${movementEscape(movement.description)}"></td>${MOVEMENT_COLUMNS.map(([key]) => `<td data-movement-column="${key}" class="${key === 'amount' ? 'movement-value-cell' : ''}">${values[key]}</td>`).join('')}<td>${movementActionsMarkup(movement)}</td></tr>`;
  }).join('');
}

function renderMovementMobileCard(movement) {
  const values = movementRecordCells(movement);
  return `<article class="movement-mobile-card" data-movement-id="${movementEscape(movement.id)}"><div class="movement-mobile-card-top"><label><input type="checkbox" data-movement-select="${movementEscape(movement.id)}" ${movementView.selected.has(movement.id) ? 'checked' : ''} aria-label="Selecionar ${movementEscape(movement.description)}"></label><span>${values.date}</span>${movementStatusBadge(movement)}</div><div class="movement-mobile-card-title">${values.description}</div><div class="movement-mobile-card-meta">${values.category}<span>${values.type}</span></div><div class="movement-mobile-card-bottom">${values.account}<span>${movementAmountMarkup(movement)}</span>${movementActionsMarkup(movement)}</div></article>`;
}

function applyMovementColumnVisibility() {
  const visible = new Set(state.movementSettings.visibleColumns || []);
  document.querySelectorAll('[data-movement-column]').forEach((cell) => { cell.hidden = !visible.has(cell.dataset.movementColumn); });
  document.querySelectorAll('[data-movement-sort]').forEach((button) => { button.closest('th').hidden = !visible.has(button.dataset.movementSort); });
}

function renderMovementPagination(count) {
  const pages = Math.ceil(count / MOVEMENT_PAGE_SIZE);
  const container = document.getElementById('movementPagination');
  if (pages <= 1) { container.innerHTML = ''; return; }
  container.innerHTML = `<button class="subtlebtn" type="button" data-movement-page="${movementView.page - 1}" ${movementView.page === 1 ? 'disabled' : ''}>Anterior</button><span>Página ${movementView.page} de ${pages}</span><button class="subtlebtn" type="button" data-movement-page="${movementView.page + 1}" ${movementView.page === pages ? 'disabled' : ''}>Próxima</button>`;
}

function renderMovementBulkControls() {
  const selectedCount = movementView.selected.size;
  const bar = document.getElementById('movementBulkActions');
  bar.hidden = selectedCount === 0;
  document.getElementById('movementSelectedCount').textContent = `${selectedCount} selecionada${selectedCount === 1 ? '' : 's'}`;
  const select = document.getElementById('movementBulkValue');
  const action = document.getElementById('movementBulkAction').value;
  const options = action === 'category'
    ? state.categories.filter((item) => item.active !== false).map((item) => ({ value: item.name, label: item.name }))
    : action === 'account'
      ? state.accounts.filter((item) => item.active !== false).map((item) => ({ value: item.id, label: item.name }))
      : action === 'status'
        ? ['Pago', 'Recebido', 'Pendente', 'Agendado', 'Cancelado'].map((value) => ({ value, label: value }))
        : [];
  select.hidden = !['category', 'account', 'status'].includes(action);
  setMovementOptions(select, options, 'Escolha o novo valor');
  document.getElementById('movementSelectAll').checked = movementView.filtered.length > 0
    && movementView.filtered.slice((movementView.page - 1) * MOVEMENT_PAGE_SIZE, movementView.page * MOVEMENT_PAGE_SIZE).every((item) => movementView.selected.has(item.id));
}

function movementFeedback(message, error = false) {
  const element = document.getElementById('movementFormFeedback');
  element.textContent = message;
  element.dataset.error = String(error);
}

function movementSetFormType() {
  const form = document.getElementById('movementForm');
  const type = form.elements.type.value;
  const cardId = form.elements.creditCardId.value;
  document.querySelectorAll('[data-movement-fields="classified"]').forEach((field) => { field.hidden = type === 'Transferência'; });
  document.querySelectorAll('[data-movement-fields="transfer"]').forEach((field) => { field.hidden = type !== 'Transferência'; });
  document.querySelectorAll('[data-movement-fields="expense"]').forEach((field) => { field.hidden = type !== 'Saída'; });
  document.getElementById('movementCardField').hidden = type !== 'Saída' || form.elements.paymentMethod.value !== 'Cartão de crédito';
  form.elements.category.required = type !== 'Transferência';
  form.elements.transferSourceAccountId.required = type === 'Transferência';
  form.elements.destinationAccountId.required = type === 'Transferência';
  form.elements.accountId.required = false;
  form.elements.selectedCreditCardId.value = cardId;
  document.querySelectorAll('[data-movement-fields] input, [data-movement-fields] select, [data-movement-fields] textarea').forEach((control) => {
    const group = control.closest('[data-movement-fields]')?.dataset.movementFields;
    control.disabled = group === 'classified' ? type === 'Transferência' : group === 'transfer' ? type !== 'Transferência' : type !== 'Saída';
  });
  form.elements.type.disabled = false;
  if (type === 'Entrada') form.elements.status.value = form.elements.status.value === 'Pago' ? 'Recebido' : form.elements.status.value;
  if (type === 'Saída') form.elements.status.value = form.elements.status.value === 'Recebido' ? 'Pago' : form.elements.status.value;
}

function movementBuildRecord(formData, old = null) {
  const type = formData.get('type');
  const amountCents = FinanceCore.toCents(formData.get('amount'));
  if (amountCents <= 0) throw new Error('Informe um valor maior que zero.');
  if (!String(formData.get('description') || '').trim()) throw new Error('Informe a descrição da movimentação.');
  if (!formData.get('date')) throw new Error('Informe a data da movimentação.');
  const record = {
    ...(old || {}), id: old?.id || FinanceCore.uniqueId(), type,
    description: String(formData.get('description')).trim(), amountCents,
    amount: FinanceCore.fromCents(amountCents), date: formData.get('date'),
    dueDate: formData.get('dueDate') || '', paidDate: formData.get('paidDate') || '',
    status: formData.get('status') || (type === 'Entrada' ? 'Recebido' : 'Pago'),
    category: type === 'Transferência' ? '' : formData.get('category') || '',
    subcategory: type === 'Transferência' ? '' : formData.get('subcategory') || '',
    nature: type === 'Saída' ? formData.get('nature') || 'Variável' : '',
    accountId: type === 'Transferência' ? formData.get('transferSourceAccountId') : formData.get('accountId') || '',
    destinationAccountId: type === 'Transferência' ? formData.get('destinationAccountId') : '',
    paymentMethod: type === 'Transferência' ? 'Transferência bancária' : formData.get('paymentMethod') || '',
    creditCardId: type === 'Saída' && formData.get('paymentMethod') === 'Cartão de crédito' ? formData.get('selectedCreditCardId') || old?.creditCardId || '' : '',
    notes: String(formData.get('notes') || '').trim(), updatedAt: new Date().toISOString()
  };
  if (type === 'Transferência' && (!record.accountId || !record.destinationAccountId || record.accountId === record.destinationAccountId)) {
    throw new Error('Escolha duas contas diferentes para a transferência.');
  }
  if (type === 'Saída' && record.paymentMethod === 'Cartão de crédito' && !record.creditCardId) throw new Error('Selecione o cartão de crédito.');
  if (type === 'Saída' && record.creditCardId) record.status = 'Pendente';
  return record;
}

function movementCreateInstallments(record, count) {
  const parts = FinanceCore.splitInstallmentCents(record.amountCents, count);
  if (count > record.amountCents) throw new Error('A quantidade de parcelas não pode gerar parcelas zeradas.');
  const seriesId = FinanceCore.uniqueId('installment');
  const rows = parts.map((amountCents, index) => {
    const date = FinanceCore.addFrequency(record.date, 'monthly', index);
    return { ...record, id: index === 0 ? record.id : FinanceCore.uniqueId(), amountCents,
      amount: FinanceCore.fromCents(amountCents), date, dueDate: date,
      installmentSeriesId: seriesId, installmentIndex: index + 1, installmentCount: count,
      status: index === 0 ? record.status : (date > todayISO() ? 'Agendado' : 'Pendente'), paidDate: index === 0 ? record.paidDate : '',
      description: `${record.description} (${index + 1}/${count})` };
  });
  state.installmentSeries.push({ id: seriesId, movementId: record.id, totalCents: record.amountCents, count, createdAt: new Date().toISOString() });
  return rows;
}

function movementCreateRecurrence(record, formData) {
  const frequency = formData.get('recurrenceFrequency');
  if (!frequency || record.type === 'Transferência') return [record];
  const unlimited = formData.get('recurrenceUnlimited') === 'on';
  const count = unlimited ? null : Math.max(1, Number(formData.get('recurrenceCount')) || (formData.get('recurrenceUntil') ? 240 : 1));
  if (!unlimited && !formData.get('recurrenceCount') && !formData.get('recurrenceUntil')) throw new Error('Informe a quantidade ou a data final da recorrência.');
  const id = record.recurrenceId || FinanceCore.uniqueId('recurrence');
  record.recurrenceId = id;
  const rule = { id, frequency, startDate: record.date, until: formData.get('recurrenceUntil') || '', count,
    unlimited, active: true, generatedThrough: record.date, template: { ...record } };
  state.recurringRules = state.recurringRules.filter((item) => item.id !== id);
  state.recurringRules.push(rule);
  return [record];
}

function movementGenerateRecurrences() {
  let changed = false;
  const horizon = FinanceCore.addFrequency(todayISO(), 'monthly', 12);
  state.recurringRules.forEach((rule) => {
    if (!rule.active || !rule.template) return;
    const existingDates = new Set(state.movements.filter((item) => item.recurrenceId === rule.id).map((item) => item.date));
    const already = existingDates.size;
    let index = 1;
    while (rule.unlimited || already + index <= Number(rule.count || 0)) {
      const date = FinanceCore.addFrequency(rule.startDate, rule.frequency, already + index - 1);
      if (!date || (rule.until && date > rule.until) || (!rule.unlimited && already + index > rule.count)) break;
      if (date > horizon) break;
      if (!existingDates.has(date)) {
        const dueDate = rule.template.dueDate ? FinanceCore.addFrequency(rule.template.dueDate, rule.frequency, already + index - 1) : '';
        state.movements.push({ ...rule.template, id: FinanceCore.uniqueId(), date, dueDate,
          status: date > todayISO() ? 'Agendado' : rule.template.type === 'Entrada' ? 'Pendente' : 'Pendente',
          paidDate: '', recurrenceId: rule.id });
        existingDates.add(date); changed = true;
      }
      index += 1;
      if (index > 240) break;
    }
    rule.generatedThrough = [...existingDates].sort().at(-1) || rule.startDate;
  });
  return changed;
}

function movementOpenForEdit(record, duplicate = false) {
  const form = document.getElementById('movementForm');
  form.reset();
  form.elements.id.value = duplicate ? '' : record.id;
  form.elements.type.value = record.type;
  form.elements.type.disabled = false;
  form.elements.description.value = duplicate ? `${record.description} (cópia)` : record.description;
  form.elements.amount.value = FinanceCore.fromCents(record.amountCents);
  form.elements.date.value = record.date;
  form.elements.dueDate.value = record.dueDate || '';
  form.elements.paidDate.value = duplicate ? '' : record.paidDate || '';
  form.elements.category.value = record.category || '';
  updateMovementSubcategories(record.subcategory || '');
  form.elements.nature.value = record.nature || 'Variável';
  form.elements.accountId.value = record.accountId || '';
  form.elements.transferSourceAccountId.value = record.accountId || '';
  form.elements.destinationAccountId.value = record.destinationAccountId || '';
  form.elements.paymentMethod.value = record.paymentMethod || '';
  form.elements.selectedCreditCardId.value = record.creditCardId || '';
  form.elements.creditCardId.value = record.creditCardId || '';
  form.elements.status.value = record.status || (record.type === 'Entrada' ? 'Recebido' : 'Pago');
  form.elements.installmentCount.value = '1';
  form.elements.recurrenceId.value = duplicate ? '' : record.recurrenceId || '';
  form.elements.installmentSeriesId.value = duplicate ? '' : record.installmentSeriesId || '';
  form.elements.notes.value = record.notes || '';
  form.elements.recurrenceFrequency.value = '';
  document.getElementById('movementSeriesScopeField').hidden = !(record.recurrenceId || record.installmentSeriesId);
  document.getElementById('movementModalTitle').textContent = duplicate ? 'Duplicar movimentação' : 'Editar movimentação';
  movementSetFormType();
  document.getElementById('movementModal').showModal();
}

function movementDownload(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function movementExport(records = movementView.filtered, format = 'csv') {
  const columns = ['date', 'description', 'type', 'category', 'subcategory', 'nature', 'amount', 'status', 'account', 'paymentMethod', 'notes'];
  const rows = records.map((item) => [item.date, item.description, item.type, item.category, item.subcategory, item.nature,
    FinanceCore.fromCents(item.amountCents).toFixed(2).replace('.', ','), FinanceCore.effectiveStatus(item, todayISO()),
    movementAccountName(item.accountId), item.paymentMethod, item.notes]);
  const csv = [columns.join(';'), ...rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(';'))].join('\r\n');
  const stamp = todayISO();
  if (format === 'xls') movementDownload(`movimentacoes-${stamp}.xls`, `\ufeff<table>${[columns, ...rows].map((row) => `<tr>${row.map((cell) => `<td>${movementEscape(cell)}</td>`).join('')}</tr>`).join('')}</table>`, 'application/vnd.ms-excel;charset=utf-8');
  else movementDownload(`movimentacoes-${stamp}.csv`, `\ufeff${csv}`, 'text/csv;charset=utf-8');
}

function movementParseCSV(text) {
  const lines = text.replace(/^\ufeff/, '').split(/\r?\n/).filter(Boolean);
  const delimiter = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ';' : ',';
  const parseLine = (line) => {
    const cells = []; let value = ''; let quoted = false;
    for (let index = 0; index < line.length; index += 1) {
      const char = line[index];
      if (char === '"' && line[index + 1] === '"' && quoted) { value += '"'; index += 1; }
      else if (char === '"') quoted = !quoted;
      else if (char === delimiter && !quoted) { cells.push(value); value = ''; }
      else value += char;
    }
    cells.push(value); return cells;
  };
  const headers = parseLine(lines.shift()).map((item) => item.trim().toLocaleLowerCase('pt-BR'));
  const find = (...names) => headers.findIndex((header) => names.some((name) => header.includes(name)));
  const indexes = { date: find('data', 'date'), description: find('descrição', 'descricao', 'memo', 'payee'), amount: find('valor', 'amount', 'quantia'), category: find('categoria', 'category'), type: find('tipo', 'type') };
  if (indexes.date < 0 || indexes.description < 0 || indexes.amount < 0) throw new Error('O arquivo precisa ter colunas de data, descrição e valor.');
  return lines.map((line) => {
    const cells = parseLine(line); const rawDate = cells[indexes.date]?.trim() || '';
    const date = /^\d{4}-\d\d-\d\d$/.test(rawDate) ? rawDate : /^\d\d[/. -]\d\d[/. -]\d{4}$/.test(rawDate) ? rawDate.replace(/[/. ]/g, '-').split('-').reverse().join('-') : '';
    const rawAmount = (cells[indexes.amount] || '').replace(/R\$|\s/gi, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
    const amountCents = FinanceCore.toCents(rawAmount);
    return { id: FinanceCore.uniqueId(), date, description: cells[indexes.description]?.trim() || '', type: indexes.type >= 0 ? FinanceCore.normalizeType(cells[indexes.type]) : (amountCents < 0 ? 'Saída' : 'Entrada'), amountCents: Math.abs(amountCents), amount: FinanceCore.fromCents(Math.abs(amountCents)), category: indexes.category >= 0 ? cells[indexes.category]?.trim() || '' : '', status: 'Pendente', paymentMethod: '', notes: '', accountId: '' };
  }).filter((item) => item.date && item.description && item.amountCents > 0);
}

function movementParseOFX(text) {
  return [...text.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)].map((match) => {
    const field = (name) => match[1].match(new RegExp(`<${name}>([^\\r\\n<]+)`, 'i'))?.[1]?.trim() || '';
    const rawDate = field('DTPOSTED').slice(0, 8); const rawAmount = Number(field('TRNAMT'));
    return { id: FinanceCore.uniqueId(), date: rawDate ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}` : '', description: field('NAME') || field('MEMO') || 'Movimentação OFX', amountCents: Math.abs(FinanceCore.toCents(rawAmount)), amount: Math.abs(rawAmount), type: rawAmount >= 0 ? 'Entrada' : 'Saída', status: 'Pendente', category: '', accountId: '', paymentMethod: 'Outro', notes: `OFX ${field('FITID')}` , externalId: field('FITID') };
  }).filter((item) => item.date && item.amountCents > 0);
}

function movementRenderImport(records) {
  movementView.pendingImport = records.map((movement) => ({ ...movement, duplicate: state.movements.some((existing) => (movement.externalId && existing.externalId === movement.externalId) || FinanceCore.duplicateKey(existing) === FinanceCore.duplicateKey(movement)) }));
  document.getElementById('movementImportSummary').textContent = `${records.length} registros lidos; ${movementView.pendingImport.filter((item) => item.duplicate).length} possível(is) duplicidade(s). Revise e confirme os registros válidos.`;
  document.getElementById('movementImportRows').innerHTML = movementView.pendingImport.slice(0, 200).map((item) => `<tr><td>${movementEscape(item.date)}</td><td>${movementEscape(item.description)}${item.duplicate ? ' · Possível duplicado' : ''}</td><td>${movementEscape(item.type)}</td><td>${movementMoney(item.amountCents)}</td><td>${movementEscape(item.category || 'Sem categoria')}</td></tr>`).join('');
  document.getElementById('movementImportFeedback').textContent = records.length > 200 ? 'A prévia mostra os primeiros 200 registros.' : '';
  document.getElementById('movementImportModal').showModal();
}

function movementShowDetails(record) {
  const rows = [['Tipo', record.type], ['Descrição', record.description], ['Valor', movementMoney(record.amountCents)], ['Data', record.date], ['Vencimento', record.dueDate || '—'], ['Situação', FinanceCore.effectiveStatus(record, todayISO())], ['Categoria', record.category || '—'], ['Conta/cartão', movementAccountMarkup(record)], ['Pagamento', record.paymentMethod || '—'], ['Observações', record.notes || '—']];
  document.getElementById('movementDetailContent').innerHTML = `<dl class="movement-detail-list">${rows.map(([key, value]) => `<div><dt>${movementEscape(key)}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
  document.getElementById('movementDetailModal').showModal();
}

function movementDelete(records) {
  const removed = state.movements.filter((item) => records.includes(item.id));
  if (!removed.length) return;
  if (!confirm(`Excluir ${removed.length} movimentação(ões)? Esta ação pode ser desfeita agora.`)) return;
  removed.filter((item) => item.isCardPayment).forEach((item) => { if (state.creditCardInvoices?.[item.cardInvoiceCardId]?.[item.cardInvoiceMonth]) state.creditCardInvoices[item.cardInvoiceCardId][item.cardInvoiceMonth] = { paid: false, paidAt: '' }; });
  state.movements = state.movements.filter((item) => !records.includes(item.id));
  movementView.undo = removed;
  saveState();
  const toast = document.getElementById('movementUndoToast'); toast.textContent = `${removed.length} movimentação(ões) excluída(s). Desfazer`;
  toast.hidden = false; clearTimeout(movementUndoTimer); movementUndoTimer = setTimeout(() => { toast.hidden = true; movementView.undo = []; }, 8000);
}

function initMovementCenter() {
  const form = document.getElementById('movementForm');
  if (!form || form.dataset.bound) return;
  form.dataset.bound = 'true';
  renderMovementCenter();
  if (movementGenerateRecurrences()) saveState();
  document.getElementById('movementMonth').addEventListener('change', (event) => { movementView.month = event.target.value; movementView.page = 1; renderMovementCenter(); });
  document.getElementById('movementPreviousMonth').addEventListener('click', () => { const date = new Date(`${movementView.month}-01T12:00:00`); date.setMonth(date.getMonth() - 1); movementView.month = date.toISOString().slice(0, 7); renderMovementCenter(); });
  document.getElementById('movementNextMonth').addEventListener('click', () => { const date = new Date(`${movementView.month}-01T12:00:00`); date.setMonth(date.getMonth() + 1); movementView.month = date.toISOString().slice(0, 7); renderMovementCenter(); });
  document.getElementById('movementCurrentMonth').addEventListener('click', () => { movementView.month = todayISO().slice(0, 7); document.getElementById('movementDateFrom').value = ''; document.getElementById('movementDateTo').value = ''; renderMovementCenter(); });
  document.querySelectorAll('#movementSearch, #movementFilterCategory, #movementFilterStatus, #movementDateFrom, #movementDateTo, #movementFilterType, #movementFilterSubcategory, #movementFilterNature, #movementFilterAccount, #movementFilterCard, #movementFilterMethod, #movementAmountMin, #movementAmountMax').forEach((input) => input.addEventListener('input', () => { movementView.page = 1; renderMovementCenter(); }));
  document.getElementById('movementCategory').addEventListener('change', () => updateMovementSubcategories());
  document.getElementById('movementFormType').addEventListener('change', movementSetFormType);
  document.getElementById('movementPaymentMethod').addEventListener('change', movementSetFormType);
  document.getElementById('movementGroupByDate').addEventListener('change', () => { state.movementSettings.groupByDate = document.getElementById('movementGroupByDate').checked; saveState(); });
  document.getElementById('movementToggleValues').addEventListener('click', () => { state.movementSettings.showValues = state.movementSettings.showValues === false; saveState(); });
  document.getElementById('movementClearFilters').addEventListener('click', () => { document.querySelectorAll('#page-movimentos input:not([type=checkbox]), #page-movimentos select').forEach((input) => { if (input.id !== 'movementMonth') input.value = ''; }); movementView.quickType = 'all'; renderMovementCenter(); });
  document.querySelectorAll('[data-movement-quick]').forEach((button) => button.addEventListener('click', () => { movementView.quickType = button.dataset.movementQuick; movementView.page = 1; renderMovementCenter(); }));
  document.addEventListener('click', (event) => {
    const sort = event.target.closest('[data-movement-sort]'); if (sort) { const key = sort.dataset.movementSort; movementView.direction = movementView.sort === key && movementView.direction === 'asc' ? 'desc' : 'asc'; movementView.sort = key; renderMovementCenter(); return; }
    const page = event.target.closest('[data-movement-page]'); if (page) { movementView.page = Number(page.dataset.movementPage); renderMovementCenter(); return; }
    const action = event.target.closest('[data-movement-action]'); if (!action) return;
    const record = state.movements.find((item) => item.id === action.dataset.id); if (!record) return;
    switch (action.dataset.movementAction) {
      case 'view': movementShowDetails(record); break;
      case 'edit': movementOpenForEdit(record); break;
      case 'duplicate': movementOpenForEdit(record, true); break;
      case 'settle': record.status = record.type === 'Entrada' ? 'Recebido' : 'Pago'; record.paidDate = todayISO(); saveState(); break;
      case 'cancel': if (confirm('Cancelar esta movimentação?')) { record.status = 'Cancelado'; saveState(); } break;
      case 'delete': movementDelete([record.id]); break;
      case 'installments': movementShowDetails({ ...record, notes: `${record.notes || ''} · ${state.movements.filter((item) => item.installmentSeriesId === record.installmentSeriesId).sort((a,b) => a.installmentIndex-b.installmentIndex).map((item) => `${item.installmentIndex}/${item.installmentCount}: ${item.date} ${movementMoney(item.amountCents)}`).join(' | ')}` }); break;
      case 'recurrence': movementOpenForEdit(record); document.getElementById('movementRecurrenceFields').open = true; break;
    }
  });
  document.addEventListener('change', (event) => {
    const selection = event.target.closest('[data-movement-select]');
    if (selection) { selection.checked ? movementView.selected.add(selection.dataset.movementSelect) : movementView.selected.delete(selection.dataset.movementSelect); renderMovementCenter(); }
    if (event.target.id === 'movementSelectAll') {
      const pageRecords = movementView.filtered.slice((movementView.page - 1) * MOVEMENT_PAGE_SIZE, movementView.page * MOVEMENT_PAGE_SIZE);
      pageRecords.forEach((item) => event.target.checked ? movementView.selected.add(item.id) : movementView.selected.delete(item.id)); renderMovementCenter();
    }
    const column = event.target.dataset.movementColumnSetting;
    if (column) { const visible = new Set(state.movementSettings.visibleColumns); event.target.checked ? visible.add(column) : visible.delete(column); state.movementSettings.visibleColumns = [...visible]; saveState(); }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault(); movementFeedback('');
    try {
      const data = new FormData(form); const old = state.movements.find((item) => item.id === data.get('id')) || null;
      const record = movementBuildRecord(data, old);
      if (record.creditCardId) {
        const invoiceMonth = record.date.slice(0, 7);
        state.creditCardInvoices[record.creditCardId] ||= {};
        if (state.creditCardInvoices[record.creditCardId][invoiceMonth]?.paid) state.creditCardInvoices[record.creditCardId][invoiceMonth] = { paid: false, paidAt: '' };
      }
      if (old && old.installmentSeriesId) {
        const scope = data.get('seriesScope') || 'this';
        const related = state.movements.filter((item) => item.installmentSeriesId === old.installmentSeriesId && (scope === 'all' || (scope === 'future' && item.installmentIndex >= old.installmentIndex) || item.id === old.id));
        related.forEach((item) => { item.description = record.description; item.category = record.category; item.subcategory = record.subcategory; item.nature = record.nature; item.paymentMethod = record.paymentMethod; item.accountId = record.accountId; });
      }
      if (old?.recurrenceId) {
        const scope = data.get('seriesScope') || 'this';
        const related = state.movements.filter((item) => item.recurrenceId === old.recurrenceId && (scope === 'all' || (scope === 'future' && item.date >= old.date) || item.id === old.id));
        related.forEach((item) => Object.assign(item, { description: record.description, amountCents: record.amountCents, amount: record.amount, category: record.category, subcategory: record.subcategory, nature: record.nature, accountId: record.accountId, paymentMethod: record.paymentMethod, notes: record.notes }));
        const rule = state.recurringRules.find((item) => item.id === old.recurrenceId);
        if (rule && (scope === 'all' || scope === 'future')) rule.template = { ...record, id: old.id, recurrenceId: old.recurrenceId };
      }
      const created = old ? [record] : movementCreateRecurrence(record, data);
      const installments = Number(data.get('installmentCount')) || 1;
      const rows = !old && record.type === 'Saída' && installments > 1 ? movementCreateInstallments(record, installments) : created;
      if (old) state.movements = state.movements.map((item) => item.id === old.id ? record : item);
      else state.movements.push(...rows);
      movementGenerateRecurrences();
      saveState();
      if (!old && data.get('saveAnother') === 'on') { form.reset(); form.elements.type.value = record.type; form.elements.date.value = todayISO(); movementSetFormType(); movementFeedback('Movimentação salva. Você já pode adicionar outra.'); form.elements.description.focus(); }
      else closeMovementModal();
    } catch (error) { movementFeedback(error.message || 'Não foi possível salvar a movimentação.', true); }
  });
  document.getElementById('closeMovementModal').addEventListener('click', closeMovementModal);
  document.getElementById('cancelMovement').addEventListener('click', closeMovementModal);
  document.getElementById('movementApplyBulk').addEventListener('click', () => {
    const action = document.getElementById('movementBulkAction').value; const value = document.getElementById('movementBulkValue').value;
    if (action === 'export') { movementExport(state.movements.filter((item) => movementView.selected.has(item.id))); return; }
    if (action === 'delete') { movementDelete([...movementView.selected]); movementView.selected.clear(); return; }
    if (!value) return;
    state.movements.filter((item) => movementView.selected.has(item.id)).forEach((item) => { if (action === 'category') item.category = value; if (action === 'account') item.accountId = value; if (action === 'status') item.status = value; });
    movementView.selected.clear(); saveState();
  });
  document.getElementById('movementBulkAction').addEventListener('change', renderMovementBulkControls);
  document.querySelectorAll('[data-movement-export]').forEach((button) => button.addEventListener('click', () => movementExport(movementView.filtered, button.dataset.movementExport)));
  document.getElementById('movementBackupExport').addEventListener('click', () => movementDownload(`controlemeu-backup-${todayISO()}.json`, JSON.stringify(state, null, 2), 'application/json;charset=utf-8'));
  document.getElementById('movementBackupFile').addEventListener('change', async (event) => {
    const file = event.target.files[0]; if (!file) return;
    try { const imported = JSON.parse(await file.text()); if (!Array.isArray(imported.movements)) throw new Error('Backup inválido: lista de movimentações ausente.'); if (!confirm('Restaurar backup completo? Os dados atuais deste navegador serão substituídos.')) return; state = FinanceCore.migrateState(imported); saveState(); }
    catch (error) { document.getElementById('movementMaintenanceFeedback').textContent = error.message; }
    finally { event.target.value = ''; }
  });
  document.getElementById('movementImportFile').addEventListener('change', async (event) => {
    const file = event.target.files[0]; if (!file) return;
    try { const content = await file.text(); const records = /<OFX|<OFX>/i.test(content) ? movementParseOFX(content) : movementParseCSV(content); movementRenderImport(records); }
    catch (error) { document.getElementById('movementMaintenanceFeedback').textContent = error.message; }
    finally { event.target.value = ''; }
  });
  document.getElementById('confirmMovementImport').addEventListener('click', () => {
    const valid = movementView.pendingImport.filter((item) => !item.duplicate); state.movements.push(...valid); saveState(); document.getElementById('movementImportModal').close(); document.getElementById('movementMaintenanceFeedback').textContent = `${valid.length} movimentação(ões) importada(s).`;
  });
  document.getElementById('movementCategoryForm').addEventListener('submit', (event) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); const name = String(data.get('name')).trim();
    if (movementCategoryFor(name)) { document.getElementById('movementMaintenanceFeedback').textContent = 'Essa categoria já existe.'; return; }
    state.categories.push({ id: FinanceCore.uniqueId('category'), name, icon: data.get('icon') || '•', color: data.get('color'), subcategories: String(data.get('subcategories') || '').split(',').map((item) => item.trim()).filter(Boolean), active: true }); event.currentTarget.reset(); saveState();
  });
  document.getElementById('movementAccountForm').addEventListener('submit', (event) => {
    event.preventDefault(); const data = new FormData(event.currentTarget); state.accounts.push({ id: FinanceCore.uniqueId('account'), name: String(data.get('name')).trim(), type: data.get('type'), initialBalanceCents: FinanceCore.toCents(data.get('initialBalance')), active: true }); event.currentTarget.reset(); saveState();
  });
  document.addEventListener('change', (event) => {
    const categoryRow = event.target.closest('[data-category-id]');
    if (categoryRow && event.target.dataset.categoryField) { const item = state.categories.find((entry) => entry.id === categoryRow.dataset.categoryId); if (!item) return; const field = event.target.dataset.categoryField; const previousName = item.name; item[field] = field === 'subcategories' ? event.target.value.split(',').map((name) => name.trim()).filter(Boolean) : event.target.value; if (field === 'name') state.movements.filter((movement) => movement.category === previousName).forEach((movement) => { movement.category = item.name; }); saveState(); }
    const accountRow = event.target.closest('[data-account-id]');
    if (accountRow && event.target.dataset.accountField) { const item = state.accounts.find((entry) => entry.id === accountRow.dataset.accountId); const field = event.target.dataset.accountField; if (field === 'initialBalance') item.initialBalanceCents = FinanceCore.toCents(event.target.value); else item[field] = event.target.value; saveState(); }
    const toggleCategory = event.target.closest('[data-category-toggle]'); if (toggleCategory) { const item = state.categories.find((entry) => entry.id === toggleCategory.dataset.categoryToggle); item.active = item.active === false; saveState(); }
    const toggleAccount = event.target.closest('[data-account-toggle]'); if (toggleAccount) { const item = state.accounts.find((entry) => entry.id === toggleAccount.dataset.accountToggle); item.active = item.active === false; saveState(); }
    const toggleRecurrence = event.target.closest('[data-recurring-toggle]'); if (toggleRecurrence) { const item = state.recurringRules.find((entry) => entry.id === toggleRecurrence.dataset.recurringToggle); item.active = !item.active; saveState(); }
    const endRecurrence = event.target.closest('[data-recurring-end]'); if (endRecurrence) { const item = state.recurringRules.find((entry) => entry.id === endRecurrence.dataset.recurringEnd); item.active = false; item.until = todayISO(); saveState(); }
    if (event.target.id === 'movementGroupByDateSetting') { state.movementSettings.groupByDate = event.target.checked; saveState(); }
    if (event.target.id === 'movementShowValuesSetting') { state.movementSettings.showValues = event.target.checked; saveState(); }
  });
  document.getElementById('movementUndoToast').addEventListener('click', () => { state.movements.push(...movementView.undo); movementView.undo.filter((item) => item.isCardPayment).forEach((item) => { state.creditCardInvoices[item.cardInvoiceCardId] ||= {}; state.creditCardInvoices[item.cardInvoiceCardId][item.cardInvoiceMonth] = { paid: true, paidAt: new Date().toISOString() }; }); movementView.undo = []; document.getElementById('movementUndoToast').hidden = true; clearTimeout(movementUndoTimer); saveState(); });
  document.querySelectorAll('[data-close-dialog]').forEach((button) => button.addEventListener('click', () => document.getElementById(button.dataset.closeDialog).close()));
}

document.addEventListener('DOMContentLoaded', initMovementCenter, { once: true });
