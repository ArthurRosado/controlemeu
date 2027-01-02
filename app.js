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

const NAV_ITEMS = [
  { id: 'inicio', title: 'Início', icon: '◫', pinned: true },
  { id: 'movimentos', title: 'Movimentos', icon: '⇄' },
  { id: 'cartoes', title: 'Cartões', icon: '▣' },
  { id: 'dividas', title: 'Dívidas', icon: '◉' },
  { id: 'servicos', title: 'Serviços', icon: '⌘' },
  { id: 'metas', title: 'Metas', icon: '⚑' },
  { id: 'plano', title: 'Plano mensal', icon: '▦' },
  { id: 'personalizar', title: 'Personalizar', icon: '⚙', pinned: true }
];

// O painel começa vazio; cada pessoa registra seus próprios dados.
const initialData = {
  name: '',
  setupComplete: false,
  introCompleted: false,
  profile: {},
  goals: { items: [] },
  goalDeposits: [],
  movements: [],
  debts: [],
  creditCards: [],
  creditCardMonth: '',
  creditCardInvoices: {},
  accounts: [],
  categories: [],
  recurringRules: [],
  installmentSeries: [],
  movementSettings: { visibleColumns: ['date', 'description', 'type', 'category', 'account', 'method', 'status', 'amount'], showValues: true, groupByDate: false },
  services: [],
  months: [],
  monthlyPlans: {},
  budgetSettings: { thresholds: [50, 80, 100], notificationsEnabled: true, showHomeAlerts: true },
  budgetAlertHistory: [],
  budgetSelectedMonth: '',
  navigation: { labels: {}, hidden: {}, order: NAV_ITEMS.map((item) => item.id) }
};

let state;
let cloudUser = null;
let cloudSaveTimer = null;
let cloudSaveQueue = Promise.resolve();

try {
  const savedState = localStorage.getItem('meuDinheiroPersonalizado');
  state = savedState ? JSON.parse(savedState) : structuredClone(initialData);
  state.goals ||= { reserve: 0, moto: 0, reserveName: '', motoName: '' };
  state.goalDeposits ||= [];
  state.name ||= '';
  state.profile ||= {};
  state.setupComplete ||= false;
  state.introCompleted = state.introCompleted === undefined ? Boolean(state.setupComplete) : Boolean(state.introCompleted);
  state.creditCards ||= [];
  state.creditCardMonth ||= '';
  state.creditCardInvoices ||= {};
  state.accounts ||= [];
  state.categories ||= [];
  state.recurringRules ||= [];
  state.installmentSeries ||= [];
  state.movementSettings ||= { visibleColumns: ['date', 'description', 'type', 'category', 'account', 'method', 'status', 'amount'], showValues: true, groupByDate: false };
  state.monthlyPlans ||= {};
  state.budgetSettings = {
    thresholds: [50, 80, 100],
    notificationsEnabled: true,
    showHomeAlerts: true,
    ...(state.budgetSettings || {})
  };
  if (!Array.isArray(state.budgetSettings.thresholds) || state.budgetSettings.thresholds.length !== 3) {
    state.budgetSettings.thresholds = [50, 80, 100];
  }
  state.budgetAlertHistory ||= [];
  state.budgetSelectedMonth ||= '';
  state.navigation ||= { labels: {}, hidden: {}, order: [] };
  state.navigation.labels ||= {};
  state.navigation.hidden ||= {};
  const currentOrder = Array.isArray(state.navigation.order) ? state.navigation.order : [];
  state.navigation.order = [...new Set([...currentOrder, ...NAV_ITEMS.map((item) => item.id)])]
    .filter((id) => NAV_ITEMS.some((item) => item.id === id));
  if (!state.navigation.creditCardTabVisibilityInitialized) {
    state.navigation.hidden.cartoes = false;
    state.navigation.creditCardTabVisibilityInitialized = true;
  }
} catch (error) {
  state = structuredClone(initialData);
}

FinanceCore.migrateState(state);

