const test = require('node:test');
const assert = require('node:assert/strict');
const FinanceCore = require('../finance-core.js');

test('converte valores brasileiros para centavos inteiros', () => {
  assert.equal(FinanceCore.toCents('R$ 3.250,49'), 325049);
  assert.equal(FinanceCore.toCents('12,30'), 1230);
  assert.equal(FinanceCore.fromCents(1230), 12.3);
});

test('migra lançamentos antigos sem perder valores e adiciona identificadores', () => {
  const state = { movements: [{ date: '2026-12-10', description: 'Mercado', type: 'Saída', category: 'Mercado', amount: 83.27 }] };
  FinanceCore.migrateState(state);
  assert.equal(state.movements[0].amountCents, 8327);
  assert.equal(state.movements[0].amount, 83.27);
  assert.ok(state.movements[0].id);
  assert.equal(state.movements[0].status, 'Pago');
  assert.ok(state.categories.some((category) => category.name === 'Mercado'));
});

test('divide parcelas em centavos e preserva exatamente o total', () => {
  const parts = FinanceCore.splitInstallmentCents(10001, 3);
  assert.deepEqual(parts, [3334, 3334, 3333]);
  assert.equal(parts.reduce((sum, value) => sum + value, 0), 10001);
});

test('calcula recorrências mensais sem ultrapassar o último dia do mês', () => {
  assert.equal(FinanceCore.addFrequency('2026-01-31', 'monthly'), '2026-02-28');
  assert.equal(FinanceCore.addFrequency('2026-01-31', 'monthly', 2), '2026-03-31');
  assert.equal(FinanceCore.addFrequency('2026-12-30', 'weekly'), '2027-01-06');
});

test('calcula receitas, despesas, compromissos e saldo sem somar transferências como resultado', () => {
  const accounts = [{ id: 'a', initialBalanceCents: 100000 }, { id: 'b', initialBalanceCents: 0 }];
  const movements = [
    { date: '2026-01-05', type: 'Entrada', status: 'Recebido', accountId: 'a', amountCents: 50000 },
    { date: '2026-01-07', type: 'Saída', status: 'Pago', accountId: 'a', amountCents: 10000 },
    { date: '2026-01-10', type: 'Saída', status: 'Pendente', accountId: 'a', amountCents: 5000 },
    { date: '2026-01-20', dueDate: '2026-02-05', type: 'Saída', status: 'Agendado', accountId: 'a', amountCents: 7000 },
    { date: '2026-01-12', type: 'Saída', status: 'Pendente', creditCardId: 'card-1', amountCents: 12000 },
    { date: '2026-01-14', type: 'Transferência', status: 'Pago', accountId: 'a', destinationAccountId: 'b', amountCents: 20000 },
    { date: '2026-01-15', type: 'Entrada', status: 'Cancelado', accountId: 'a', amountCents: 90000 }
  ];
  const summary = FinanceCore.summarizePeriod(movements, accounts, '2026-01-01', '2026-01-31', '2026-01-31');
  assert.equal(summary.receivedIncomeCents, 50000);
  assert.equal(summary.expenseCents, 27000);
  assert.equal(summary.resultCents, 23000);
  assert.equal(summary.pendingCommitmentCents, 24000);
  assert.equal(summary.availableCents, 140000);
  assert.equal(summary.projectedCents, 116000);
  assert.equal(summary.count, 6);
});

test('identifica a mesma importação por data, tipo, centavos e descrição', () => {
  const movement = { date: '2026-12-10', type: 'Saída', amountCents: 2350, description: 'Mercado' };
  assert.equal(FinanceCore.duplicateKey(movement), FinanceCore.duplicateKey({ ...movement, amount: 23.5, description: ' mercado ' }));
});

test('status atrasado depende do vencimento e cancelado não entra no saldo', () => {
  assert.equal(FinanceCore.effectiveStatus({ status: 'Pendente', dueDate: '2026-12-01' }, '2026-12-30'), 'Atrasado');
  assert.equal(FinanceCore.effectiveStatus({ status: 'Agendado', dueDate: '2026-12-31' }, '2026-12-30'), 'Agendado');
  const balances = FinanceCore.computeAccountBalances([{ id: 'checking', initialBalanceCents: 10000 }], [
    { type: 'Saída', status: 'Pendente', accountId: 'checking', amountCents: 2000 },
    { type: 'Saída', status: 'Pago', accountId: 'checking', amountCents: 3000 },
    { type: 'Entrada', status: 'Cancelado', accountId: 'checking', amountCents: 9000 }
  ]);
  assert.equal(balances.get('checking'), 7000);
});

test('transferências mudam as contas e ficam fora do resultado de receitas e despesas', () => {
  const accounts = [{ id: 'from', initialBalanceCents: 12000 }, { id: 'to', initialBalanceCents: 3000 }];
  const transfer = { date: '2026-05-10', type: 'Transferência', status: 'Pago', accountId: 'from', destinationAccountId: 'to', amountCents: 4500 };
  const balances = FinanceCore.computeAccountBalances(accounts, [transfer]);
  const summary = FinanceCore.summarizePeriod([transfer], accounts, '2026-05-01', '2026-05-31', '2026-05-31');
  assert.equal(balances.get('from'), 7500);
  assert.equal(balances.get('to'), 7500);
  assert.equal(summary.resultCents, 0);
});

test('pagamento de fatura reduz o saldo da conta, mas não duplica a despesa', () => {
  const accounts = [{ id: 'checking', initialBalanceCents: 10000 }];
  const payment = { date: '2026-05-10', type: 'Saída', status: 'Pago', accountId: 'checking', amountCents: 4500, isCardPayment: true };
  const summary = FinanceCore.summarizePeriod([payment], accounts, '2026-05-01', '2026-05-31', '2026-05-31');
  assert.equal(summary.availableCents, 5500);
  assert.equal(summary.expenseCents, 0);
  assert.equal(summary.resultCents, 0);
});
