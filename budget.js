const budgetStatusLabel = {
  controlled: 'Dentro do limite',
  warning: 'Próximo do limite',
  reached: 'Limite atingido',
  exceeded: 'Orçamento ultrapassado'
};

let budgetToastTimer;

function currentBudgetMonth() {
  return todayISO().slice(0, 7);
}

function normalizeBudgetCategory(name) {
  return String(name ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
}

function ensureMonthlyPlan(month) {
  if (!state.monthlyPlans[month]) {
    state.monthlyPlans[month] = { total: 0, categories: [], alertMarks: {} };
  }
  const plan = state.monthlyPlans[month];
  plan.total = Number(plan.total) || 0;
  plan.categories = Array.isArray(plan.categories) ? plan.categories : [];
  plan.alertMarks ||= {};
  plan.categories.forEach((category) => {
    category.alertEnabled = category.alertEnabled !== false;
    category.alertThresholds = Array.isArray(category.alertThresholds) ? category.alertThresholds : [];
  });
  return plan;
}

function budgetExpensesForMonth(month) {
  return state.movements.filter((movement) => movement.type === 'Saída'
    && !movement.isCardPayment
    && typeof movement.date === 'string'
    && movement.date.startsWith(`${month}-`)
    && !['Agendado', 'Cancelado'].includes(movement.status)
    && FinanceCore.movementCents(movement) > 0);
}

function summarizeBudgetMonth(month, plan) {
  const expenses = budgetExpensesForMonth(month);
  const categoryTotals = new Map();
  let totalSpent = 0;
  expenses.forEach((movement) => {
    const amountCents = FinanceCore.movementCents(movement);
    totalSpent += amountCents;
    const key = normalizeBudgetCategory(movement.category);
    categoryTotals.set(key, (categoryTotals.get(key) || 0) + amountCents);
  });

  const categories = plan.categories.map((category) => ({
    ...category,
    spent: FinanceCore.fromCents(categoryTotals.get(normalizeBudgetCategory(category.name)) || 0)
  }));
  totalSpent = FinanceCore.fromCents(totalSpent);
  const plannedNames = new Set(plan.categories.map((category) => normalizeBudgetCategory(category.name)));
  const unplanned = new Map();
  expenses.forEach((movement) => {
    const key = normalizeBudgetCategory(movement.category);
    if (plannedNames.has(key)) return;
    const name = String(movement.category || '').trim() || 'Sem categoria';
    const item = unplanned.get(key) || { name, amount: 0, amountCents: 0 };
    item.amountCents += FinanceCore.movementCents(movement);
    item.amount = FinanceCore.fromCents(item.amountCents);
    unplanned.set(key, item);
  });
  return { totalSpent, categories, unplanned: [...unplanned.values()] };
}

function thresholdsForCategory(category) {
  return category.alertThresholds?.length ? category.alertThresholds : state.budgetSettings.thresholds;
}

function budgetCategoryStatus(spent, limit) {
  if (limit > 0 && spent > limit) return 'exceeded';
  if (limit > 0 && spent >= limit) return 'reached';
  if (limit > 0 && spent / limit >= 0.8) return 'warning';
  return 'controlled';
}

function renderBudgetPlanner() {
  const monthInput = document.getElementById('budgetMonth');
  const content = document.getElementById('budgetPlanContent');
  if (!monthInput || !content) return;

  const month = state.budgetSelectedMonth || currentBudgetMonth();
  state.budgetSelectedMonth = month;
  monthInput.value = month;
  document.getElementById('budgetNotificationsEnabled').checked = state.budgetSettings.notificationsEnabled !== false;
  document.getElementById('budgetShowHomeAlerts').checked = state.budgetSettings.showHomeAlerts !== false;
  state.budgetSettings.thresholds.forEach((threshold, index) => {
    document.getElementById(`budgetThreshold${index + 1}`).value = threshold;
  });
  document.getElementById('budgetSettingsFeedback').textContent = '';

  const plan = state.monthlyPlans[month];
  if (!plan) {
    content.innerHTML = `
      <div class="budget-empty">
        <div class="budget-empty-icon" aria-hidden="true">▦</div>
        <h2>Nenhum planejamento para este mês</h2>
        <p>Crie um orçamento para acompanhar as despesas já registradas e definir seus limites por categoria.</p>
        <button class="primary" id="createBudgetPlan" type="button">Criar planejamento de ${escapeHtml(month)}</button>
      </div>
    `;
  } else {
    const summary = summarizeBudgetMonth(month, plan);
    const totalLimit = Number(plan.total) || 0;
    const overallPercent = totalLimit > 0 ? summary.totalSpent / totalLimit * 100 : 0;
    const totalRemaining = totalLimit - summary.totalSpent;
    const overallStatus = budgetCategoryStatus(summary.totalSpent, totalLimit);
    const categoriesHtml = summary.categories.length ? summary.categories.map((category) => {
      const limit = Number(category.limit) || 0;
      const spent = category.spent;
      const remaining = limit - spent;
      const percent = limit > 0 ? spent / limit * 100 : 0;
      const width = Math.max(0, Math.min(100, percent));
      const status = budgetCategoryStatus(spent, limit);
      const individualThresholds = category.alertThresholds || [];
      return `
        <article class="budget-category" data-status="${status}">
          <div class="budget-category-heading">
            <div><span class="budget-status-dot" aria-hidden="true"></span><h3>${escapeHtml(category.name)}</h3><span class="budget-status-label">${budgetStatusLabel[status]}</span></div>
            <button class="budget-delete" type="button" data-budget-delete="${escapeHtml(category.id)}" aria-label="Excluir categoria ${escapeHtml(category.name)}">Excluir</button>
          </div>
          <div class="budget-category-fields">
            <label>Categoria<input type="text" maxlength="50" value="${escapeHtml(category.name)}" data-budget-category-id="${escapeHtml(category.id)}" data-budget-category-field="name"></label>
            <label>Limite planejado (R$)<input type="number" min="0.01" step="0.01" value="${escapeHtml(limit)}" data-budget-category-id="${escapeHtml(category.id)}" data-budget-category-field="limit"></label>
            <label>Alertas individuais (%)<input type="text" inputmode="numeric" maxlength="11" value="${escapeHtml(individualThresholds.join(', '))}" placeholder="${escapeHtml(state.budgetSettings.thresholds.join(', '))}" data-budget-category-id="${escapeHtml(category.id)}" data-budget-category-field="alertThresholds"></label>
            <label class="budget-check"><input type="checkbox" ${category.alertEnabled ? 'checked' : ''} data-budget-category-id="${escapeHtml(category.id)}" data-budget-category-field="alertEnabled"> Ativar alertas</label>
          </div>
          <div class="budget-progress-copy"><span>Planejado <strong>${brl(limit)}</strong></span><span>Gasto <strong>${brl(spent)}</strong></span></div>
          <div class="budget-progress" data-status="${status}" role="progressbar" aria-label="${escapeHtml(category.name)}: ${percent.toFixed(0)}% utilizado" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.max(0, percent)).toFixed(0)}"><i style="width:${width}%"></i></div>
          <div class="budget-progress-copy budget-category-foot"><span>Restante <strong>${brl(remaining)}</strong></span><strong>${percent.toFixed(0)}% utilizado</strong></div>
        </article>
      `;
    }).join('') : '<div class="budget-empty budget-empty-small"><h3>Adicione sua primeira categoria</h3><p>O gasto é calculado automaticamente pelas despesas com a mesma categoria.</p></div>';

    const unplannedHtml = summary.unplanned.length ? `
      <div class="budget-unplanned">
        <strong>Despesas sem limite configurado</strong>
        <p>Elas entram no total gasto do mês, mas ainda não têm uma categoria planejada correspondente.</p>
        <ul>${summary.unplanned.map((item) => `<li><span>${escapeHtml(item.name)}</span><strong>${brl(item.amount)}</strong></li>`).join('')}</ul>
      </div>
    ` : '';

    content.innerHTML = `
      <div class="budget-summary-heading"><div><span class="budget-eyebrow">${escapeHtml(month)}</span><h2>Resumo do planejamento</h2></div><span class="budget-status-pill" data-status="${overallStatus}">${budgetStatusLabel[overallStatus]}</span></div>
      <div class="budget-summary-grid">
        <label class="budget-total-field">Orçamento total mensal (R$)<input type="number" min="0" step="0.01" value="${escapeHtml(totalLimit)}" data-budget-total></label>
        <div class="budget-metric"><span>Total gasto</span><strong>${brl(summary.totalSpent)}</strong></div>
        <div class="budget-metric"><span>Saldo disponível</span><strong>${brl(totalRemaining)}</strong></div>
        <div class="budget-metric"><span>Orçamento utilizado</span><strong>${overallPercent.toFixed(0)}%</strong></div>
      </div>
      <div class="budget-overall-progress" data-status="${overallStatus}" role="progressbar" aria-label="${overallPercent.toFixed(0)}% do orçamento mensal utilizado" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.max(0, overallPercent)).toFixed(0)}"><i style="width:${Math.max(0, Math.min(100, overallPercent))}%"></i></div>
      ${unplannedHtml}
      <div class="budget-section-heading"><div><span class="budget-eyebrow">Categorias</span><h2>Limites e acompanhamento</h2></div></div>
      <div class="budget-category-list">${categoriesHtml}</div>
      <form id="budgetCategoryForm" class="budget-add-category">
        <label>Nova categoria<input name="name" type="text" maxlength="50" required placeholder="Ex.: Alimentação"></label>
        <label>Limite (R$)<input name="limit" type="number" min="0.01" step="0.01" required placeholder="500,00"></label>
        <button class="primary" type="submit">Adicionar categoria</button>
      </form>
    `;
  }

  renderMonthlyExpenseChart(month);
  renderBudgetAlertList();
  renderBudgetHomeAlerts();
}

function renderMonthlyExpenseChart(month) {
  const container = document.getElementById('budgetExpenseChart');
  if (!container) return;
  const colors = ['#167c78', '#e5ad42', '#d65e50', '#5d8fba', '#8a72b8', '#59a56e', '#d879a3', '#588c9e', '#bd8050', '#82934c', '#857f9b', '#bc6470'];
  const totals = new Map();
  budgetExpensesForMonth(month).forEach((movement) => {
    const name = String(movement.category || '').trim() || 'Sem categoria';
    const key = normalizeBudgetCategory(name) || '__uncategorized__';
    const entry = totals.get(key) || { name, amount: 0 };
    entry.amount += Number(movement.amount) || 0;
    totals.set(key, entry);
  });
  const entries = [...totals.values()].sort((a, b) => b.amount - a.amount);
  const total = entries.reduce((sum, entry) => sum + entry.amount, 0);
  if (!entries.length || total <= 0) {
    container.innerHTML = `
      <div class="budget-section-heading"><div><span class="budget-eyebrow">Despesas registradas</span><h2>Gastos por categoria</h2></div><span class="budget-chart-month">${escapeHtml(month)}</span></div>
      <p class="budget-no-alerts">Ainda não há despesas registradas neste mês para montar o gráfico.</p>
    `;
    return;
  }

  let cursor = 0;
  const slices = entries.map((entry, index) => {
    const percent = entry.amount / total * 100;
    const start = cursor;
    cursor = index === entries.length - 1 ? 100 : cursor + percent;
    return { ...entry, percent, color: colors[index % colors.length], start, end: cursor };
  });
  const gradient = slices.map((slice) => `${slice.color} ${slice.start.toFixed(3)}% ${slice.end.toFixed(3)}%`).join(', ');
  const description = slices.map((slice) => `${slice.name}: ${brl(slice.amount)}, ${slice.percent.toFixed(1)}%`).join('; ');
  container.innerHTML = `
    <div class="budget-section-heading"><div><span class="budget-eyebrow">Despesas registradas</span><h2>Gastos por categoria</h2></div><span class="budget-chart-month">${escapeHtml(month)}</span></div>
    <div class="budget-pie-layout">
      <div class="budget-pie" role="img" aria-label="Gastos por categoria em ${escapeHtml(month)}. Total: ${brl(total)}. ${escapeHtml(description)}" style="background: conic-gradient(${gradient})"></div>
      <div class="budget-pie-legend" aria-label="Detalhes do gráfico">
        ${slices.map((slice) => `
          <div class="budget-pie-row" title="${escapeHtml(slice.name)}: ${brl(slice.amount)}">
            <span class="budget-pie-swatch" style="--pie-color:${slice.color}" aria-hidden="true"></span>
            <span class="budget-pie-name">${escapeHtml(slice.name)}</span>
            <strong>${brl(slice.amount)}</strong>
            <span class="budget-pie-percent">${slice.percent.toFixed(1)}%</span>
          </div>
        `).join('')}
      </div>
    </div>
    <div class="budget-pie-total"><span>Total de despesas no mês</span><strong>${brl(total)}</strong></div>
  `;
}

function renderBudgetAlertList() {
  const list = document.getElementById('budgetAlertList');
  if (!list) return;
  const alerts = state.budgetAlertHistory.slice(-12).reverse();
  list.innerHTML = alerts.length ? alerts.map((alert) => `
    <article class="budget-alert-item" data-level="${escapeHtml(alert.level)}">
      <span class="budget-alert-mark" aria-hidden="true"></span>
      <div><strong>${escapeHtml(alert.message)}</strong><small>${escapeHtml(alert.month)} · ${new Date(alert.at).toLocaleString('pt-BR')}</small></div>
    </article>
  `).join('') : '<p class="budget-no-alerts">Os avisos de limite aparecerão aqui quando os gastos alcançarem os percentuais definidos.</p>';
}

function renderBudgetHomeAlerts() {
  const container = document.getElementById('homeBudgetAlerts');
  if (!container) return;
  const alerts = state.budgetSettings.showHomeAlerts === false ? [] : state.budgetAlertHistory.slice(-3).reverse();
  container.hidden = !alerts.length;
  if (!alerts.length) return;
  container.innerHTML = `<div><span class="budget-eyebrow">Planejamento mensal</span><h2>Alertas recentes</h2>${alerts.map((alert) => `<p class="budget-alert-item" data-level="${escapeHtml(alert.level)}"><span class="budget-alert-mark" aria-hidden="true"></span><span>${escapeHtml(alert.message)} <small>${escapeHtml(alert.month)}</small></span></p>`).join('')}<button class="subtlebtn" type="button" onclick="showPage('plano')">Ver planejamento ↗</button></div>`;
}

function evaluateBudgetAlerts() {
  if (state.budgetSettings.notificationsEnabled === false) return [];
  const created = [];
  Object.entries(state.monthlyPlans).forEach(([month, plan]) => {
    if (!plan || !Array.isArray(plan.categories)) return;
    const summary = summarizeBudgetMonth(month, plan);
    summary.categories.forEach((category) => {
      if (category.alertEnabled === false) return;
      const limit = Number(category.limit) || 0;
      if (limit <= 0) return;
      const thresholds = thresholdsForCategory(category);
      const signature = `${limit}|${thresholds.join(',')}`;
      let mark = plan.alertMarks?.[category.id];
      if (!mark || mark.signature !== signature) mark = { signature, levels: [] };
      const levels = new Set(mark.levels || []);
      const percent = category.spent / limit * 100;
      thresholds.forEach((threshold, index) => {
        const level = `threshold-${threshold}`;
        if (percent < threshold || levels.has(level)) return;
        let message;
        if (index === 0) message = `Você já utilizou ${threshold}% do seu orçamento de ${category.name}!`;
        else if (index === 1) message = `Atenção! Você já utilizou ${threshold}% do seu orçamento de ${category.name}.`;
        else if (threshold >= 100) message = `Você atingiu o limite de ${brl(limit)} em ${category.name}.`;
        else message = `Você já utilizou ${threshold}% do seu orçamento de ${category.name}.`;
        const alert = { month, categoryId: category.id, categoryName: category.name, level: index === 0 ? 'info' : index === 1 ? 'warning' : 'reached', threshold, message, at: new Date().toISOString() };
        created.push(alert);
        state.budgetAlertHistory.push(alert);
        levels.add(level);
      });
      if (percent > 100 && !levels.has('over-100')) {
        const excess = category.spent - limit;
        const alert = { month, categoryId: category.id, categoryName: category.name, level: 'exceeded', threshold: 100, message: `Você ultrapassou seu orçamento de ${category.name} em ${brl(excess)}.`, at: new Date().toISOString() };
        created.push(alert);
        state.budgetAlertHistory.push(alert);
        levels.add('over-100');
      }
      plan.alertMarks ||= {};
      plan.alertMarks[category.id] = { signature, levels: [...levels] };
    });
  });
  if (state.budgetAlertHistory.length > 100) state.budgetAlertHistory = state.budgetAlertHistory.slice(-100);
  return created;
}

function showBudgetToast(alerts) {
  if (!alerts.length) return;
  const toast = document.getElementById('budgetToast');
  if (!toast) return;
  toast.innerHTML = `<strong>${alerts.length > 1 ? `${alerts.length} alertas do orçamento` : 'Alerta do orçamento'}</strong><span>${escapeHtml(alerts[alerts.length - 1].message)}</span>`;
  toast.hidden = false;
  toast.dataset.level = alerts[alerts.length - 1].level;
  window.clearTimeout(budgetToastTimer);
  budgetToastTimer = window.setTimeout(() => { toast.hidden = true; }, 7000);
}

function parseBudgetThresholds(value) {
  if (!String(value).trim()) return [];
  const values = String(value).split(',').map((part) => Number(part.trim()));
  if (values.length < 1 || values.length > 3 || values.some((value) => !Number.isInteger(value) || value < 1 || value > 100)) return null;
  if (values.some((value, index) => index > 0 && value <= values[index - 1])) return null;
  return values;
}

document.getElementById('budgetMonth').addEventListener('change', (event) => {
  if (!/^\d{4}-\d{2}$/.test(event.target.value)) return;
  state.budgetSelectedMonth = event.target.value;
  saveState();
});

document.getElementById('budgetSettings').addEventListener('change', (event) => {
  const input = event.target;
  if (input.id === 'budgetNotificationsEnabled') {
    state.budgetSettings.notificationsEnabled = input.checked;
  } else if (input.id === 'budgetShowHomeAlerts') {
    state.budgetSettings.showHomeAlerts = input.checked;
  } else if (input.id.startsWith('budgetThreshold')) {
    const values = [1, 2, 3].map((index) => Number(document.getElementById(`budgetThreshold${index}`).value));
    if (values.some((value) => !Number.isInteger(value) || value < 1 || value > 100)
      || values.some((value, index) => index > 0 && value <= values[index - 1])) {
      renderBudgetPlanner();
      document.getElementById('budgetSettingsFeedback').textContent = 'Defina três percentuais inteiros em ordem crescente, entre 1 e 100.';
      return;
    }
    state.budgetSettings.thresholds = values;
  } else return;
  saveState();
});

document.getElementById('budgetPlanContent').addEventListener('change', (event) => {
  const input = event.target;
  const month = state.budgetSelectedMonth;
  const plan = state.monthlyPlans[month];
  if (!plan) return;
  if (input.hasAttribute('data-budget-total')) {
    plan.total = Math.max(0, Number(input.value) || 0);
    saveState();
    return;
  }
  const categoryId = input.dataset.budgetCategoryId;
  const fieldName = input.dataset.budgetCategoryField;
  if (!categoryId || !fieldName) return;
  const category = plan.categories.find((item) => item.id === categoryId);
  if (!category) return;
  if (fieldName === 'name') {
    const name = input.value.trim();
    const duplicate = plan.categories.some((item) => item.id !== categoryId && normalizeBudgetCategory(item.name) === normalizeBudgetCategory(name));
    if (!name || duplicate) {
      renderBudgetPlanner();
      document.getElementById('budgetSettingsFeedback').textContent = duplicate ? 'Já existe uma categoria com esse nome neste mês.' : 'O nome da categoria não pode ficar vazio.';
      return;
    }
    category.name = name;
  } else if (fieldName === 'limit') {
    const limit = Number(input.value);
    if (!(limit > 0)) {
      renderBudgetPlanner();
      return;
    }
    category.limit = limit;
  } else if (fieldName === 'alertEnabled') {
    category.alertEnabled = input.checked;
  } else if (fieldName === 'alertThresholds') {
    const thresholds = parseBudgetThresholds(input.value);
    if (thresholds === null) {
      renderBudgetPlanner();
      document.getElementById('budgetSettingsFeedback').textContent = 'Use até três percentuais crescentes separados por vírgulas, entre 1 e 100.';
      return;
    }
    category.alertThresholds = thresholds;
  }
  saveState();
});

document.getElementById('budgetPlanContent').addEventListener('click', (event) => {
  if (event.target.closest('#createBudgetPlan')) {
    ensureMonthlyPlan(state.budgetSelectedMonth);
    saveState();
    return;
  }
  const deleteButton = event.target.closest('[data-budget-delete]');
  if (!deleteButton) return;
  const plan = state.monthlyPlans[state.budgetSelectedMonth];
  if (!plan) return;
  plan.categories = plan.categories.filter((category) => category.id !== deleteButton.dataset.budgetDelete);
  delete plan.alertMarks?.[deleteButton.dataset.budgetDelete];
  saveState();
});

document.getElementById('budgetPlanContent').addEventListener('submit', (event) => {
  if (event.target.id !== 'budgetCategoryForm') return;
  event.preventDefault();
  const form = event.target;
  const name = form.elements.name.value.trim();
  const limit = Number(form.elements.limit.value);
  const plan = ensureMonthlyPlan(state.budgetSelectedMonth);
  const duplicate = plan.categories.some((category) => normalizeBudgetCategory(category.name) === normalizeBudgetCategory(name));
  if (!name || !(limit > 0) || duplicate) {
    document.getElementById('budgetSettingsFeedback').textContent = duplicate ? 'Já existe uma categoria com esse nome neste mês.' : 'Informe um nome e um limite maior que zero.';
    return;
  }
  plan.categories.push({ id: `budget-category-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, limit, alertEnabled: true, alertThresholds: [] });
  saveState();
});

document.getElementById('budgetToast').addEventListener('click', () => {
  document.getElementById('budgetToast').hidden = true;
});