// Converte os dois objetivos do formato antigo para a lista flexível.
if (!Array.isArray(state.goals.items)) {
  const oldGoals = state.goals;
  const oldSavings = Array.isArray(state.savings) ? state.savings : [];
  const oldMoto = Array.isArray(state.moto) ? state.moto : [];
  const items = [];
  if (oldGoals.reserveName || Number(oldGoals.reserve) || oldSavings.length) {
    items.push({ id: 'goal-primary', name: oldGoals.reserveName || 'Objetivo principal', target: Number(oldGoals.reserve) || 0, months: 12 });
  }
  if (oldGoals.motoName || Number(oldGoals.moto) || oldMoto.length) {
    items.push({ id: 'goal-secondary', name: oldGoals.motoName || 'Segundo objetivo', target: Number(oldGoals.moto) || 0, months: 12 });
  }
  state.goals = { items };
  state.goalDeposits = [
    ...oldSavings.map((item) => ({ ...item, goalId: 'goal-primary' })),
    ...oldMoto.map((item) => ({ ...item, goalId: 'goal-secondary' }))
  ];
}
state.goals.items ||= [];
state.goalDeposits ||= [];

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
  document.getElementById('movementRows').innerHTML = '';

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

  const depositRows = state.goalDeposits.map((item, index) => {
    const goal = state.goals.items.find((entry) => entry.id === item.goalId);
    return `
    <tr>
      <td>${depositField('goalDeposits', index, 'date', item.date, 'date')}</td>
      <td>${escapeHtml(goal?.name || 'Meta removida')}</td>
      <td>${depositField('goalDeposits', index, 'note', item.note)}</td>
      <td>${depositField('goalDeposits', index, 'amount', item.amount, 'number')}</td>
      <td><button class="delete" onclick="removeRow('goalDeposits', ${index})" aria-label="Remover depósito">×</button></td>
    </tr>
  `;
  }).join('');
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
  renderBudgetPlanner();
  renderCreditCards();
  renderMovementCenter();
  renderNavigation();
  renderTabSettings();
}

function navigationTitle(item) {
  return state.navigation.labels[item.id]?.trim() || item.title;
}

function renderNavigation() {
  const nav = document.getElementById('nav');
  const activePage = document.querySelector('.section.active')?.id.replace('page-', '');
  const items = state.navigation.order
    .map((id) => NAV_ITEMS.find((item) => item.id === id))
    .filter((item) => item && (item.pinned || !state.navigation.hidden[item.id]));

  nav.innerHTML = items.map((item) => `
    <button class="${item.id === activePage ? 'active' : ''}" data-page="${item.id}" type="button">
      <span class="ico">${item.icon}</span>
      <span class="navtext">${escapeHtml(navigationTitle(item))}</span>
    </button>
  `).join('');
  document.querySelectorAll('[data-tab-heading]').forEach((heading) => {
    const item = NAV_ITEMS.find((entry) => entry.id === heading.dataset.tabHeading);
    if (item) heading.textContent = navigationTitle(item);
  });
}

function renderTabSettings() {
  const container = document.getElementById('tabSettings');
  if (!container) return;
  const items = state.navigation.order
    .map((id) => NAV_ITEMS.find((item) => item.id === id))
    .filter(Boolean);

  container.innerHTML = items.map((item, index) => `
    <div class="tab-setting-row">
      <div class="tab-setting-name">
        <label for="tab-title-${item.id}">Nome da aba</label>
        <input id="tab-title-${item.id}" type="text" maxlength="40" value="${escapeHtml(navigationTitle(item))}" data-tab-title="${item.id}">
      </div>
      <label class="tab-setting-visible">
        <input type="checkbox" data-tab-visible="${item.id}" ${item.pinned || !state.navigation.hidden[item.id] ? 'checked' : ''} ${item.pinned ? 'disabled' : ''}>
        Mostrar
      </label>
      <div class="tab-setting-order">
        <button type="button" data-move-tab="${item.id}" data-direction="-1" aria-label="Mover ${escapeHtml(navigationTitle(item))} para cima" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" data-move-tab="${item.id}" data-direction="1" aria-label="Mover ${escapeHtml(navigationTitle(item))} para baixo" ${index === items.length - 1 ? 'disabled' : ''}>↓</button>
      </div>
    </div>
  `).join('');
}

function moveTab(id, direction) {
  const from = state.navigation.order.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= state.navigation.order.length) return;
  const [item] = state.navigation.order.splice(from, 1);
  state.navigation.order.splice(to, 0, item);
  saveState();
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
        const movement = arrayName === 'movements' ? state.movements[rowIndex] : null;
        if (movement?.creditCardId && ['date', 'amount'].includes(input.dataset.k)) {
          const invoiceMonth = String(movement.date || '').slice(0, 7);
          state.creditCardInvoices[movement.creditCardId] ||= {};
          if (state.creditCardInvoices[movement.creditCardId][invoiceMonth]?.paid) {
            state.creditCardInvoices[movement.creditCardId][invoiceMonth] = { paid: false, paidAt: '' };
          }
        }
      }

      saveState();
    };
  });
}

function saveState() {
  FinanceCore.migrateState(state);
  const newBudgetAlerts = evaluateBudgetAlerts();
  let storageSaved = true;
  const badge = document.getElementById('saveStatus');
  if (badge) {
    badge.textContent = 'Salvando…';
    badge.classList.add('saving');
  }

  try {
    localStorage.setItem('meuDinheiroPersonalizado', JSON.stringify(state));
  } catch (error) {
    storageSaved = false;
    if (badge) badge.textContent = 'Não foi possível salvar';
  }

  if (cloudUser) {
    clearTimeout(cloudSaveTimer);
    cloudSaveTimer = setTimeout(() => {
      persistCloudState();
    }, 350);
  }

  render();
  const savedBadge = document.getElementById('saveStatus');
  if (savedBadge) {
    savedBadge.textContent = storageSaved
      ? (cloudUser ? 'Aguardando sincronização…' : 'Salvo neste navegador')
      : 'Falha ao salvar neste navegador';
    savedBadge.classList.toggle('saving', Boolean(cloudUser && storageSaved));
  }
  showBudgetToast(newBudgetAlerts);
}

