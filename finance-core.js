(function (root, factory) {
  const core = factory();
  if (typeof module === 'object' && module.exports) module.exports = core;
  if (root) root.FinanceCore = core;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const DEFAULT_CATEGORIES = [
    ['Alimentação', '🍽', '#e59b40'], ['Moradia', '⌂', '#5d8fba'], ['Transporte', '↗', '#8a72b8'],
    ['Educação', '▤', '#4e9c85'], ['Saúde', '+', '#d65e50'], ['Lazer', '✦', '#c36b92'],
    ['Compras', '▣', '#bd8050'], ['Assinaturas', '↻', '#6f87a3'], ['Serviços', '⚙', '#687b69'],
    ['Impostos', '▥', '#9a7047'], ['Outros', '•', '#829096'], ['Renda', '＋', '#4e9c85'],
    ['Fixa', '▤', '#5d8fba'], ['Variável', '↗', '#c28a24']
  ].map(([name, icon, color]) => ({ id: `category-${slug(name)}`, name, icon, color, subcategories: [], active: true }));

  function slug(value) {
    return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sem-nome';
  }

  function toCents(value) {
    if (typeof value === 'string') {
      const cleaned = value.trim().replace(/\s/g, '').replace(/R\$/i, '');
      if (!cleaned) return 0;
      const normalized = cleaned.includes(',')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned;
      const parsed = Number(normalized);
      return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? Math.round(parsed * 100) : 0;
  }

  function fromCents(value) {
    return (Number.isSafeInteger(Number(value)) ? Number(value) : 0) / 100;
  }

  function movementCents(movement) {
    if (Number.isSafeInteger(movement?.amountCents)) return movement.amountCents;
    return toCents(movement?.amount);
  }

  function movementAmount(movement) {
    return fromCents(movementCents(movement));
  }

  function uniqueId(prefix = 'movement') {
    const random = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    return `${prefix}-${random}`;
  }

  function normalizeType(type) {
    const value = String(type || '').trim().toLocaleLowerCase('pt-BR');
    if (value === 'entrada' || value === 'receita') return 'Entrada';
    if (value === 'transferência' || value === 'transferencia') return 'Transferência';
    return 'Saída';
  }

  function normalizeMovement(movement, index = 0) {
    const type = normalizeType(movement.type);
    const amountCents = movementCents(movement);
    const legacyStatus = type === 'Entrada' ? 'Recebido' : type === 'Saída' && movement.creditCardId ? 'Pendente' : 'Pago';
    return {
      ...movement,
      id: movement.id || uniqueId(`movement-${index + 1}`),
      type,
      amountCents,
      amount: fromCents(amountCents),
      status: movement.status || legacyStatus,
      dueDate: movement.dueDate || '',
      paidDate: movement.paidDate || '',
      category: movement.category || '',
      subcategory: movement.subcategory || '',
      nature: movement.nature || (movement.category === 'Fixa' ? 'Fixa' : 'Variável'),
      accountId: movement.accountId || '',
      destinationAccountId: movement.destinationAccountId || '',
      paymentMethod: movement.paymentMethod || (movement.creditCardId ? 'Cartão de crédito' : ''),
      notes: movement.notes || '',
      recurrenceId: movement.recurrenceId || '',
      installmentSeriesId: movement.installmentSeriesId || '',
      externalId: movement.externalId || ''
    };
  }

  function migrateState(state) {
    state.schemaVersion = Math.max(Number(state.schemaVersion) || 0, 2);
    state.movements = (Array.isArray(state.movements) ? state.movements : []).map(normalizeMovement);
    state.accounts = Array.isArray(state.accounts) ? state.accounts : [];
    state.recurringRules = Array.isArray(state.recurringRules) ? state.recurringRules : [];
    state.installmentSeries = Array.isArray(state.installmentSeries) ? state.installmentSeries : [];
    state.categories = Array.isArray(state.categories) ? state.categories : [];
    DEFAULT_CATEGORIES.forEach((category) => {
      if (!state.categories.some((existing) => slug(existing.name) === slug(category.name))) state.categories.push({ ...category, subcategories: [] });
    });
    state.movements.forEach((movement) => {
      if (!movement.category || state.categories.some((category) => slug(category.name) === slug(movement.category))) return;
      state.categories.push({ id: `category-${slug(movement.category)}`, name: movement.category, icon: '•', color: '#829096', subcategories: [], active: true });
    });
    state.movementSettings ||= { visibleColumns: ['date', 'description', 'type', 'category', 'account', 'method', 'status', 'amount'], showValues: true, groupByDate: false };
    state.movementSettings.visibleColumns ||= ['date', 'description', 'type', 'category', 'account', 'method', 'status', 'amount'];
    return state;
  }

  function effectiveStatus(movement, today) {
    if (movement.status === 'Cancelado') return 'Cancelado';
    if (['Pendente', 'Agendado'].includes(movement.status) && movement.dueDate && movement.dueDate < today) return 'Atrasado';
    return movement.status || (movement.type === 'Entrada' ? 'Recebido' : 'Pago');
  }

  function isCanceled(movement) {
    return movement.status === 'Cancelado';
  }

  function isSettled(movement) {
    if (movement.type === 'Entrada') return movement.status === 'Recebido';
    return movement.status === 'Pago';
  }

  function computeAccountBalances(accounts, movements, beforeDate = '') {
    const balances = new Map((accounts || []).map((account) => [account.id, Number.isSafeInteger(account.initialBalanceCents)
      ? account.initialBalanceCents
      : toCents(account.initialBalance)]));
    (movements || []).forEach((movement) => {
      if (isCanceled(movement) || !isSettled(movement) || (beforeDate && movement.date >= beforeDate)) return;
      const cents = movementCents(movement);
      if (movement.type === 'Entrada' && movement.accountId && balances.has(movement.accountId)) {
        balances.set(movement.accountId, balances.get(movement.accountId) + cents);
      } else if (movement.type === 'Saída' && !movement.creditCardId && movement.accountId && balances.has(movement.accountId)) {
        balances.set(movement.accountId, balances.get(movement.accountId) - cents);
      } else if (movement.type === 'Transferência') {
        if (movement.accountId && balances.has(movement.accountId)) balances.set(movement.accountId, balances.get(movement.accountId) - cents);
        if (movement.destinationAccountId && balances.has(movement.destinationAccountId)) balances.set(movement.destinationAccountId, balances.get(movement.destinationAccountId) + cents);
      }
    });
    return balances;
  }

  function summarizePeriod(movements, accounts, startDate, endDate, today) {
    const periodMovements = (movements || []).filter((movement) => movement.date >= startDate && movement.date <= endDate && !isCanceled(movement));
    const receivedIncome = periodMovements.filter((movement) => movement.type === 'Entrada' && effectiveStatus(movement, today) === 'Recebido')
      .reduce((sum, movement) => sum + movementCents(movement), 0);
    const expectedIncome = periodMovements.filter((movement) => movement.type === 'Entrada' && ['Pendente', 'Agendado', 'Atrasado'].includes(effectiveStatus(movement, today)))
      .reduce((sum, movement) => sum + movementCents(movement), 0);
    const expenses = periodMovements.filter((movement) => movement.type === 'Saída' && !movement.isCardPayment && effectiveStatus(movement, today) !== 'Agendado')
      .reduce((sum, movement) => sum + movementCents(movement), 0);
    const pendingCommitments = periodMovements.filter((movement) => movement.type === 'Saída' && !movement.isCardPayment && ['Pendente', 'Atrasado', 'Agendado'].includes(effectiveStatus(movement, today)))
      .reduce((sum, movement) => sum + movementCents(movement), 0);
    const paidExpenses = periodMovements.filter((movement) => movement.type === 'Saída' && effectiveStatus(movement, today) === 'Pago' && !movement.creditCardId)
      .reduce((sum, movement) => sum + movementCents(movement), 0);
    const opening = computeAccountBalances(accounts, movements, startDate);
    const current = computeAccountBalances(accounts, movements);
    const availableCents = (accounts || []).length ? [...current.values()].reduce((sum, value) => sum + value, 0) : null;
    const openingCents = (accounts || []).length ? [...opening.values()].reduce((sum, value) => sum + value, 0) : null;
    const projectedCents = openingCents === null ? null : openingCents + receivedIncome + expectedIncome - paidExpenses - pendingCommitments;
    const incomeBase = receivedIncome + expectedIncome;
    return {
      count: periodMovements.length,
      receivedIncomeCents: receivedIncome,
      expectedIncomeCents: expectedIncome,
      expenseCents: expenses,
      resultCents: receivedIncome - expenses,
      pendingCommitmentCents: pendingCommitments,
      availableCents,
      projectedCents,
      commitmentPercent: incomeBase > 0 ? (expenses / incomeBase) * 100 : 0,
      movements: periodMovements
    };
  }

  function addFrequency(dateString, frequency, offset = 1) {
    const [year, month, day] = dateString.split('-').map(Number);
    const date = new Date(year, month - 1, day, 12);
    const days = { daily: 1, weekly: 7, biweekly: 14 };
    if (days[frequency]) date.setDate(date.getDate() + days[frequency] * offset);
    else {
      const months = { monthly: 1, bimonthly: 2, quarterly: 3, semiannual: 6, annual: 12 }[frequency];
      if (!months) return '';
      const targetMonth = month - 1 + months * offset;
      const targetYear = year + Math.floor(targetMonth / 12);
      const normalizedMonth = targetMonth % 12;
      date.setFullYear(targetYear, normalizedMonth, Math.min(day, new Date(targetYear, normalizedMonth + 1, 0).getDate()));
    }
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  }

  function splitInstallmentCents(totalCents, count) {
    const total = Math.round(Number(totalCents) || 0);
    const numberOfParts = Math.max(1, Math.floor(Number(count) || 1));
    const base = Math.floor(total / numberOfParts);
    const remainder = total - base * numberOfParts;
    return Array.from({ length: numberOfParts }, (_, index) => base + (index < remainder ? 1 : 0));
  }

  function duplicateKey(movement) {
    return [movement.date, normalizeType(movement.type), movementCents(movement), String(movement.description || '').trim().toLocaleLowerCase('pt-BR')].join('|');
  }

  return {
    DEFAULT_CATEGORIES, slug, toCents, fromCents, movementCents, movementAmount, uniqueId,
    normalizeType, normalizeMovement, migrateState, effectiveStatus, isCanceled, isSettled,
    computeAccountBalances, summarizePeriod, addFrequency, splitInstallmentCents, duplicateKey
  };
}));
