// Vanilla JS client for the API behind Nginx at /api. No build step: Nginx serves this file as-is.
const API = '/api';
const $ = (id) => document.getElementById(id);
const money = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' });
// Axis ticks: $4.5K instead of $4,500.00 so labels don't collide or rotate.
const compact = new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', notation: 'compact' });

// sessionStorage (not localStorage): the token disappears when the tab closes, which limits the damage if it leaks.
let token = sessionStorage.getItem('token');
let categories = [];
const charts = {};

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && path !== '/auth/login') {
    logout();
    throw new Error('Session expired, please sign in again');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data.issues?.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ');
    throw new Error(detail || data.error || `HTTP ${res.status}`);
  }
  return data;
}

function setStatus(text, isError = false) {
  const el = $('status');
  el.textContent = text;
  el.classList.toggle('err', isError);
}

// ---------- auth ----------
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = new FormData(e.target);
  $('login-error').textContent = '';
  try {
    const { token: t } = await api('/auth/login', {
      method: 'POST',
      body: { email: form.get('email'), password: form.get('password') },
    });
    token = t;
    sessionStorage.setItem('token', t);
    sessionStorage.setItem('email', form.get('email'));
    await showApp();
  } catch (err) {
    $('login-error').textContent = err.message;
  }
});

function logout() {
  token = null;
  sessionStorage.clear();
  $('app-view').hidden = true;
  $('login-view').hidden = false;
}
$('logout').addEventListener('click', logout);

// ---------- sheet ----------
// Fills `sel` in place. Value '' means "let the server categorize"; the Auto option shows what it picked.
// (Bug I hit: building options in a temp <select> and moving them made the last one, "Other", selected.)
function fillCategories(sel, t) {
  const auto = !t || !t.categoryManual;
  sel.replaceChildren(new Option(t && auto ? `Auto · ${t.category}` : '↻ Auto', ''));
  for (const c of categories) sel.add(new Option(c, c));
  sel.value = auto ? '' : t.category;
  return sel;
}

function cell(child) {
  const td = document.createElement('td');
  td.append(child);
  return td;
}

function input(type, value, extra = {}) {
  const el = Object.assign(document.createElement('input'), { type, value, ...extra });
  return el;
}

function renderRow(t) {
  const tr = document.createElement('tr');
  const date = input('date', t.date);
  const desc = input('text', t.description);
  const amount = input('number', t.amount, { step: '0.01', className: 'num' });
  const cat = fillCategories(document.createElement('select'), t);
  const del = Object.assign(document.createElement('button'), { className: 'icon', textContent: '✕', title: 'Delete row' });
  tr.append(cell(date), cell(desc), cell(amount), cell(cat), cell(del));

  // Save the whole row when any cell changes. No category in the body ("Auto") → the server re-categorizes,
  // so editing an auto row's description updates its category, while a manual pick sticks.
  const save = async () => {
    const body = { date: date.value, description: desc.value, amount: Number(amount.value) };
    if (cat.value) body.category = cat.value;
    tr.classList.add('saving');
    try {
      const updated = await api(`/transactions/${t.id}`, { method: 'PUT', body });
      Object.assign(t, updated);
      fillCategories(cat, t); // refresh the "Auto · X" label
      setStatus(`Saved · ${updated.description} → ${updated.category}`);
      await refreshCharts();
    } catch (err) {
      setStatus(err.message, true);
    } finally {
      tr.classList.remove('saving');
    }
  };
  for (const el of [date, desc, amount, cat]) el.addEventListener('change', save);

  del.addEventListener('click', async () => {
    if (!confirm(`Delete "${t.description}"?`)) return;
    try {
      await api(`/transactions/${t.id}`, { method: 'DELETE' });
      tr.remove();
      setStatus('Deleted');
      await refreshCharts();
    } catch (err) {
      setStatus(err.message, true);
    }
  });
  return tr;
}

async function loadRows() {
  const rows = await api('/transactions');
  $('rows').replaceChildren(...rows.map(renderRow));
}

$('add').addEventListener('click', async () => {
  const body = {
    date: $('new-date').value,
    description: $('new-desc').value,
    amount: Number($('new-amount').value),
  };
  if ($('new-category').value) body.category = $('new-category').value;
  try {
    const created = await api('/transactions', { method: 'POST', body });
    $('rows').prepend(renderRow(created));
    $('new-desc').value = '';
    $('new-amount').value = '';
    $('new-category').value = '';
    setStatus(`Added · ${created.description} → ${created.category}`);
    $('new-desc').focus();
    await refreshCharts();
  } catch (err) {
    setStatus(err.message, true);
  }
});
// Enter in the new row = Add
document.querySelector('.new-row').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') $('add').click();
});