function setAuthFeedback(message, isError = false) {
  const feedback = document.getElementById('authFeedback');
  feedback.textContent = message;
  feedback.dataset.error = String(isError);
}

function hasMeaningfulLocalState(candidate) {
  return Boolean(candidate?.setupComplete
    || candidate?.name
    || candidate?.movements?.length
    || candidate?.debts?.length
    || candidate?.services?.length
    || candidate?.creditCards?.length
    || candidate?.goalDeposits?.length
    || candidate?.goals?.items?.length);
}

function prepareCloudState(data) {
  const next = { ...structuredClone(initialData), ...(data && typeof data === 'object' ? data : {}) };
  next.goals = next.goals && typeof next.goals === 'object' ? next.goals : { items: [] };
  next.goals.items = Array.isArray(next.goals.items) ? next.goals.items : [];
  next.goalDeposits = Array.isArray(next.goalDeposits) ? next.goalDeposits : [];
  next.navigation = { ...structuredClone(initialData.navigation), ...(next.navigation || {}) };
  next.budgetSettings = { ...structuredClone(initialData.budgetSettings), ...(next.budgetSettings || {}) };
  state = FinanceCore.migrateState(next);
}

function updateCloudSaveStatus(message, failed = false) {
  const badge = document.getElementById('saveStatus');
  if (!badge) return;
  badge.textContent = message;
  badge.classList.toggle('saving', message === 'Salvando na nuvem…');
  badge.classList.toggle('save-error', failed);
}

function persistCloudState() {
  if (!cloudUser) return Promise.resolve();
  const snapshot = structuredClone(state);
  updateCloudSaveStatus('Salvando na nuvem…');
  cloudSaveQueue = cloudSaveQueue.catch(() => {}).then(async () => {
    if (!cloudUser) return;
    const { error } = await supabaseClient
      .from('user_app_state')
      .upsert({
        user_id: cloudUser.id,
        data: snapshot,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id' });
    if (error) throw error;
  }).then(() => {
    updateCloudSaveStatus('Salvo na nuvem');
    return true;
  }).catch((error) => {
    console.error('Falha ao salvar os dados na nuvem:', error);
    updateCloudSaveStatus('Falha ao salvar na nuvem', true);
    return false;
  });
  return cloudSaveQueue;
}

function showAuthenticatedApp() {
  document.getElementById('authGate').hidden = true;
  document.querySelector('.shell').classList.remove('app-locked');
  document.getElementById('accountEmail').textContent = cloudUser?.email || '';
  document.getElementById('accountEmail').title = cloudUser?.email || '';
  document.getElementById('accountMenuButton').textContent = (cloudUser?.email || 'A').trim().charAt(0).toLocaleUpperCase('pt-BR') || 'A';
  const welcomeScreen = document.getElementById('welcomeScreen');
  const nameInput = document.getElementById('userName');
  if (!state.setupComplete) {
    welcomeScreen.hidden = false;
    nameInput.value = state.name || '';
  } else {
    welcomeScreen.hidden = true;
    nameInput.value = state.name || '';
    document.getElementById('goalName').value = state.goals.items[0]?.name || '';
  }
  render();
  if (state.setupComplete && !state.introCompleted) openSiteIntroduction();
}

async function activateCloudSession(user) {
  setAuthFeedback('Carregando seus dados…');
  const { data: record, error } = await supabaseClient
    .from('user_app_state')
    .select('data')
    .eq('user_id', user.id)
    .maybeSingle();
  if (error) {
    setAuthFeedback(`Não consegui carregar seus dados: ${error.message}`, true);
    return;
  }

  cloudUser = user;
  if (record?.data) {
    prepareCloudState(record.data);
    updateCloudSaveStatus('Salvo na nuvem');
  } else {
    if (!hasMeaningfulLocalState(state)) state = structuredClone(initialData);
    else if (!window.confirm('Encontrei dados salvos neste navegador. Deseja importar esses dados para esta conta?')) {
      state = structuredClone(initialData);
    }
    FinanceCore.migrateState(state);
    await persistCloudState();
  }
  try {
    localStorage.setItem('meuDinheiroPersonalizado', JSON.stringify(state));
  } catch (error) {
    console.warn('Não foi possível manter uma cópia local dos dados.', error);
  }
  setAuthFeedback('');
  showAuthenticatedApp();
}

async function submitAuth(mode) {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const submit = document.getElementById('authSubmit');
  const signup = document.getElementById('authSignup');
  submit.disabled = true;
  signup.disabled = true;
  setAuthFeedback(mode === 'signup' ? 'Criando sua conta…' : 'Entrando…');
  try {
    const result = mode === 'signup'
      ? await supabaseClient.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}` }
      })
      : await supabaseClient.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    if (!result.data.session || !result.data.user) {
      setAuthFeedback('Conta criada. Confirme seu e-mail e depois entre no ControleMeu.');
      return;
    }
    await activateCloudSession(result.data.user);
  } catch (error) {
    setAuthFeedback(error.message || 'Não foi possível acessar sua conta.', true);
  } finally {
    submit.disabled = false;
    signup.disabled = false;
  }
}

document.getElementById('authForm').addEventListener('submit', (event) => {
  event.preventDefault();
  submitAuth('signin');
});
document.getElementById('authSignup').addEventListener('click', () => submitAuth('signup'));
document.getElementById('googleSignIn').addEventListener('click', async () => {
  setAuthFeedback('Conectando com o Google…');
  try {
    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}${window.location.pathname}` }
    });
    if (error) throw error;
  } catch (error) {
    setAuthFeedback(error.message || 'Não foi possível entrar com o Google.', true);
  }
});

