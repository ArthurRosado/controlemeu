const MAX_CREDIT_CARDS = 5;
let pendingCardInvoicePayment = null;

function safeCreditCardColor(value) {
  return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : '#6b2fa1';
}

function creditCardTextColor(value) {
  const color = safeCreditCardColor(value).slice(1);
  const channels = [0, 2, 4].map((index) => parseInt(color.slice(index, index + 2), 16));
  const luminance = (channels[0] * 299 + channels[1] * 587 + channels[2] * 114) / 1000;
  return luminance > 150 ? '#142b35' : '#ffffff';
}

function creditCardMovements(month) {
  return state.movements.filter((movement) => movement.type === 'Saída'
    && movement.creditCardId
    && typeof movement.date === 'string'
    && movement.date.startsWith(`${month}-`)
    && !['Cancelado', 'Agendado'].includes(movement.status)
    && FinanceCore.movementCents(movement) > 0);
}

function creditCardSpend(cardId, month) {
  return creditCardMovements(month)
    .filter((movement) => movement.creditCardId === cardId)
    .reduce((sum, movement) => sum + FinanceCore.movementCents(movement), 0) / 100;
}

function creditCardInvoiceIsPaid(cardId, month) {
  return state.creditCardInvoices?.[cardId]?.[month]?.paid === true;
}

function creditCardOutstanding(cardId) {
  const months = new Set(state.movements
    .filter((movement) => movement.type === 'Saída' && movement.creditCardId === cardId && typeof movement.date === 'string')
    .map((movement) => movement.date.slice(0, 7)));
  return [...months].reduce((sum, month) => {
    const paid = state.movements.filter((movement) => movement.isCardPayment && movement.cardInvoiceCardId === cardId
      && movement.cardInvoiceMonth === month && movement.status !== 'Cancelado')
      .reduce((total, movement) => total + FinanceCore.movementCents(movement), 0);
    const hasPaymentRecord = state.movements.some((movement) => movement.isCardPayment && movement.cardInvoiceCardId === cardId && movement.cardInvoiceMonth === month);
    const remaining = hasPaymentRecord ? Math.max(0, FinanceCore.toCents(creditCardSpend(cardId, month)) - paid)
      : creditCardInvoiceIsPaid(cardId, month) ? 0 : FinanceCore.toCents(creditCardSpend(cardId, month));
    return sum + remaining / 100;
  }, 0);
}

function creditCardDueDate(month, dueDay) {
  const [year, monthNumber] = month.split('-').map(Number);
  const dueMonth = monthNumber;
  const dueYear = year + Math.floor(dueMonth / 12);
  const normalizedMonth = dueMonth % 12;
  const daysInDueMonth = new Date(dueYear, normalizedMonth + 1, 0).getDate();
  const day = Math.min(Math.max(1, Number(dueDay) || 10), daysInDueMonth);
  return `${String(day).padStart(2, '0')}/${String(normalizedMonth + 1).padStart(2, '0')}/${dueYear}`;
}

function creditCardInvoiceMonthLabel(month) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
}

function creditCardDaysUntilDue(month, dueDay) {
  const [day, dueMonth, year] = creditCardDueDate(month, dueDay).split('/');
  const dueDate = new Date(`${year}-${dueMonth}-${day}T00:00:00`);
  const today = new Date(`${todayISO()}T00:00:00`);
  return Math.round((dueDate.getTime() - today.getTime()) / 86400000);
}

