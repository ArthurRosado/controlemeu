// Tema de aparência
const themeButton = document.getElementById('themeToggle');

function applyTheme(theme, persist = true) {
  const selectedTheme = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.dataset.theme = selectedTheme;

  const isDark = selectedTheme === 'dark';
  themeButton.innerHTML = `
    <span class="theme-icon" aria-hidden="true">${isDark ? '☀' : '☾'}</span>
    <span>${isDark ? 'Modo claro' : 'Modo escuro'}</span>
  `;
  themeButton.setAttribute('aria-label', isDark ? 'Ativar modo claro' : 'Ativar modo escuro');
  themeButton.setAttribute('aria-pressed', String(isDark));

  if (persist) {
    try {
      localStorage.setItem('meuDinheiroTheme', selectedTheme);
    } catch (error) {
      // O tema continua funcionando mesmo se o navegador bloquear o armazenamento.
    }
  }
}

let savedTheme = 'light';

try {
  savedTheme = localStorage.getItem('meuDinheiroTheme') || 'light';
} catch (error) {
  // Mantém o tema claro quando o armazenamento está bloqueado.
}

applyTheme(savedTheme, false);
themeButton.addEventListener('click', () => {
  const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(nextTheme);
});

// Dados iniciais do planejamento de 2027
const initialData = {
  movements: [
    { date: '2027-01-05', description: 'Salário líquido', type: 'Entrada', category: 'Salário', amount: 800 },
    { date: '2027-01-01', description: 'Faculdade', type: 'Saída', category: 'Fixa', amount: 250 },
    { date: '2027-01-01', description: 'Academia', type: 'Saída', category: 'Fixa', amount: 60 }
  ],
  debts: [
    { name: 'Itaú · fatura janeiro', initial: 300, paid: 0, due: '2027-01-08', status: 'Pendente' },
    { name: 'Nubank · total informado (estimado)', initial: 805.42, paid: 0, due: '', status: 'Pendente' },
    { name: 'Placa de vídeo · parcela 3/6', initial: 100, paid: 0, due: '2027-01-15', status: 'Pendente' },
    { name: 'Placa de vídeo · parcela 4/6', initial: 100, paid: 0, due: '2027-02-15', status: 'Pendente' },
    { name: 'Placa de vídeo · parcela 5/6', initial: 100, paid: 0, due: '2027-03-15', status: 'Pendente' },
    { name: 'Placa de vídeo · parcela 6/6', initial: 100, paid: 0, due: '2027-04-15', status: 'Pendente' }
  ],
  services: [],
  savings: [],
  moto: [],
  months: [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ].map((month, index) => ({
    month,
    salary: 800,
    extra: 0,
    expenses: 310,
    debt: index === 0 ? 850.42 : index === 1 ? 250 : index === 2 ? 200 : index === 3 ? 100 : 0,
    saved: 0
  }))
};

let state;

try {
  const savedState = localStorage.getItem('meuDinheiro2027');
  state = savedState ? JSON.parse(savedState) : structuredClone(initialData);
} catch (error) {
  state = structuredClone(initialData);
}

// Formatação e criação de campos
const brl = (value) => new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
}).format(Number(value) || 0);

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[character]));

function field(key, value, type = 'text', options = null) {
  if (options) {
    const choices = options.map((option) => `
      <option ${option === value ? 'selected' : ''}>${escapeHtml(option)}</option>
    `).join('');
    return `<select data-k="${key}">${choices}</select>`;
  }

  const step = type === 'number' ? 'step="0.01"' : '';
  return `<input type="${type}" data-k="${key}" value="${escapeHtml(value)}" ${step}>`;
}

function depositField(arrayName, index, key, value, type = 'text') {
  const step = type === 'number' ? 'step="0.01"' : '';
  return `<input type="${type}" value="${escapeHtml(value)}" data-arr="${arrayName}" data-i="${index}" data-k="${key}" ${step}>`;
}