function closeAccountMenu() {
  const menu = document.getElementById('accountMenu');
  if (menu.open) menu.close();
  document.getElementById('accountMenuButton').setAttribute('aria-expanded', 'false');
}

document.getElementById('accountMenuButton').addEventListener('click', (event) => {
  event.stopPropagation();
  const menu = document.getElementById('accountMenu');
  if (!menu.open) menu.showModal();
  document.getElementById('accountMenuButton').setAttribute('aria-expanded', 'true');
});
document.getElementById('closeAccountMenu').addEventListener('click', closeAccountMenu);
document.getElementById('accountMenu').addEventListener('close', () => {
  document.getElementById('accountMenuButton').setAttribute('aria-expanded', 'false');
});

async function endCloudSession(clearEmail = false) {
  closeAccountMenu();
  clearTimeout(cloudSaveTimer);
  await persistCloudState();
  const { error } = await supabaseClient.auth.signOut();
  if (error) {
    updateCloudSaveStatus('Não foi possível sair', true);
    return;
  }
  const previousEmail = cloudUser?.email || '';
  cloudUser = null;
  state = structuredClone(initialData);
  try { localStorage.removeItem('meuDinheiroPersonalizado'); } catch (storageError) { /* sessão remota continua encerrada */ }
  document.getElementById('authGate').hidden = false;
  document.querySelector('.shell').classList.add('app-locked');
  document.getElementById('accountEmail').textContent = '';
  document.getElementById('authPassword').value = '';
  document.getElementById('authEmail').value = clearEmail ? '' : previousEmail;
  setAuthFeedback(clearEmail ? 'Agora entre com outro usuário.' : 'Você saiu da sua conta.');
  if (clearEmail) document.getElementById('authEmail').focus();
}

document.getElementById('switchAccountButton').addEventListener('click', () => endCloudSession(true));
document.getElementById('signOutButton').addEventListener('click', () => endCloudSession(false));

async function startCloudApp() {
  document.querySelector('.shell').classList.add('app-locked');
  document.getElementById('authGate').hidden = false;
  setAuthFeedback('Verificando sua sessão…');
  try {
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    if (data.session?.user) {
      await activateCloudSession(data.session.user);
    } else {
      setAuthFeedback('Entre na sua conta ou crie uma nova.');
    }
  } catch (error) {
    setAuthFeedback(`Não consegui conectar ao Supabase: ${error.message}`, true);
  }
}

// Botões para adicionar e remover linhas
function addRow(listName) {
  if (listName === 'movements') {
    state.movements.push({ date: new Date().toISOString().slice(0, 10), description: '', type: 'Saída', category: '', amount: '' });
  }
  if (listName === 'debts') {
    state.debts.push({ name: '', initial: '', paid: '', due: '', status: 'Pendente' });
  }
  if (listName === 'services') {
    state.services.push({ date: new Date().toISOString().slice(0, 10), client: '', work: '', amount: '', cost: '', travel: '', status: 'Pendente' });
  }
  if (listName === 'months') {
    state.months.push({ month: '', salary: '', extra: '', expenses: '', debt: '', saved: '' });
  }

  saveState();
}

function removeRow(listName, index) {
  state[listName].splice(index, 1);
  saveState();
}