// ---------- charts ----------
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function baseOptions() {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    plugins: {
      tooltip: { callbacks: { label: (c) => ` ${c.dataset.label ? c.dataset.label + ': ' : ''}${money.format(c.parsed.y ?? c.parsed.x)}` } },
    },
    scales: {
      x: { grid: { color: css('--grid') }, ticks: { color: css('--text-secondary') }, border: { display: false } },
      y: { grid: { color: css('--grid') }, ticks: { color: css('--text-secondary') }, border: { display: false } },
    },
  };
}

// Fills a <table> with header + rows. textContent (never innerHTML) so data can't inject markup.
function fillTable(id, headers, rows) {
  const tr = (cells, tag) => {
    const row = document.createElement('tr');
    for (const c of cells) row.append(Object.assign(document.createElement(tag), { textContent: c }));
    return row;
  };
  $(id).replaceChildren(tr(headers, 'th'), ...rows.map((r) => tr(r, 'td')));
}

function drawChart(key, canvasId, config) {
  charts[key]?.destroy();
  charts[key] = new Chart($(canvasId), config);
}

async function refreshCharts() {
  const { byCategory, byMonth } = await api('/transactions/summary');

  // Tiles: current month
  const thisMonth = new Date().toISOString().slice(0, 7);
  const m = byMonth.find((x) => x.month === thisMonth) ?? { income: 0, spending: 0 };
  $('t-income').textContent = money.format(m.income);
  $('t-spending').textContent = money.format(m.spending);
  $('t-net').textContent = money.format(m.income - m.spending);

  // Magnitude across many categories → one hue, horizontal bars, sorted (API sorts desc). Single series = no legend.
  const catOpts = baseOptions();
  catOpts.indexAxis = 'y';
  catOpts.plugins.legend = { display: false };
  catOpts.scales.x.ticks.callback = (v) => compact.format(v);
  catOpts.scales.y.grid.display = false;
  drawChart('category', 'chart-category', {
    type: 'bar',
    data: {
      labels: byCategory.map((c) => c.category),
      datasets: [{ data: byCategory.map((c) => c.total), backgroundColor: css('--series-1'), borderRadius: 4, barPercentage: 0.7 }],
    },
    options: catOpts,
  });

  // Two series on one shared axis (both are dollars) → grouped bars + legend.
  const monthOpts = baseOptions();
  monthOpts.plugins.legend = { position: 'top', align: 'start', labels: { color: css('--text-primary'), boxWidth: 12, boxHeight: 12 } };
  monthOpts.scales.y.ticks.callback = (v) => compact.format(v);
  monthOpts.scales.x.grid.display = false;
  monthOpts.interaction = { mode: 'index', intersect: false };
  const label = (ym) => new Date(`${ym}-01T00:00:00`).toLocaleString(undefined, { month: 'short', year: 'numeric' });
  drawChart('month', 'chart-month', {
    type: 'bar',
    data: {
      labels: byMonth.map((x) => label(x.month)),
      datasets: [
        { label: 'Income', data: byMonth.map((x) => x.income), backgroundColor: css('--series-1'), borderRadius: 4, borderColor: css('--surface-1'), borderWidth: 2 },
        { label: 'Spending', data: byMonth.map((x) => x.spending), backgroundColor: css('--series-2'), borderRadius: 4, borderColor: css('--surface-1'), borderWidth: 2 },
      ],
    },
    options: monthOpts,
  });

  fillTable('table-category', ['Category', 'Spent'], byCategory.map((c) => [c.category, money.format(c.total)]));
  fillTable(
    'table-month',
    ['Month', 'Income', 'Spending', 'Net'],
    byMonth.map((x) => [label(x.month), money.format(x.income), money.format(x.spending), money.format(x.income - x.spending)]),
  );
}

// ---------- boot ----------
async function showApp() {
  $('login-view').hidden = true;
  $('app-view').hidden = false;
  $('who').textContent = sessionStorage.getItem('email') ?? '';
  if (!categories.length) {
    categories = await api('/categories');
    fillCategories($('new-category'));
  }
  $('new-date').value = new Date().toISOString().slice(0, 10);
  await Promise.all([loadRows(), refreshCharts()]);
}

window.addEventListener('load', () => {
  if (token) showApp().catch(logout);
  else $('login-view').hidden = false;
});