// Atualiza as tabelas com os dados atuais
function render() {
  const movementRows = state.movements.map((item, index) => `
    <tr>
      <td>${field('date', item.date, 'date')}</td>
      <td>${field('description', item.description)}</td>
      <td>${field('type', item.type, 'text', ['Entrada', 'Saída'])}</td>
      <td>${field('category', item.category)}</td>
      <td>${field('amount', item.amount, 'number')}</td>
      <td><button class="delete" onclick="removeRow('movements', ${index})" aria-label="Remover lançamento">×</button></td>
    </tr>
  `).join('');
  document.getElementById('movementRows').innerHTML = movementRows;

  const debtRows = state.debts.map((item, index) => {
    const remaining = Math.max(0, (Number(item.initial) || 0) - (Number(item.paid) || 0));
    return `
      <tr>
        <td>${field('name', item.name)}</td>
        <td>${field('initial', item.initial, 'number')}</td>
        <td>${field('paid', item.paid, 'number')}</td>
        <td>${brl(remaining)}</td>
        <td>${field('due', item.due, 'date')}</td>
        <td>${field('status', item.status, 'text', ['Pendente', 'Pago', 'Negociar'])}</td>
        <td><button class="delete" onclick="removeRow('debts', ${index})" aria-label="Remover dívida">×</button></td>
      </tr>
    `;
  }).join('');
  document.getElementById('debtRows').innerHTML = debtRows;

  const serviceRows = state.services.length
    ? state.services.map((item, index) => {
      const profit = (Number(item.amount) || 0) - (Number(item.cost) || 0) - (Number(item.travel) || 0);
      return `
        <tr>
          <td>${field('date', item.date, 'date')}</td>
          <td>${field('client', item.client)}</td>
          <td>${field('work', item.work)}</td>
          <td>${field('amount', item.amount, 'number')}</td>
          <td>${field('cost', item.cost, 'number')}</td>
          <td>${field('travel', item.travel, 'number')}</td>
          <td>${brl(profit)}</td>
          <td>${field('status', item.status, 'text', ['Pendente', 'Recebido'])}</td>
          <td><button class="delete" onclick="removeRow('services', ${index})" aria-label="Remover atendimento">×</button></td>
        </tr>
      `;
    }).join('')
    : '<tr><td colspan="9" class="empty">Seus atendimentos aparecem aqui. Adicione o primeiro quando quiser.</td></tr>';
  document.getElementById('serviceRows').innerHTML = serviceRows;

  const deposits = [
    ...state.savings.map((item, index) => ({ ...item, bucket: 'Reserva', arrayName: 'savings', index })),
    ...state.moto.map((item, index) => ({ ...item, bucket: 'Moto', arrayName: 'moto', index }))
  ];
  const depositRows = deposits.map((item) => `
    <tr>
      <td>${depositField(item.arrayName, item.index, 'date', item.date, 'date')}</td>
      <td>${escapeHtml(item.bucket)}</td>
      <td>${depositField(item.arrayName, item.index, 'note', item.note)}</td>
      <td>${depositField(item.arrayName, item.index, 'amount', item.amount, 'number')}</td>
      <td><button class="delete" onclick="removeRow('${item.arrayName}', ${item.index})" aria-label="Remover depósito">×</button></td>
    </tr>
  `).join('');
  document.getElementById('savingRows').innerHTML = depositRows || '<tr><td colspan="5" class="empty">Nenhum depósito registrado ainda.</td></tr>';

  const monthRows = state.months.map((item) => {
    const balance = (Number(item.salary) || 0) + (Number(item.extra) || 0)
      - (Number(item.expenses) || 0) - (Number(item.debt) || 0) - (Number(item.saved) || 0);
    return `
      <tr>
        <td>${field('month', item.month)}</td>
        <td>${field('salary', item.salary, 'number')}</td>
        <td>${field('extra', item.extra, 'number')}</td>
        <td>${field('expenses', item.expenses, 'number')}</td>
        <td>${field('debt', item.debt, 'number')}</td>
        <td>${field('saved', item.saved, 'number')}</td>
        <td>${brl(balance)}</td>
      </tr>
    `;
  }).join('');
  document.getElementById('monthRows').innerHTML = monthRows;

  bindInputs();
  updateDashboard();
}