function renderGoals() {
  const container = document.getElementById('goalCards');
  if (!container) return;
  const monthKey = todayISO().slice(0, 7);
  const currentIncome = state.movements
    .filter((item) => item.type === 'Entrada' && item.date?.startsWith(monthKey))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const currentExpenses = state.movements
    .filter((item) => item.type === 'Saída' && !item.isCardPayment && item.date?.startsWith(monthKey))
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const monthlyIncome = currentIncome || Number(state.profile?.monthlyIncome) || 0;
  const available = Math.max(0, monthlyIncome - currentExpenses);

  if (!state.goals.items.length) {
    container.innerHTML = '<div class="card empty goal-empty">Você ainda não criou metas. Use o formulário acima para adicionar a primeira.</div>';
    return;
  }

  container.innerHTML = state.goals.items.map((goal) => {
    const saved = state.goalDeposits
      .filter((item) => item.goalId === goal.id)
      .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const target = Number(goal.target) || 0;
    const remaining = Math.max(0, target - saved);
    const months = Math.max(1, Number(goal.months) || 1);
    const monthlyNeeded = remaining / months;
    const percent = target ? Math.min(100, 100 * saved / target) : 0;
    const incomeShare = monthlyIncome ? monthlyNeeded / monthlyIncome * 100 : 0;
    const fitMessage = monthlyIncome
      ? `Renda usada: ${brl(monthlyIncome)}/mês; despesas registradas neste mês: ${brl(currentExpenses)}. ${monthlyNeeded <= available ? 'A parcela cabe no saldo estimado após essas despesas.' : 'A parcela supera o saldo estimado após essas despesas.'}`
      : 'Registre uma entrada mensal para comparar essa parcela com sua renda.';
    return `
      <article class="card goal-card">
        <div class="goal-card-top"><h2>${escapeHtml(goal.name || 'Meta sem nome')}</h2><span class="badge">${Math.round(percent)}% concluído</span></div>
        <div class="goal-card-fields">
          <label>Nome<input type="text" maxlength="60" data-goal-id="${escapeHtml(goal.id)}" data-goal-field="name" value="${escapeHtml(goal.name)}"></label>
          <label>Valor desejado (R$)<input type="number" min="0.01" step="0.01" data-goal-id="${escapeHtml(goal.id)}" data-goal-field="target" value="${escapeHtml(goal.target)}"></label>
          <label>Prazo (meses)<input type="number" min="1" step="1" data-goal-id="${escapeHtml(goal.id)}" data-goal-field="months" value="${months}"></label>
        </div>
        <div class="prog"><div class="progtext"><span>Guardado <strong>${brl(saved)}</strong></span><span>Falta <strong>${brl(remaining)}</strong></span></div><div class="bar"><i style="width:${percent}%"></i></div></div>
        <div class="goal-monthly">Para chegar em ${months} meses, guarde <strong>${brl(monthlyNeeded)} por mês</strong>. Isso equivale a ${monthlyIncome ? `${incomeShare.toFixed(1)}% da renda mensal de ${brl(monthlyIncome)}` : 'uma parte da renda mensal ainda não informada'}. ${fitMessage}</div>
        <div class="goal-card-actions"><button class="primary" type="button" onclick="addGoalDeposit('${escapeHtml(goal.id)}')">＋ Registrar depósito</button><button class="goal-delete" type="button" onclick="deleteGoal('${escapeHtml(goal.id)}')">Excluir meta</button></div>
      </article>
    `;
  }).join('');
}

function createGoal() {
  const nameInput = document.getElementById('newGoalName');
  const amountInput = document.getElementById('newGoalAmount');
  const monthsInput = document.getElementById('newGoalMonths');
  const name = nameInput.value.trim();
  const target = Number(amountInput.value);
  const months = Number(monthsInput.value);
  if (!name || !(target > 0) || !(months > 0)) {
    (!name ? nameInput : !(target > 0) ? amountInput : monthsInput).focus();
    return;
  }
  state.goals.items.push({ id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, target, months: Math.round(months) });
  nameInput.value = '';
  amountInput.value = '';
  monthsInput.value = '12';
  saveState();
}