function renderCreditCards() {
  const monthInput = document.getElementById('creditCardMonth');
  const grid = document.getElementById('creditCardGrid');
  if (!monthInput || !grid) return;
  const month = state.creditCardMonth || todayISO().slice(0, 7);
  state.creditCardMonth = month;
  monthInput.value = month;

  const purchases = creditCardMovements(month);
  const totalSpent = purchases.reduce((sum, movement) => sum + FinanceCore.movementCents(movement), 0) / 100;
  const totalLimit = state.creditCards.reduce((sum, card) => sum + (Number(card.limit) || 0), 0);
  const totalOutstanding = state.creditCards.reduce((sum, card) => sum + creditCardOutstanding(card.id), 0);
  const totalAvailable = totalLimit - totalOutstanding;
  document.getElementById('creditCardCount').textContent = `${state.creditCards.length} de ${MAX_CREDIT_CARDS} cartões`;
  document.getElementById('creditCardOverview').innerHTML = `
    <article class="card simple"><small>Cartões adicionados</small><strong>${state.creditCards.length} / ${MAX_CREDIT_CARDS}</strong></article>
    <article class="card simple"><small>Gastos nos cartões em ${escapeHtml(month)}</small><strong class="negative">${brl(totalSpent)}</strong></article>
    <article class="card simple"><small>Limite disponível estimado</small><strong>${brl(totalAvailable)}</strong></article>
  `;
  document.getElementById('creditCardOverviewNote').textContent = 'Estimativa calculada pelas compras registradas e faturas marcadas como pagas. Saldos ou compras anteriores que não foram cadastrados não entram no cálculo.';

  grid.innerHTML = state.creditCards.length ? state.creditCards.map((card) => {
    const limit = Number(card.limit) || 0;
    const spent = creditCardSpend(card.id, month);
    const outstanding = creditCardOutstanding(card.id);
    const available = limit - outstanding;
    const percent = limit > 0 ? outstanding / limit * 100 : 0;
    const width = Math.max(0, Math.min(100, percent));
    const thresholds = state.budgetSettings?.thresholds || [50, 80, 100];
    const status = percent >= (Number(thresholds[2]) || 100) ? 'exceeded' : percent >= (Number(thresholds[1]) || 80) ? 'warning' : 'controlled';
    const usageNotice = percent > 100
      ? `<div class="credit-card-usage-notice exceeded">Limite ultrapassado em ${brl(outstanding - limit)}</div>`
      : percent >= 100
        ? '<div class="credit-card-usage-notice exceeded">Limite do cartão atingido</div>'
        : percent >= (thresholds[2] || 100)
          ? `<div class="credit-card-usage-notice exceeded">Você atingiu ${thresholds[2]}% do limite</div>`
          : percent >= (thresholds[1] || 80)
            ? `<div class="credit-card-usage-notice warning">Atenção: ${percent.toFixed(0)}% do limite está comprometido</div>`
            : percent >= (thresholds[0] || 50)
              ? `<div class="credit-card-usage-notice">Acompanhamento: ${percent.toFixed(0)}% do limite está comprometido</div>`
              : '';
    const dueDay = Math.max(1, Math.min(31, Number(card.dueDay) || 10));
    const color = safeCreditCardColor(card.color);
    const invoicePaid = creditCardInvoiceIsPaid(card.id, month);
    const invoiceLabel = creditCardInvoiceMonthLabel(month);
    const dueDate = creditCardDueDate(month, dueDay);
    const daysUntilDue = creditCardDaysUntilDue(month, dueDay);
    const dueNotice = !invoicePaid && spent > 0 && daysUntilDue < 0
      ? `<div class="credit-card-due-notice overdue">Fatura vencida há ${Math.abs(daysUntilDue)} dias</div>`
      : !invoicePaid && spent > 0 && daysUntilDue <= 7
        ? `<div class="credit-card-due-notice">${daysUntilDue === 0 ? 'A fatura vence hoje' : `A fatura vence em ${daysUntilDue} dias`}</div>`
        : '';
    return `
      <article class="credit-card-account" data-status="${status}">
        <div class="credit-card-face" style="--credit-card-color:${color};--credit-card-text:${creditCardTextColor(color)}">
          <div class="credit-card-face-top"><strong>${escapeHtml(card.name)}</strong><span aria-hidden="true">▣</span></div>
          <div class="credit-card-face-limit"><small>Limite disponível estimado</small><strong>${brl(available)}</strong></div>
          <div class="credit-card-last4">•••• ${escapeHtml(card.last4 || '••••')}</div>
        </div>
        <div class="credit-card-account-details">
          <div class="credit-card-spend-line"><span>Fatura de ${escapeHtml(invoiceLabel)}</span><strong>${brl(spent)}</strong></div>
          <div class="credit-card-invoice-status" data-paid="${invoicePaid}">${invoicePaid ? 'Fatura marcada como paga' : 'Fatura em aberto'}</div>
          ${dueNotice}
          <div class="credit-card-progress" data-status="${status}" role="progressbar" aria-label="${escapeHtml(card.name)}: ${percent.toFixed(0)}% do limite utilizado no mês" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.max(0, percent)).toFixed(0)}"><i style="width:${width}%"></i></div>
          ${usageNotice}
          <div class="credit-card-account-meta"><span>${percent.toFixed(0)}% do limite comprometido</span><span>Vencimento: ${dueDate}</span></div>
          <button class="primary credit-card-purchase" type="button" data-credit-card-purchase="${escapeHtml(card.id)}">＋ Registrar compra</button>
          ${spent > 0 ? `<button class="credit-card-invoice-toggle" type="button" data-credit-card-invoice-card="${escapeHtml(card.id)}" data-credit-card-invoice-month="${escapeHtml(month)}">${invoicePaid ? 'Reabrir fatura' : 'Marcar fatura como paga'}</button>` : ''}
          <p class="credit-card-payment-note">Marcar a fatura como paga não cria outra despesa. As compras já estão contabilizadas em Movimentos.</p>
          <details class="credit-card-edit">
            <summary>Editar cartão</summary>
            <div class="credit-card-edit-fields">
              <label>Nome<input type="text" maxlength="40" value="${escapeHtml(card.name)}" data-credit-card-id="${escapeHtml(card.id)}" data-credit-card-field="name"></label>
              <label>Limite (R$)<input type="number" min="0.01" step="0.01" value="${escapeHtml(limit)}" data-credit-card-id="${escapeHtml(card.id)}" data-credit-card-field="limit"></label>
              <label>Final<input type="text" inputmode="numeric" maxlength="4" value="${escapeHtml(card.last4 || '')}" data-credit-card-id="${escapeHtml(card.id)}" data-credit-card-field="last4"></label>
              <label>Vencimento<input type="number" min="1" max="31" step="1" value="${dueDay}" data-credit-card-id="${escapeHtml(card.id)}" data-credit-card-field="dueDay"></label>
              <label>Cor<input class="credit-card-color-input" type="color" value="${color}" data-credit-card-id="${escapeHtml(card.id)}" data-credit-card-field="color"></label>
              <button class="credit-card-delete" type="button" data-credit-card-delete="${escapeHtml(card.id)}">Excluir cartão</button>
            </div>
          </details>
        </div>
      </article>
    `;
  }).join('') : '<div class="card credit-card-empty"><div class="credit-card-empty-icon" aria-hidden="true">▣</div><h2>Nenhum cartão adicionado</h2><p>Cadastre até cinco cartões para acompanhar compras e limites por mês.</p></div>';

  renderCreditCardChart(month);
  renderCreditCardPurchases(month);
  const addForm = document.getElementById('creditCardForm');
  const atLimit = state.creditCards.length >= MAX_CREDIT_CARDS;
  addForm.hidden = atLimit;
  document.getElementById('creditCardLimitMessage').hidden = !atLimit;
  document.getElementById('creditCardFeedback').textContent = '';
}