// Salva edições de qualquer tabela
function bindInputs() {
  document.querySelectorAll('[data-k]').forEach((input) => {
    input.onchange = () => {
      const value = input.type === 'number' ? Number(input.value) : input.value;

      if (input.dataset.arr) {
        state[input.dataset.arr][Number(input.dataset.i)][input.dataset.k] = value;
      } else {
        const sectionName = input.closest('section').id.replace('page-', '');
        const arrayName = {
          movimentos: 'movements',
          dividas: 'debts',
          servicos: 'services',
          plano: 'months'
        }[sectionName];
        const rowIndex = [...input.closest('tbody').rows].indexOf(input.closest('tr'));
        state[arrayName][rowIndex][input.dataset.k] = value;
      }

      saveState();
    };
  });
}

function saveState() {
  const badge = document.getElementById('saveStatus');
  if (badge) {
    badge.textContent = 'Salvando…';
    badge.classList.add('saving');
  }

  try {
    localStorage.setItem('meuDinheiro2027', JSON.stringify(state));
  } catch (error) {
    if (badge) badge.textContent = 'Não foi possível salvar';
  }

  render();
  const savedBadge = document.getElementById('saveStatus');
  if (savedBadge) {
    savedBadge.textContent = 'Salvo neste navegador';
    savedBadge.classList.remove('saving');
  }
}

// Botões para adicionar e remover linhas
function addRow(listName) {
  if (listName === 'movements') {
    state.movements.push({ date: '2027-01-05', description: '', type: 'Saída', category: 'Variável', amount: 0 });
  }
  if (listName === 'debts') {
    state.debts.push({ name: 'Nova dívida', initial: 0, paid: 0, due: '2027-01-31', status: 'Pendente' });
  }
  if (listName === 'services') {
    state.services.push({ date: '2027-01-01', client: '', work: '', amount: 100, cost: 0, travel: 0, status: 'Pendente' });
  }
  if (listName === 'savings') {
    state.savings.push({ date: '2027-01-05', note: '', amount: 0 });
  }
  if (listName === 'moto') {
    state.moto.push({ date: '2027-01-05', note: '', amount: 0 });
  }
  if (listName === 'months') {
    state.months.push({ month: 'Novo mês', salary: 800, extra: 0, expenses: 310, debt: 0, saved: 0 });
  }

  saveState();
}

function removeRow(listName, index) {
  state[listName].splice(index, 1);
  saveState();
}