function addGoalDeposit(goalId) {
  state.goalDeposits.push({ goalId, date: todayISO(), note: '', amount: '' });
  saveState();
  showPage('metas');
  document.getElementById('savingRows').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function deleteGoal(goalId) {
  state.goals.items = state.goals.items.filter((goal) => goal.id !== goalId);
  state.goalDeposits = state.goalDeposits.filter((item) => item.goalId !== goalId);
  saveState();
}

function openMovementModal(type = 'Saída') {
  const modal = document.getElementById('movementModal');
  const form = document.getElementById('movementForm');
  form.reset();
  form.elements.type.disabled = false;
  form.elements.type.value = type;
  form.elements.creditCardId.value = '';
  form.elements.date.value = todayISO();
  form.elements.paidDate.value = todayISO();
  form.elements.category.value = type === 'Entrada'
    ? (state.categories.find((item) => item.active !== false && item.name === 'Renda')?.name || '')
    : (state.categories.find((item) => item.active !== false)?.name || '');
  form.elements.status.value = type === 'Entrada' ? 'Recebido' : 'Pago';
  form.elements.paymentMethod.value = '';
  if (typeof movementSetFormType === 'function') movementSetFormType();
  document.getElementById('movementModalTitle').textContent = 'Adicionar transação';
  if (typeof modal.showModal === 'function') {
    modal.showModal();
  } else {
    modal.setAttribute('open', '');
  }
  form.elements.amount.focus();
}

function openCardPurchaseModal(cardId) {
  const card = state.creditCards.find((item) => item.id === cardId);
  if (!card) return;
  openMovementModal();
  const form = document.getElementById('movementForm');
  form.elements.creditCardId.value = card.id;
  form.elements.type.value = 'Saída';
  form.elements.paymentMethod.value = 'Cartão de crédito';
  form.elements.selectedCreditCardId.value = card.id;
  form.elements.category.value = state.categories.find((item) => item.active !== false)?.name || '';
  form.elements.type.disabled = true;
  if (typeof movementSetFormType === 'function') movementSetFormType();
  document.getElementById('movementModalTitle').textContent = `Compra em ${card.name}`;
  form.elements.description.focus();
}

function closeMovementModal() {
  const modal = document.getElementById('movementModal');
  if (typeof modal.close === 'function' && modal.open) {
    modal.close();
  } else {
    modal.removeAttribute('open');
  }
}

// Recalcula indicadores e gráficos do painel
function updateDashboard() {
  const currentMonth = todayISO().slice(0, 7);
  const income = state.movements
    .filter((item) => item.date?.startsWith(currentMonth) && item.type === 'Entrada' && !['Cancelado', 'Agendado'].includes(item.status))
    .reduce((sum, item) => sum + FinanceCore.movementAmount(item), 0);
  const expenses = state.movements
    .filter((item) => item.date?.startsWith(currentMonth) && item.type === 'Saída' && !item.isCardPayment && !['Cancelado', 'Agendado'].includes(item.status))
    .reduce((sum, item) => sum + FinanceCore.movementAmount(item), 0);
  const debt = state.debts
    .reduce((sum, item) => sum + Math.max(0, (Number(item.initial) || 0) - (Number(item.paid) || 0)), 0);
  const paidDebt = state.debts.reduce((sum, item) => sum + (Number(item.paid) || 0), 0);
  const firstGoal = state.goals.items[0];
  const secondGoal = state.goals.items[1];
  const allSaved = state.goalDeposits.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const reserve = firstGoal ? state.goalDeposits.filter((item) => item.goalId === firstGoal.id).reduce((sum, item) => sum + (Number(item.amount) || 0), 0) : 0;
  const moto = secondGoal ? state.goalDeposits.filter((item) => item.goalId === secondGoal.id).reduce((sum, item) => sum + (Number(item.amount) || 0), 0) : 0;
  const receivedServices = state.services
    .filter((item) => item.status === 'Recebido')
    .reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  const serviceProfit = state.services
    .filter((item) => item.status === 'Recebido')
    .reduce((sum, item) => sum + (Number(item.amount) || 0) - (Number(item.cost) || 0) - (Number(item.travel) || 0), 0);

  const setText = (id, value) => {
    const element = document.getElementById(id);
    if (element) element.textContent = value;
  };

  const hasMovements = state.movements.length > 0;
  const hasAnyFinancialData = hasMovements || hasDebts || state.services.length > 0 || state.goalDeposits.length > 0;
  const hasDebts = state.debts.length > 0;
  const hasSavings = allSaved > 0;
  const hasMoto = moto > 0;
  const hasServices = state.services.length > 0;
  setText('metricSaldo', hasMovements ? brl(income - expenses) : (hasAnyFinancialData ? brl(0) : 'Este espaço começa em branco'));
  setText('metricRenda', hasMovements ? brl(income) : '—');
  setText('metricDivida', hasDebts ? brl(debt) : '—');
  setText('metricReserva', hasSavings ? brl(allSaved) : '—');
  setText('debtSummary', hasDebts ? brl(debt) : '—');
  setText('paidDebt', hasDebts ? brl(paidDebt) : '—');
  setText('remainingDebt', hasDebts ? brl(debt) : '—');
  setText('movIn', hasMovements ? brl(income) : '—');
  setText('movOut', hasMovements ? brl(expenses) : '—');
  setText('movBalance', hasMovements ? brl(income - expenses) : '—');
  setText('serviceCount', state.services.length || '—');
  setText('serviceReceived', hasServices ? brl(receivedServices) : '—');
  setText('serviceProfit', hasServices ? brl(serviceProfit) : '—');
  setText('homeGoalName', firstGoal?.name || 'Seu objetivo');
  setText('homeOtherGoalName', secondGoal?.name || 'Outro objetivo');
  setText('metricGoalLabel', firstGoal ? `${firstGoal.name} guardado` : 'Objetivos guardados');
  setText('planGoalLabel', firstGoal ? `${firstGoal.name} depositado` : 'Valor destinado aos objetivos');
  const firstPercent = firstGoal?.target ? Math.min(100, 100 * reserve / Number(firstGoal.target)) : 0;
  const secondPercent = secondGoal?.target ? Math.min(100, 100 * moto / Number(secondGoal.target)) : 0;
  document.getElementById('reserveBar').style.width = `${firstPercent}%`;
  document.getElementById('motoBar').style.width = `${secondPercent}%`;
  setText('reservePct', firstGoal?.target ? `${Math.round(firstPercent)}% concluído` : 'Defina uma meta');
  setText('motoPct', secondGoal?.target ? `${Math.round(secondPercent)}% concluído` : 'Defina uma meta');
  renderGoals();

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
  document.querySelector('.welcome').hidden = hasAnyFinancialData;

  const name = state.name.trim();
  document.querySelectorAll('[data-user-name]').forEach((element) => { element.textContent = name || 'seu'; });
  const avatar = document.querySelector('.avatar');
  if (avatar) avatar.textContent = name ? name.charAt(0).toLocaleUpperCase('pt-BR') : '•';
  drawChart();
}

function drawChart() {
  const width = 700;
  const height = 190;
  const padding = 26;
  const year = Number(todayISO().slice(0, 4));
  const months = Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, '0')}`;
    const rows = state.movements.filter((item) => item.date?.startsWith(key) && !['Cancelado', 'Agendado'].includes(item.status));
    return {
      month: new Date(year, index, 1).toLocaleDateString('pt-BR', { month: 'short' }),
      salary: rows.filter((item) => item.type === 'Entrada').reduce((sum, item) => sum + FinanceCore.movementAmount(item), 0),
      expenses: rows.filter((item) => item.type === 'Saída' && !item.isCardPayment).reduce((sum, item) => sum + FinanceCore.movementAmount(item), 0),
      debt: 0
    };
  });
  if (!months.some((month) => month.salary || month.expenses)) {
    document.getElementById('chart').innerHTML = '<div class="empty">Registre uma entrada ou despesa para iniciar seu gráfico anual.</div>';
    return;
  }
  const maxValue = Math.max(1, ...months.flatMap((month) => [Number(month.salary) || 0, Number(month.extra) || 0, Number(month.expenses) || 0, Number(month.debt) || 0, Number(month.saved) || 0]));
  const stepX = (width - 2 * padding) / 11;
  const yPosition = (value) => height - padding - (Math.max(0, value) / maxValue) * (height - 2 * padding);

  const makeLine = (key, color) => {
    const points = months.map((month, index) => `${padding + index * stepX},${yPosition(month[key])}`).join(' ');
    return `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  };
  const labels = months.map((month, index) => `
    <text x="${padding + index * stepX}" y="${height - 3}" text-anchor="middle" fill="#94a3a8" font-size="9">${escapeHtml(month.month.slice(0, 3))}</text>
  `).join('');
  const grid = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const value = maxValue * fraction;
    return `
    <line x1="${padding}" y1="${yPosition(value)}" x2="${width - padding}" y2="${yPosition(value)}" stroke="#edf2f2"/>
    <text x="0" y="${yPosition(value) + 3}" fill="#9aa8ad" font-size="8">${brl(value)}</text>
  `;
  }).join('');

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
  if (!document.getElementById(`page-${name}`)) return;
  document.querySelectorAll('.section').forEach((section) => section.classList.remove('active'));
  document.getElementById(`page-${name}`).classList.add('active');
  document.querySelectorAll('.nav button').forEach((button) => {
    button.classList.toggle('active', button.dataset.page === name);
  });

  const item = NAV_ITEMS.find((entry) => entry.id === name);
  document.getElementById('crumb').textContent = item ? navigationTitle(item) : 'Início';
  window.scrollTo(0, 0);
}