function renderCreditCardChart(month) {
  const container = document.getElementById('creditCardChart');
  if (!container) return;
  const groups = new Map();
  const movements = creditCardMovements(month);
  movements.forEach((movement) => {
    const card = state.creditCards.find((entry) => entry.id === movement.creditCardId);
    const id = movement.creditCardId;
    const existing = groups.get(id) || {
      name: card?.name || movement.creditCardName || 'Cartão removido',
      color: safeCreditCardColor(card?.color || '#87949a'),
      amountCents: 0
    };
    existing.amountCents += FinanceCore.movementCents(movement);
    existing.amount = existing.amountCents / 100;
    groups.set(id, existing);
  });
  const entries = [...groups.values()].sort((a, b) => b.amount - a.amount);
  const total = entries.reduce((sum, item) => sum + item.amount, 0);
  if (!entries.length || total <= 0) {
    container.innerHTML = `<div class="credit-card-chart-heading"><div><span class="budget-eyebrow">Visão do mês</span><h2>Gastos por cartão</h2></div><span>${escapeHtml(month)}</span></div><p class="budget-no-alerts">Registre uma compra em um cartão para ver a distribuição dos gastos.</p>`;
    return;
  }
  let cursor = 0;
  const slices = entries.map((entry, index) => {
    const percent = entry.amount / total * 100;
    const start = cursor;
    cursor = index === entries.length - 1 ? 100 : cursor + percent;
    return { ...entry, percent, start, end: cursor };
  });
  const gradient = slices.map((slice) => `${slice.color} ${slice.start.toFixed(3)}% ${slice.end.toFixed(3)}%`).join(', ');
  container.innerHTML = `
    <div class="credit-card-chart-heading"><div><span class="budget-eyebrow">Visão do mês</span><h2>Gastos por cartão</h2></div><span>${escapeHtml(month)}</span></div>
    <div class="credit-card-chart-content">
      <div class="credit-card-pie" role="img" aria-label="Gastos por cartão em ${escapeHtml(month)}. Total: ${brl(total)}." style="background:conic-gradient(${gradient})"></div>
      <div class="credit-card-chart-legend">${slices.map((slice) => `<div><i style="--card-swatch:${slice.color}" aria-hidden="true"></i><span>${escapeHtml(slice.name)}</span><strong>${brl(slice.amount)}</strong><small>${slice.percent.toFixed(1)}%</small></div>`).join('')}</div>
    </div>
    <div class="credit-card-chart-total"><span>Total registrado nos cartões</span><strong>${brl(total)}</strong></div>
  `;
}