// Recalcula indicadores e gráficos do painel
function updateDashboard() {
  const income = state.movements
    .filter((item) => item.type === 'Entrada')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const expenses = state.movements
    .filter((item) => item.type === 'Saída')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const debt = state.debts
    .reduce((sum, item) => sum + Math.max(0, (Number(item.initial) || 0) - (Number(item.paid) || 0)), 0);
  const paidDebt = state.debts.reduce((sum, item) => sum + (Number(item.paid) || 0), 0);
  const reserve = state.savings.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const moto = state.moto.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const receivedServices = state.services
    .filter((item) => item.status === 'Recebido')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const serviceProfit = state.services
    .filter((item) => item.status === 'Recebido')
    .reduce((sum, item) => sum + (Number(item.amount) || 0) - (Number(item.cost) || 0) - (Number(item.travel) || 0), 0);

  const setText = (id, value) => {
    document.getElementById(id).textContent = value;
  };

  setText('metricSaldo', brl(income - expenses));
  setText('metricRenda', brl(income));
  setText('metricDivida', brl(debt));
  setText('metricReserva', brl(reserve));
  setText('debtSummary', brl(debt));
  setText('paidDebt', brl(paidDebt));
  setText('remainingDebt', brl(debt));
  setText('movIn', brl(income));
  setText('movOut', brl(expenses));
  setText('movBalance', brl(income - expenses));
  setText('serviceCount', state.services.length);
  setText('serviceReceived', brl(receivedServices));
  setText('serviceProfit', brl(serviceProfit));
  setText('goalSaved', brl(reserve));
  setText('goalLeft', brl(Math.max(0, 5000 - reserve)));
  setText('motoSaved', brl(moto));
  setText('motoLeft', brl(Math.max(0, 20000 - moto)));

  const reservePercent = Math.min(100, reserve / 50);
  const motoPercent = Math.min(100, moto / 200);
  ['reserveBar', 'goalProgress'].forEach((id) => {
    document.getElementById(id).style.width = `${reservePercent}%`;
  });
  ['motoBar', 'motoProgress'].forEach((id) => {
    document.getElementById(id).style.width = `${motoPercent}%`;
  });
  setText('reservePct', `${Math.round(reservePercent)}% concluído`);
  setText('motoPct', `${Math.round(motoPercent)}% concluído`);
  setText('goalPercent', `${Math.round(reservePercent)}%`);
  setText('motoPercent', `${Math.round(motoPercent)}%`);

  const debtBars = state.debts.map((item) => {
    const remaining = Math.max(0, (Number(item.initial) || 0) - (Number(item.paid) || 0));
    const percent = Number(item.initial) ? Math.min(100, 100 * remaining / Number(item.initial)) : 0;
    const barClass = item.name.toLowerCase().includes('placa') ? 'bar gold' : 'bar';
    return `
      <div class="debtline">
        <div class="debtlinehead"><span>${escapeHtml(item.name)}</span><span>${brl(remaining)}</span></div>
        <div class="${barClass}"><i style="width: ${percent}%"></i></div>
      </div>
    `;
  }).join('');
  document.getElementById('debtBars').innerHTML = debtBars;

  const recentMovements = [...state.movements].slice(-4).reverse().map((item) => `
    <table class="activity">
      <tr>
        <td>${escapeHtml(item.description)}<small>${item.date ? new Date(`${item.date}T12:00:00`).toLocaleDateString('pt-BR') : ''}</small></td>
        <td style="color: ${item.type === 'Entrada' ? '#167c78' : '#ca6756'}">${item.type === 'Entrada' ? '+' : '−'} ${brl(item.amount)}</td>
      </tr>
    </table>
  `).join('');
  document.getElementById('recent').innerHTML = recentMovements;

  drawChart();
}

function drawChart() {
  const width = 700;
  const height = 190;
  const padding = 26;
  const maxValue = 1000;
  const months = state.months.slice(0, 12);
  const stepX = (width - 2 * padding) / 11;
  const yPosition = (value) => height - padding - (Math.max(0, value) / maxValue) * (height - 2 * padding);

  const makeLine = (key, color) => {
    const points = months.map((month, index) => `${padding + index * stepX},${yPosition(month[key])}`).join(' ');
    return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  };
  const labels = months.map((month, index) => `
    <text x="${padding + index * stepX}" y="${height - 3}" text-anchor="middle" fill="#94a3a8" font-size="9">${escapeHtml(month.month.slice(0, 3))}</text>
  `).join('');
  const grid = [0, 250, 500, 750, 1000].map((value) => `
    <line x1="${padding}" y1="${yPosition(value)}" x2="${width - padding}" y2="${yPosition(value)}" stroke="#edf2f2"/>
    <text x="0" y="${yPosition(value) + 3}" fill="#9aa8ad" font-size="8">${value === 0 ? '0' : `${value / 1000}k`}</text>
  `).join('');

  document.getElementById('chart').innerHTML = `
    <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
      ${grid}
      ${makeLine('salary', '#167c78')}
      ${makeLine('expenses', '#f0be5e')}
      ${makeLine('debt', '#ed806c')}
      ${labels}
    </svg>
  `;
}

// Navegação entre as áreas
function showPage(name) {
  document.querySelectorAll('.section').forEach((section) => section.classList.remove('active'));
  document.getElementById(`page-${name}`).classList.add('active');
  document.querySelectorAll('.nav button').forEach((button) => {
    button.classList.toggle('active', button.dataset.page === name);
  });

  const pageNames = {
    inicio: 'Início',
    movimentos: 'Movimentos',
    dividas: 'Dívidas',
    servicos: 'Serviços',
    metas: 'Metas',
    plano: 'Plano 2027'
  };
  document.getElementById('crumb').textContent = pageNames[name];
  window.scrollTo(0, 0);
}

document.querySelectorAll('.nav button').forEach((button) => {
  button.addEventListener('click', () => showPage(button.dataset.page));
});

render();