document.getElementById('nav').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-page]');
  if (button) showPage(button.dataset.page);
});

document.getElementById('tabSettings').addEventListener('change', (event) => {
  const titleInput = event.target.closest('[data-tab-title]');
  if (titleInput) {
    const { tabTitle: id } = titleInput.dataset;
    const value = titleInput.value.trim();
    state.navigation.labels[id] = value === NAV_ITEMS.find((item) => item.id === id)?.title ? '' : value;
    if (state.navigation.labels[id] === '') delete state.navigation.labels[id];
    saveState();
    return;
  }

  const visibilityInput = event.target.closest('[data-tab-visible]');
  if (visibilityInput) {
    const id = visibilityInput.dataset.tabVisible;
    state.navigation.hidden[id] = !visibilityInput.checked;
    saveState();
  }
});

document.getElementById('tabSettings').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-move-tab]');
  if (button) moveTab(button.dataset.moveTab, Number(button.dataset.direction));
});

document.getElementById('createGoalButton').addEventListener('click', createGoal);
document.getElementById('goalCards').addEventListener('change', (event) => {
  const input = event.target.closest('[data-goal-id][data-goal-field]');
  if (!input) return;
  const goal = state.goals.items.find((item) => item.id === input.dataset.goalId);
  if (!goal) return;
  goal[input.dataset.goalField] = input.dataset.goalField === 'name'
    ? input.value.trim()
    : Number(input.value) || 0;
  saveState();
});