function renderCreditCardPurchases(month) {
  const body = document.getElementById('creditCardRows');
  if (!body) return;
  const movements = creditCardMovements(month).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  body.innerHTML = movements.length ? movements.map((movement) => {
    const card = state.creditCards.find((entry) => entry.id === movement.creditCardId);
    return `<tr><td>${movement.date ? new Date(`${movement.date}T12:00:00`).toLocaleDateString('pt-BR') : '—'}</td><td>${escapeHtml(card?.name || movement.creditCardName || 'Cartão removido')}</td><td>${escapeHtml(movement.description)}</td><td>${escapeHtml(movement.category || 'Sem categoria')}</td><td>${brl(FinanceCore.movementAmount(movement))}</td></tr>`;
  }).join('') : '<tr><td colspan="5" class="empty">Nenhuma compra em cartão registrada neste mês.</td></tr>';
}

document.getElementById('creditCardMonth').addEventListener('change', (event) => {
  if (!/^\d{4}-\d{2}$/.test(event.target.value)) return;
  state.creditCardMonth = event.target.value;
  saveState();
});

document.getElementById('creditCardForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  if (state.creditCards.length >= MAX_CREDIT_CARDS) return;
  const name = form.elements.name.value.trim();
  const limit = Number(form.elements.limit.value);
  const dueDay = Number(form.elements.dueDay.value);
  const last4 = String(form.elements.last4.value).replace(/\D/g, '').slice(-4);
  const duplicate = state.creditCards.some((card) => card.name.trim().toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
  if (!name || !(limit > 0) || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31 || duplicate) {
    document.getElementById('creditCardFeedback').textContent = duplicate ? 'Já existe um cartão com esse nome.' : 'Confira o nome, o limite e o dia de vencimento.';
    return;
  }
  state.creditCards.push({
    id: `credit-card-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    limit,
    last4,
    dueDay,
    color: safeCreditCardColor(form.elements.color.value)
  });
  form.reset();
  saveState();
});

document.getElementById('creditCardGrid').addEventListener('change', (event) => {
  const input = event.target.closest('[data-credit-card-id][data-credit-card-field]');
  if (!input) return;
  const card = state.creditCards.find((item) => item.id === input.dataset.creditCardId);
  if (!card) return;
  const field = input.dataset.creditCardField;
  if (field === 'name') {
    const name = input.value.trim();
    const duplicate = state.creditCards.some((item) => item.id !== card.id && item.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'));
    if (!name || duplicate) {
      renderCreditCards();
      document.getElementById('creditCardFeedback').textContent = duplicate ? 'Já existe um cartão com esse nome.' : 'O nome do cartão não pode ficar vazio.';
      return;
    }
    card.name = name;
  } else if (field === 'limit') {
    const limit = Number(input.value);
    if (!(limit > 0)) {
      renderCreditCards();
      document.getElementById('creditCardFeedback').textContent = 'O limite precisa ser maior que zero.';
      return;
    }
    card.limit = limit;
  } else if (field === 'last4') {
    card.last4 = input.value.replace(/\D/g, '').slice(-4);
  } else if (field === 'dueDay') {
    const dueDay = Number(input.value);
    if (!Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) {
      renderCreditCards();
      document.getElementById('creditCardFeedback').textContent = 'O vencimento deve ser um dia entre 1 e 31.';
      return;
    }
    card.dueDay = dueDay;
  } else if (field === 'color') {
    card.color = safeCreditCardColor(input.value);
  }
  saveState();
});

document.getElementById('creditCardGrid').addEventListener('click', (event) => {
  const purchaseButton = event.target.closest('[data-credit-card-purchase]');
  if (purchaseButton) {
    openCardPurchaseModal(purchaseButton.dataset.creditCardPurchase);
    return;
  }
  const invoiceButton = event.target.closest('[data-credit-card-invoice-card]');
  if (invoiceButton) {
    const { creditCardInvoiceCard: cardId, creditCardInvoiceMonth: month } = invoiceButton.dataset;
    if (creditCardInvoiceIsPaid(cardId, month)) {
      if (!confirm('Reabrir esta fatura e cancelar o lançamento de pagamento vinculado?')) return;
      state.movements.filter((item) => item.isCardPayment && item.cardInvoiceCardId === cardId && item.cardInvoiceMonth === month && item.status !== 'Cancelado')
        .forEach((item) => { item.status = 'Cancelado'; });
      state.creditCardInvoices[cardId][month] = { paid: false, paidAt: '' };
      saveState();
      return;
    }
    const card = state.creditCards.find((item) => item.id === cardId);
    const totalCents = creditCardMovements(month).filter((item) => item.creditCardId === cardId).reduce((sum, item) => sum + FinanceCore.movementCents(item), 0);
    const alreadyPaidCents = state.movements.filter((item) => item.isCardPayment && item.cardInvoiceCardId === cardId && item.cardInvoiceMonth === month && item.status !== 'Cancelado').reduce((sum, item) => sum + FinanceCore.movementCents(item), 0);
    const amountCents = Math.max(0, totalCents - alreadyPaidCents);
    if (!card || amountCents <= 0) return;
    pendingCardInvoicePayment = { cardId, month, amountCents };
    const accountSelect = document.getElementById('creditCardPaymentAccount');
    const accounts = state.accounts.filter((item) => item.active !== false);
    accountSelect.innerHTML = `<option value="">Selecione uma conta</option>${accounts.map((item) => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`).join('')}`;
    document.getElementById('creditCardPaymentSummary').textContent = `Registrar ${brl(amountCents / 100)} de pagamento para a fatura de ${card.name}.`;
    document.getElementById('creditCardPaymentFeedback').textContent = accounts.length ? '' : 'Cadastre uma conta financeira na aba Movimentos antes de pagar a fatura.';
    const submit = document.querySelector('#creditCardPaymentForm button[type="submit"]');
    submit.disabled = accounts.length === 0;
    document.getElementById('creditCardPaymentModal').showModal();
    return;
  }
  const deleteButton = event.target.closest('[data-credit-card-delete]');
  if (!deleteButton) return;
  const card = state.creditCards.find((item) => item.id === deleteButton.dataset.creditCardDelete);
  if (!card || !window.confirm(`Excluir ${card.name}? As compras registradas continuam em Movimentos.`)) return;
  state.creditCards = state.creditCards.filter((item) => item.id !== card.id);
  saveState();
});

document.getElementById('creditCardPaymentForm').addEventListener('submit', (event) => {
  event.preventDefault();
  if (!pendingCardInvoicePayment) return;
  const accountId = event.currentTarget.elements.accountId.value;
  const card = state.creditCards.find((item) => item.id === pendingCardInvoicePayment.cardId);
  if (!accountId || !state.accounts.some((item) => item.id === accountId) || !card) {
    document.getElementById('creditCardPaymentFeedback').textContent = 'Selecione uma conta cadastrada.';
    return;
  }
  const [dueDay, dueMonth, dueYear] = creditCardDueDate(pendingCardInvoicePayment.month, card.dueDay).split('/');
  const dueDate = `${dueYear}-${dueMonth}-${dueDay}`;
  state.movements.push({ id: FinanceCore.uniqueId('card-payment'), type: 'Saída', description: `Pagamento da fatura ${card.name}`,
    date: todayISO(), dueDate, paidDate: todayISO(), amountCents: pendingCardInvoicePayment.amountCents,
    amount: FinanceCore.fromCents(pendingCardInvoicePayment.amountCents), status: 'Pago', category: 'Outros', nature: 'Fixa',
    accountId, paymentMethod: 'Transferência bancária', isCardPayment: true,
    cardInvoiceCardId: card.id, cardInvoiceMonth: pendingCardInvoicePayment.month, notes: 'Liquidação da fatura; compras já contabilizadas.' });
  state.creditCardInvoices[card.id] ||= {};
  state.creditCardInvoices[card.id][pendingCardInvoicePayment.month] = { paid: true, paidAt: new Date().toISOString() };
  pendingCardInvoicePayment = null;
  document.getElementById('creditCardPaymentModal').close();
  event.currentTarget.reset();
  saveState();
});