document.getElementById('closeMovementModal').addEventListener('click', closeMovementModal);
document.getElementById('cancelMovement').addEventListener('click', closeMovementModal);
document.getElementById('movementModal').addEventListener('click', (event) => {
  if (event.target === event.currentTarget) closeMovementModal();
});
document.addEventListener('keydown', (event) => {
  const modal = document.getElementById('movementModal');
  if (event.key === 'Escape' && modal.hasAttribute('open') && typeof modal.close !== 'function') closeMovementModal();
});

const welcomeScreen = document.getElementById('welcomeScreen');
const nameInput = document.getElementById('userName');
const todayISO = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
function openDashboard() {
  const name = nameInput.value.trim();
  const goalName = document.getElementById('goalName').value.trim();
  const incomeValue = document.getElementById('monthlyIncome').value;
  if (!name || !goalName || incomeValue === '') {
    if (!name) nameInput.focus();
    else if (!goalName) document.getElementById('goalName').focus();
    else document.getElementById('monthlyIncome').focus();
    return;
  }

  const fixedAmount = document.getElementById('fixedAmount').value;
  const variableAmount = document.getElementById('variableAmount').value;
  const fixedDetails = document.getElementById('fixedDetails').value.trim();
  const variableDetails = document.getElementById('variableDetails').value.trim();
  const date = todayISO();
  const setupMovements = [];

  if (incomeValue !== '') {
    setupMovements.push({ date, description: 'Renda mensal informada', type: 'Entrada', category: 'Renda', amount: Number(incomeValue) || 0 });
  }
  if (fixedAmount !== '') {
    setupMovements.push({ date, description: fixedDetails || 'Gastos fixos informados', type: 'Saída', category: 'Fixa', amount: Number(fixedAmount) || 0 });
  }
  if (variableAmount !== '') {
    setupMovements.push({ date, description: variableDetails || 'Gastos variáveis informados', type: 'Saída', category: 'Variável', amount: Number(variableAmount) || 0 });
  }

  state.setupComplete = true;
  state.profile = {
    monthlyIncome: incomeValue === '' ? null : Number(incomeValue) || 0,
    fixedDetails,
    fixedAmount: fixedAmount === '' ? null : Number(fixedAmount) || 0,
    variableDetails,
    variableAmount: variableAmount === '' ? null : Number(variableAmount) || 0
  };
  state.movements.push(...setupMovements);
  state.name = name;
  if (!state.goals.items.length) {
    state.goals.items.push({
      id: 'goal-initial',
      name: goalName,
      target: Number(document.getElementById('goalTarget').value) || 0,
      months: 12
    });
  }
  if (state.months.length === 0 && (incomeValue !== '' || fixedAmount !== '' || variableAmount !== '')) {
    state.months.push({
      month: 'Mês atual',
      salary: incomeValue === '' ? 0 : Number(incomeValue) || 0,
      extra: 0,
      expenses: (Number(fixedAmount) || 0) + (Number(variableAmount) || 0),
      debt: 0,
      saved: 0
    });
  }
  saveState();
  welcomeScreen.hidden = true;
  document.querySelector('.shell').classList.remove('app-locked');
  openSiteIntroduction();
}

const siteIntroDialog = document.getElementById('siteIntroDialog');

function openSiteIntroduction() {
  document.getElementById('siteIntroName').textContent = state.name || 'você';
  if (!siteIntroDialog.open) siteIntroDialog.showModal();
}

function finishSiteIntroduction(nextPage = 'inicio') {
  state.introCompleted = true;
  if (siteIntroDialog.open) siteIntroDialog.close();
  saveState();
  if (nextPage !== 'inicio') showPage(nextPage);
}

document.getElementById('closeSiteIntro').addEventListener('click', () => finishSiteIntroduction());
document.getElementById('siteIntroDone').addEventListener('click', () => finishSiteIntroduction());
document.getElementById('siteIntroMovements').addEventListener('click', () => finishSiteIntroduction('movimentos'));
document.getElementById('openSiteIntro').addEventListener('click', openSiteIntroduction);
siteIntroDialog.addEventListener('close', () => {
  if (state.setupComplete && !state.introCompleted) {
    state.introCompleted = true;
    saveState();
  }
});
document.getElementById('startApp').addEventListener('click', openDashboard);
document.querySelectorAll('#welcomeScreen input').forEach((input) => {
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && input.type !== 'number') openDashboard();
  });
});
startCloudApp();
