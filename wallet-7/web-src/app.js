// Navigation, Android Back, App Shortcuts & Modals

function go(page) {
  closeFundMenus();
  document.querySelector('.shell').classList.toggle('is-home', page === 'home');
  document.querySelectorAll('.page').forEach(x => x.classList.toggle('active', x.id === page));
  document.querySelectorAll('.bottom button').forEach(x => x.classList.toggle('active', x.dataset.page === page));
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

window.handleAndroidBack = function() {
  if ($('modal').classList.contains('show')) { closeModal(); return true; }
  if (document.querySelector('.fund-popover:not(.hide)')) { closeFundMenus(); return true; }
  const active = document.querySelector('.page.active')?.id;
  if (active && active !== 'home') { go('home'); return true; }
  return false;
};

// Native Android App Shortcuts Entry Point (deposit | withdraw | transfer)
window.openQuickAction = function(type) {
  if (!state) return;
  if (!['deposit','withdraw','transfer'].includes(type)) return;
  go('home');
  openTx(type);
};

function show(title, body, fn, saveLabel = 'حفظ', hideCancel = false) {
  $('modalTitle').textContent = title;
  $('modalBody').innerHTML = body;
  $('modalSave').textContent = saveLabel;
  $('modalSave').classList.toggle('hide', !fn);
  $('modalSave').onclick = fn || null;
  $('modalCancel').textContent = 'إلغاء';
  $('modalCancel').classList.toggle('hide', hideCancel);
  $('modal').classList.add('show');
}
function closeModal() { $('modal').classList.remove('show'); }

// Icons & Empty State
function fundGlyph(name, explicitKey) {
  const paths = {
    coins: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v5c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 11v5c0 1.7 3.6 3 8 3s8-1.3 8-3v-5"/>',
    wallet: '<rect x="3" y="7" width="18" height="14" rx="3"/><path d="M3 10V6a3 3 0 0 1 3-3h12M15 13h6v5h-6a2.5 2.5 0 0 1 0-5Z"/>',
    shield: '<path d="M12 2 21 6v6c0 5-3.6 8.6-9 10-5.4-1.4-9-5-9-10V6l9-4Z"/><path d="m8 12 3 3 5-6"/>',
    graduation: '<path d="m2 9 10-5 10 5-10 5L2 9Zm4 3v5c4 3 8 3 12 0v-5M22 9v7"/>',
    plane: '<path d="m22 2-7 20-4-9-9-4 20-7ZM11 13l5-5"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z"/>',
    home: '<path d="m3 10 9-7 9 7v10H3V10Zm6 10v-7h6v7"/>',
    box: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M8 12h8M12 8v8"/>'
  };
  let key = explicitKey && paths[explicitKey] ? explicitKey : (
    /ادخار|توفير|استثمار/.test(name) ? 'coins' :
    /طوارئ|احتياط/.test(name) ? 'shield' :
    /سفر|رحل/.test(name) ? 'plane' :
    /تعليم|دراسة|جامعة/.test(name) ? 'graduation' :
    /زواج|عرس|عائل/.test(name) ? 'heart' :
    /بناء|منزل|بيت|سكن/.test(name) ? 'home' :
    /مصروف|نفقات|يومي/.test(name) ? 'wallet' : 'box'
  );
  return `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key]}</svg>`;
}
const empty = (title, desc) => `<div class="empty"><span style="font-size:26px">◈</span><b>${title}</b><div>${desc}</div></div>`;

// Fund Cards (with Smart Burn-Rate Forecast!) & Fund Detail Sheet
function card(f, allowOrder = false) {
  const pct = f.goal ? Math.min(100, Math.round(f.balance / f.goal * 100)) : 0;
  const color = FUND_COLORS.includes(f.color) ? f.color : FUND_COLORS[0];
  const spent = allowOrder && f.budget ? monthlySpent(f.id) : 0;
  const bPct = allowOrder && f.budget ? Math.min(100, Math.round(spent / f.budget * 100)) : 0;
  const share = allowOrder && total() ? Math.round(f.balance / total() * 100) : 0;
  const lowAlert = f.low > 0 && f.balance < f.low;
  const burn = allowOrder && f.budget ? burnRateInfo(f) : null;

  return `<div class="card fund-card ${allowOrder ? 'fund-full' : 'fund-compact'} ${f.archived ? 'archived' : ''} tappable" ${allowOrder ? `data-reorder-id="${f.id}"` : ''} onclick="openFundDetail(${f.id})">
    <div class="fundrow">
      <div class="fundicon" style="color:${color}">${fundGlyph(f.name, f.icon)}</div>
      <div class="grow">
        <strong>${esc(f.name)}${f.archived ? ' (مؤرشف)' : ''}</strong>
        <div class="amount"><span class="num-ltr">${fmt(f.balance)}</span> <small>${state.currency}</small></div>
        <div class="fund-sub">
          ${allowOrder && f.goal ? `<span class="fund-badge">هدف ${fmt(f.goal)} (${pct}%)</span>` : ''}
          ${lowAlert ? '<span class="fund-badge warn">رصيد منخفض</span>' : ''}
        </div>
      </div>
      <div class="fund-menu-wrap" onclick="event.stopPropagation()">
        <button class="fund-menu-btn" aria-label="خيارات الصندوق" aria-expanded="false" onclick="toggleFundMenu(event,${f.id})">⋮</button>
        <div class="fund-popover hide" id="fund-menu-${f.id}">
          <button onclick="openTx('deposit',${f.id})">↓ إيداع</button>
          <button onclick="openTx('withdraw',${f.id})">↑ سحب</button>
          <button onclick="openTx('transfer',${f.id})">⇄ تحويل</button>
          <button onclick="openFund(${f.id})">✎ تعديل الصندوق</button>
          <button onclick="toggleArchiveFund(${f.id})">${f.archived ? '↩ إلغاء الأرشفة' : '📦 أرشفة الصندوق'}</button>
          <button class="danger" onclick="deleteFund(${f.id})">🗑 حذف الصندوق</button>
        </div>
      </div>
      ${allowOrder ? `<div class="reorder-mini" onclick="event.stopPropagation()">
        <button class="v8-grip" aria-label="اسحب لترتيب الصندوق" data-id="${f.id}" onpointerdown="startFundDrag(event,this)">⠿</button>
        <button aria-label="تحريك للأعلى" onclick="moveFund(${f.id},-1)">↑</button>
        <button aria-label="تحريك للأسفل" onclick="moveFund(${f.id},1)">↓</button>
      </div>` : ''}
    </div>
    ${allowOrder && f.goal ? `<div class="progress"><i style="width:${pct}%"></i></div>` : ''}
    ${allowOrder && f.budget ? `<div class="v7-budget ${spent > f.budget ? 'over' : ''}"><div class="fundfoot"><b>الميزانية الشهرية</b><span>${fmt(spent)} / ${fmt(f.budget)}</span></div><div class="progress"><i style="width:${bPct}%"></i></div><div class="fundfoot"><span>${spent > f.budget ? 'تجاوز الميزانية' : 'المتبقي'}</span><span>${fmt(Math.abs(f.budget - spent))} ${state.currency}</span></div>${burn ? `<div class="burn-pill ${burn.status}"><span>⚡</span><span>${esc(burn.text)}</span></div>` : ''}</div>` : ''}
    ${allowOrder ? `<div class="v8-share"><span>من الإجمالي</span><div class="progress"><i style="width:${share}%"></i></div><span>${share}%</span></div>` : ''}
  </div>`;
}

function openFundDetail(id) {
  closeFundMenus();
  const f = fund(id);
  if (!f) return;
  const recent = state.tx.filter(t => Number(t.fromId) === f.id || Number(t.toId) === f.id).slice(-5).reverse();
  const spent = monthlySpent(f.id);
  const pct = f.goal ? Math.min(100, Math.round(f.balance / f.goal * 100)) : 0;
  const burn = burnRateInfo(f);
  show(f.name, `
    <div style="text-align:center;padding:8px 0 12px">
      <div class="muted">الرصيد الحالي</div>
      <div class="amount" style="font-size:28px;margin-top:4px">${fmt(f.balance)} <small>${state.currency}</small></div>
      ${f.goal ? `<div class="progress" style="margin-top:10px"><i style="width:${pct}%"></i></div><div class="fundfoot"><span>هدف الادخار: ${fmt(f.goal)}</span><span>${pct}%</span></div>` : ''}
      ${f.budget ? `<div class="fundfoot"><span>سحوبات الشهر / الميزانية</span><span>${fmt(spent)} / ${fmt(f.budget)}</span></div>` : ''}
      ${burn ? `<div class="burn-pill ${burn.status}" style="justify-content:center">${esc(burn.text)}</div>` : ''}
    </div>
    <div class="v7-actions">
      <button class="btn" onclick="openTx('deposit',${f.id})">↓ إيداع</button>
      <button class="btn danger-btn" onclick="openTx('withdraw',${f.id})">↑ سحب</button>
      <button class="btn secondary" onclick="openTx('transfer',${f.id})">⇄ تحويل</button>
    </div>
    <strong class="card-title" style="margin-top:14px">آخر العمليات في الصندوق</strong>
    <div>${recent.length ? recent.map(txrow).join('') : '<div class="muted" style="padding:10px 0">لا توجد عمليات مسجلة بعد</div>'}</div>
  `, () => openFund(f.id), '✎ تعديل الصندوق');
}

function toggleReorderMode() {
  reorderMode = !reorderMode;
  $('allFunds').classList.toggle('reorder-active', reorderMode);
  $('reorderToggleBtn').textContent = reorderMode ? 'تم ✓' : 'ترتيب';
  $('reorderToggleBtn').className = reorderMode ? 'btn sm' : 'btn ghost sm';
}
function moveFund(id, direction) {
  const index = state.funds.findIndex(f => f.id === Number(id));
  const target = index + direction;
  if (index < 0 || target < 0 || target >= state.funds.length) return;
  const previous = state.funds.slice();
  [state.funds[index], state.funds[target]] = [state.funds[target], state.funds[index]];
  if (!save()) { state.funds = previous; render(); return; }
  notify('تم حفظ ترتيب الصناديق');
}
function reorderFund(from, to) {
  const a = state.funds.findIndex(f => f.id === Number(from));
  const b = state.funds.findIndex(f => f.id === Number(to));
  if (a < 0 || b < 0 || a === b) return;
  const prev = state.funds.slice();
  state.funds.splice(b, 0, state.funds.splice(a, 1)[0]);
  if (!save()) { state.funds = prev; render(); return; }
  notify('تم حفظ الترتيب');
}
function startFundDrag(e, el) {
  e.preventDefault();
  const id = el.dataset.id;
  el.setPointerCapture(e.pointerId);
  let dest = null;
  const clear = () => document.querySelectorAll('.v8-drag-target').forEach(x => x.classList.remove('v8-drag-target'));
  el.onpointermove = ev => {
    clear();
    const target = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-reorder-id]');
    dest = target?.dataset.reorderId;
    if (target) target.classList.add('v8-drag-target');
  };
  el.onpointerup = () => { clear(); el.onpointermove = null; if (dest) reorderFund(id, dest); };
  el.onpointercancel = () => { clear(); el.onpointermove = null; };
}
function toggleArchiveFund(id) {
  closeFundMenus();
  const f = fund(id);
  if (!f) return;
  if (!f.archived && f.balance > 0) return notify('صفّر رصيد الصندوق (بالتحويل أو السحب) قبل أرشفته');
  f.archived = !f.archived;
  if (save()) notify(f.archived ? 'تمت أرشفة الصندوق مع حفظ تاريخه' : 'تمت استعادة الصندوق');
}

// Transaction Row & Detail Sheet
function txrow(t) {
  const label = t.type === 'transfer' ? `${esc(t.fromName)} ← ${esc(t.toName)}` : esc(t.fromName);
  const sign = t.type === 'deposit' ? '+' : t.type === 'withdraw' ? '−' : '';
  const cls = t.type === 'withdraw' ? 'out' : 'in';
  const icon = t.type === 'deposit' ? '↓' : t.type === 'withdraw' ? '↑' : '⇄';
  const cat = t.category && t.category !== CATEGORIES[0] ? `<span class="v8-chip">${esc(t.category)}</span>` : '';
  const rcpt = t.receipt ? '<span class="v8-chip receipt">📎 إيصال</span>' : '';
  return `<div class="txrow" onclick="openTxDetail('${esc(t.id)}')">
    <div class="txicon ${cls}">${icon}</div>
    <div class="grow">
      <strong>${label}</strong>
      <div class="muted">${new Date(t.date).toLocaleDateString('ar-AE')}${t.note ? ' · ' + esc(t.note) : ''}</div>
      ${(cat || rcpt) ? `<div class="tx-meta">${cat}${rcpt}</div>` : ''}
    </div>
    <div class="tx-right">
      <div class="txamount ${cls}">${sign}${fmt(t.amount)}</div>
      <div class="muted">${t.type === 'deposit' ? 'إيداع' : t.type === 'withdraw' ? 'سحب' : 'تحويل'}${t.favorite ? ' ★' : ''}</div>
    </div>
  </div>`;
}

function openTxDetail(id) {
  const t = state.tx.find(x => String(x.id) === String(id));
  if (!t) return;
  const imgData = t.receipt ? loadReceiptAsset(t.receipt) : '';
  const validImg = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(imgData);
  const label = t.type === 'transfer' ? `${esc(t.fromName)} ← ${esc(t.toName)}` : esc(t.fromName);
  show('تفاصيل العملية', `
    <div class="v8-list-row"><span class="muted">النوع</span><b>${t.type === 'deposit' ? 'إيداع' : t.type === 'withdraw' ? 'سحب' : 'تحويل'}</b></div>
    <div class="v8-list-row"><span class="muted">الصندوق</span><b>${label}</b></div>
    <div class="v8-list-row"><span class="muted">المبلغ</span><b class="amount">${fmt(t.amount)} ${state.currency}</b></div>
    <div class="v8-list-row"><span class="muted">التاريخ</span><b>${new Date(t.date).toLocaleDateString('ar-AE')}</b></div>
    <div class="v8-list-row"><span class="muted">الفئة</span><b>${esc(t.category || CATEGORIES[0])}</b></div>
    ${t.note ? `<div class="v8-list-row"><span class="muted">الملاحظة</span><b>${esc(t.note)}</b></div>` : ''}
    ${validImg ? `<div style="margin-top:12px"><img class="v8-receipt" alt="إيصال العملية" src="${imgData}"></div>` : ''}
    <div class="v7-actions" style="margin-top:14px">
      <button class="btn secondary" onclick="repeatTx('${esc(t.id)}')">↻ تكرار</button>
      <button class="btn ghost" onclick="editTx('${esc(t.id)}')">✎ تعديل</button>
      <button class="btn danger-btn" onclick="cancelTxWithSheet('${esc(t.id)}')">🗑 إلغاء</button>
    </div>
  `, null, '', false);
  $('modalCancel').textContent = 'إغلاق';
}
function viewReceipt(id) {
  const t = state.tx.find(x => String(x.id) === String(id));
  const data = t && t.receipt ? loadReceiptAsset(t.receipt) : '';
  if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data)) return notify('لا توجد صورة صالحة');
  show('صورة الإيصال', `<img class="v8-receipt" alt="إيصال العملية" src="${data}">`, closeModal, 'إغلاق', true);
}

// History & Reports Filters
function toggleFilterDrawer() { $('filterDrawer').classList.toggle('collapsed'); }
function resetHistoryFilters() {
  $('txSearch').value = '';
  $('txFilter').value = 'all';
  $('txFund').value = '';
  $('txCategory').value = '';
  $('dateFrom').value = '';
  $('dateTo').value = '';
  render();
}
function filteredTx() {
  const kind = $('txFilter').value;
  const query = $('txSearch').value.trim().toLowerCase();
  const from = $('dateFrom').value;
  const to = $('dateTo').value;
  const id = $('txFund').value;
  const cat = $('txCategory').value;
  return state.tx.filter(t =>
    (kind === 'all' || t.type === kind)
    && (!from || String(t.date).slice(0, 10) >= from)
    && (!to || String(t.date).slice(0, 10) <= to)
    && (!id || String(t.fromId) === id || String(t.toId) === id)
    && (!cat || (t.category || CATEGORIES[0]) === cat)
    && [t.fromName, t.toName, t.note, t.category].join(' ').toLowerCase().includes(query)
  );
}
function reportFilteredTx() {
  const period = $('repPeriod')?.value || 'all';
  const fId = $('repFund')?.value || '';
  const now = new Date();
  return state.tx.filter(t => {
    if (fId && String(t.fromId) !== fId && String(t.toId) !== fId) return false;
    if (period === 'all') return true;
    const d = new Date(t.date);
    if (period === 'month') return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    if (period === '30d') return d.getTime() >= Date.now() - 30 * 86400000;
    if (period === '90d') return d.getTime() >= Date.now() - 90 * 86400000;
    return true;
  });
}
function selectOptions(id, html) {
  const el = $(id), prev = el.value;
  if (el.innerHTML !== html) el.innerHTML = html;
  if ([...el.options].some(x => x.value === prev)) el.value = prev;
}

// Interactive Reports Chart & Donut
let lastMonthSeries = [];
function selectChartBar(idx) {
  selectedChartMonth = idx;
  const v = lastMonthSeries[idx];
  if (!v) return;
  $('chartTip').classList.remove('hide');
  $('chartTip').innerHTML = `<b>${esc(v.label)}</b><span style="direction:ltr">↓ +${fmt(v.income)} | ↑ −${fmt(v.outcome)} ${state.currency}</span>`;
  document.querySelectorAll('#chart .chart-dual').forEach((el, i) => el.classList.toggle('selected', i === idx));
}
function renderDonut(dist, all) {
  if (!dist.length || !all) { $('donutBox').innerHTML = ''; return; }
  const r = 46, c = 2 * Math.PI * r;
  let offset = 0;
  const slices = dist.slice(0, 6);
  const svgSegs = slices.map((f, i) => {
    const pct = f.balance / all;
    const len = pct * c;
    const col = FUND_COLORS.includes(f.color) ? f.color : FUND_COLORS[i % FUND_COLORS.length];
    const seg = `<circle cx="60" cy="60" r="${r}" fill="none" stroke="${col}" stroke-width="18" stroke-dasharray="${len.toFixed(1)} ${(c - len).toFixed(1)}" stroke-dashoffset="${(-offset).toFixed(1)}"/>`;
    offset += len;
    return seg;
  }).join('');
  $('donutBox').innerHTML = `<div class="donut-wrap">
    <svg width="114" height="114" viewBox="0 0 120 120" style="transform:rotate(-90deg);flex:none">
      <circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--surface-alt)" stroke-width="18"/>
      ${svgSegs}
    </svg>
    <div class="donut-legend">${slices.map((f, i) => {
      const col = FUND_COLORS.includes(f.color) ? f.color : FUND_COLORS[i % FUND_COLORS.length];
      return `<div class="donut-item"><span style="display:flex;align-items:center;gap:6px;min-width:0"><i class="donut-dot" style="background:${col}"></i><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</span></span><b>${Math.round(f.balance / all * 100)}%</b></div>`;
    }).join('')}</div>
  </div>`;
}

// Debts & Loans Module
function setDebtTab(tab) {
  debtTab = tab === 'owed' ? 'owed' : 'lent';
  $('debtTabLent').classList.toggle('active', debtTab === 'lent');
  $('debtTabOwed').classList.toggle('active', debtTab === 'owed');
  renderDebts();
}
function renderDebts() {
  const list = debtsList();
  const openLent = list.filter(d => d.type === 'lent' && !d.settled).reduce((s, d) => s + d.amount, 0);
  const openOwed = list.filter(d => d.type === 'owed' && !d.settled).reduce((s, d) => s + d.amount, 0);
  $('debtsLentTotal').textContent = fmt(openLent) + ' ' + state.currency;
  $('debtsOwedTotal').textContent = fmt(openOwed) + ' ' + state.currency;

  const shown = list.filter(d => d.type === debtTab).sort((a, b) => Number(!!a.settled) - Number(!!b.settled));
  $('debtsRows').innerHTML = shown.length ? shown.map(d => `
    <div class="card ${d.settled ? 'archived' : ''}">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
        <div class="grow">
          <strong style="white-space:normal">${esc(d.person)}${d.settled ? ' <span class="fund-badge">✓ تمّت التسوية</span>' : ''}</strong>
          <div class="muted" style="margin-top:3px">${d.dueDate ? 'الاستحقاق: ' + esc(d.dueDate) : esc(String(d.date || '').slice(0, 10))}${d.note ? ' · ' + esc(d.note) : ''}</div>
        </div>
        <div class="amount" style="font-size:18px;flex:none"><span class="num-ltr">${fmt(d.amount)}</span> <small>${state.currency}</small></div>
      </div>
      <div class="recurring-actions" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line)">
        ${!d.settled ? `<button class="btn sm" style="flex:1" onclick="settleDebt('${esc(d.id)}')">✓ تسوية</button>` : ''}
        <button class="btn secondary sm" onclick="openDebtModal('${esc(d.id)}')">تعديل</button>
        <button class="btn ghost sm" onclick="removeDebt('${esc(d.id)}')">حذف</button>
      </div>
    </div>`).join('')
    : empty(debtTab === 'lent' ? 'لا توجد سلف لك عند الآخرين' : 'لا توجد ديون عليك', 'استخدم «＋ إضافة» لتوثيق أي سلفة أو دين ومتابعة سداده');
}
function openDebtModal(id) {
  const old = debtsList().find(d => d.id === id);
  show(old ? 'تعديل سجل السلفة / الدين' : 'إضافة سلفة أو دين', `
    <div class="field"><label>النوع</label><select id="dType">
      <option value="lent" ${(old?.type || debtTab) === 'lent' ? 'selected' : ''}>لي (أقرضت شخصاً)</option>
      <option value="owed" ${(old?.type || debtTab) === 'owed' ? 'selected' : ''}>عليّ (اقترضت من شخص)</option>
    </select></div>
    <div class="field"><label>اسم الشخص أو الجهة</label><input id="dPerson" maxlength="60" value="${esc(old?.person || '')}" placeholder="مثال: أحمد"></div>
    <div class="field"><label>المبلغ</label><input id="dAmount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${old ? (old.amount / 100) : ''}" placeholder="0.00"></div>
    <div class="field"><label>تاريخ الاستحقاق المتوقع (اختياري)</label><input id="dDue" type="date" value="${esc(old?.dueDate || '')}"></div>
    <div class="field"><label>ملاحظة (اختياري)</label><input id="dNote" maxlength="140" value="${esc(old?.note || '')}" placeholder="تفاصيل السلفة"></div>
  `, () => {
    const person = $('dPerson').value.trim();
    const amount = cents($('dAmount').value);
    const type = $('dType').value === 'owed' ? 'owed' : 'lent';
    if (!person || person.length > 60 || !Number.isSafeInteger(amount) || amount <= 0) return notify('راجع اسم الشخص والمبلغ');
    const list = debtsList();
    const next = {
      id: old?.id || 'd_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      person, type, amount,
      dueDate: $('dDue').value || '',
      note: $('dNote').value.trim(),
      date: old?.date || new Date().toISOString(),
      settled: !!old?.settled,
      settledAt: old?.settledAt || null
    };
    if (old) { const i = list.findIndex(x => x.id === old.id); list[i] = next; } else list.push(next);
    if (storeDebts(list)) { closeModal(); debtTab = type; setDebtTab(type); notify('تم حفظ السجل بنجاح ✓'); }
  });
}
function settleDebt(id) {
  const list = debtsList();
  const d = list.find(x => x.id === id);
  if (!d || d.settled) return;
  d.settled = true;
  d.settledAt = new Date().toISOString();
  if (!storeDebts(list)) return;
  renderDebts();
  notify('تمت تسوية السجل — أكّد العملية في الصندوق المناسب');
  if (state.funds.length) {
    openTx(d.type === 'lent' ? 'deposit' : 'withdraw');
    $('tAmount').value = (d.amount / 100).toFixed(2);
    $('tNote').value = (d.type === 'lent' ? 'استرداد سلفة: ' : 'سداد دين: ') + d.person;
  }
}
function removeDebt(id) {
  if (!confirm('حذف هذا السجل من قائمة السلف والديون؟')) return;
  if (storeDebts(debtsList().filter(d => d.id !== id))) { renderDebts(); notify('تم حذف السجل'); }
}

// Receipts Gallery Module
function renderReceiptsGallery() {
  const stats = getReceiptStats();
  const kb = (stats.bytes / 1024).toFixed(1);
  const withR = state.tx.filter(t => !!t.receipt).slice().reverse();
  $('receiptsStatsBar').textContent = withR.length
    ? `إجمالي الإيصالات المحفوظة: ${withR.length} إيصال · المساحة المشفّرة: ${kb} KB`
    : 'لا توجد صور إيصالات محفوظة حالياً.';

  if (!withR.length) {
    $('receiptsGrid').innerHTML = empty('معرض الإيصالات فارغ', 'أرفق صورة إيصال عند تسجيل أو تعديل أي عملية لتظهر هنا تلقائياً');
    return;
  }
  $('receiptsGrid').innerHTML = `<div class="receipt-grid">${withR.map(t => {
    const src = loadReceiptAsset(t.receipt);
    const ok = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(src);
    return `<div class="receipt-tile">
      ${ok ? `<img src="${src}" alt="إيصال" onclick="viewReceipt('${esc(t.id)}')">` : '<div style="height:120px;display:grid;place-items:center;color:var(--muted)">📎</div>'}
      <div class="receipt-tile-meta">
        <b>${esc(t.fromName)} · ${fmt(t.amount)} ${state.currency}</b>
        <div class="muted">${new Date(t.date).toLocaleDateString('ar-AE')}</div>
        <button class="btn ghost sm full" style="margin-top:6px" onclick="removeReceiptOnly('${esc(t.id)}')">🗑 إزالة الصورة</button>
      </div>
    </div>`;
  }).join('')}</div>`;
}
function removeReceiptOnly(txId) {
  const t = state.tx.find(x => String(x.id) === String(txId));
  if (!t || !t.receipt) return;
  if (!confirm('حذف صورة الإيصال فقط؟ ستبقى العملية المالية والأرصدة كما هي.')) return;
  deleteReceiptAsset(t.receipt);
  t.receipt = null;
  if (save()) notify('تمت إزالة صورة الإيصال مع الإبقاء على العملية ✓');
}

// Custom Categories Manager
function openCategoriesManager() {
  const custom = customCategories();
  show('إدارة الفئات المخصصة', `
    <div class="notice">أضف فئاتك الخاصة لتصنيف مصروفاتك بدقة في العمليات والتقارير.</div>
    <div class="toolbar">
      <input id="newCatInput" maxlength="32" placeholder="اسم الفئة الجديدة (مثال: اشتراكات، بنزين)">
      <button class="btn sm" type="button" onclick="addCustomCategory()">إضافة</button>
    </div>
    <strong class="card-title" style="margin-top:10px">فئاتك المخصصة (${custom.length})</strong>
    <div class="cat-chips" id="customCatList">
      ${custom.length ? custom.map(c => `<span class="cat-chip">${esc(c)} <button type="button" aria-label="حذف" onclick="removeCustomCategory('${esc(c)}')">×</button></span>`).join('') : '<span class="muted">لا توجد فئات مخصصة بعد</span>'}
    </div>
    <strong class="card-title" style="margin-top:12px">الفئات الافتراضية</strong>
    <div class="cat-chips">${CATEGORIES.map(c => `<span class="cat-chip">${esc(c)}</span>`).join('')}</div>
  `, null, '', false);
  $('modalCancel').textContent = 'إغلاق';
}
function addCustomCategory(fromSelect = false) {
  const val = fromSelect ? prompt('أدخل اسم الفئة الجديدة:') : $('newCatInput')?.value;
  const name = String(val || '').trim();
  if (!name || name.length > 32) return notify('أدخل اسماً مناسباً (حتى 32 حرفاً)');
  if (allCategories().includes(name)) return notify('هذه الفئة موجودة بالفعل');
  const next = [...customCategories(), name];
  if (!saveCustomCategories(next)) return;
  render();
  if (fromSelect && $('v8Category')) {
    $('v8Category').innerHTML = allCategories().map(c => `<option ${c === name ? 'selected' : ''}>${esc(c)}</option>`).join('');
  } else {
    openCategoriesManager();
  }
  notify('تمت إضافة الفئة ✓');
}
function removeCustomCategory(name) {
  const next = customCategories().filter(c => c !== name);
  if (saveCustomCategories(next)) { render(); openCategoriesManager(); notify('تم حذف الفئة'); }
}

// Unified Single Render
function render() {
  if (!state) return;
  const all = total();
  const mt = monthlyFlow(0);
  const catsAll = allCategories();

  $('total').textContent = fmt(all);
  $('currencyHero').textContent = state.currency;
  $('heroFunds').textContent = state.funds.length + ' صناديق مالية';
  $('heroRecon').textContent = state.bank === null ? 'لم تتم المطابقة' : state.bank === all ? 'الأرصدة متطابقة' : 'توجد فروقات';
  $('deposits').textContent = fmt(mt.filter(t => t.type === 'deposit').reduce((s, t) => s + t.amount, 0));
  $('withdrawals').textContent = fmt(mt.filter(t => t.type === 'withdraw').reduce((s, t) => s + t.amount, 0));

  // Home Funds
  const activeFunds = state.funds.filter(f => !f.archived);
  $('homeFunds').innerHTML = activeFunds.length
    ? activeFunds.map(f => card(f, false)).join('')
    : empty('محفظتك جاهزة', 'ابدأ بإنشاء صندوق مالي جديد') + '<button class="btn full" style="margin-top:10px" onclick="openFund()">＋ إنشاء أول صندوق</button>';

  // All Funds Page
  const q = $('fundSearch').value.trim().toLowerCase();
  const funds = state.funds.filter(f => f.name.toLowerCase().includes(q));
  $('allFunds').innerHTML = funds.length ? funds.map(f => card(f, true)).join('') : empty('لا توجد صناديق', 'أضف صندوقاً أو غيّر البحث');
  $('v8FundAlerts').innerHTML = state.funds
    .filter(f => !f.archived && ((f.low > 0 && f.balance < f.low) || (f.budget > 0 && monthlySpent(f.id) > f.budget)))
    .map(f => `<div class="card v8-warning"><strong>${esc(f.name)}</strong><div>${f.low > 0 && f.balance < f.low ? 'الرصيد أقل من حد التنبيه' : ''}${f.budget > 0 && monthlySpent(f.id) > f.budget ? ' · تجاوز ميزانية الشهر' : ''}</div></div>`).join('');

  // History & Report Selectors
  const fundOpts = '<option value="">كل الصناديق</option>' + state.funds.map(f => `<option value="${f.id}">${esc(f.name)}</option>`).join('');
  selectOptions('txFund', fundOpts);
  selectOptions('repFund', fundOpts);
  selectOptions('txCategory', '<option value="">كل الفئات</option>' + catsAll.map(c => `<option>${esc(c)}</option>`).join(''));

  const activeFilterCount = [$('txFilter').value !== 'all', !!$('txFund').value, !!$('txCategory').value, !!$('dateFrom').value, !!$('dateTo').value].filter(Boolean).length;
  $('filterBadge').textContent = String(activeFilterCount);
  $('filterBadge').classList.toggle('hide', activeFilterCount === 0);

  const tx = filteredTx();
  $('historyRows').innerHTML = tx.length ? tx.slice().reverse().map(txrow).join('') : empty('لا توجد عمليات', 'جرّب تغيير التصفية أو سجل عملية جديدة');
  $('undoWrap').classList.toggle('hide', !lastUndo || JSON.stringify(state) !== lastUndo.after);

  // Settings & Reconciliation
  $('currency').value = CURRENCIES.includes(state.currency) ? state.currency : 'AED';
  $('bank').value = state.bank === null ? '' : (state.bank / 100).toFixed(2);
  const diff = state.bank === null ? null : state.bank - all;
  $('v7Recon').dataset.status = diff === null ? 'none' : diff === 0 ? 'ok' : 'diff';
  $('v7ReconStatus').textContent = diff === null ? 'لم تتم المطابقة' : diff === 0 ? '✓ الأرصدة متطابقة' : 'الفرق: ' + fmt(diff) + ' ' + state.currency;
  $('bankResult').textContent = state.bank === null ? 'لم تُسجّل مطابقة بعد' : `الفرق (البنك − الصناديق): ${fmt(diff)} ${state.currency}`;
  updateBackupReminderUI();

  // Reports (Filtered by Period & Fund!)
  const repTx = reportFilteredTx();
  const repIn = repTx.filter(t => t.type === 'deposit').reduce((a, t) => a + t.amount, 0);
  const repOut = repTx.filter(t => t.type === 'withdraw').reduce((a, t) => a + t.amount, 0);
  $('repIn').textContent = fmt(repIn);
  $('repOut').textContent = fmt(repOut);

  // Savings Rate Card
  const srIn = repIn, srOut = repOut, srNet = srIn - srOut;
  if (srIn > 0) {
    const srPct = Math.round((srNet / srIn) * 100);
    const badge = srPct >= 20 ? 'ادخار ممتاز' : srPct >= 0 ? 'متوازن' : 'عجز في الفترة';
    const col = srPct >= 20 ? 'var(--accent)' : srPct >= 0 ? 'var(--amber)' : 'var(--red)';
    $('savingsRateCard').innerHTML = `
      <div class="savings-box">
        <div>
          <strong style="font-size:15px;color:${col}">${badge}</strong>
          <div class="muted" style="margin-top:3px">صافي الادخار: <span class="num-ltr">${srNet < 0 ? '−' : '+'}${fmt(Math.abs(srNet))} ${state.currency}</span></div>
        </div>
        <div class="savings-pct" style="color:${col}">${srPct}%</div>
      </div>
      <div class="progress"><i style="width:${Math.max(0, Math.min(100, srPct))}%;background:${col}"></i></div>`;
  } else {
    $('savingsRateCard').innerHTML = '<div class="muted" style="padding:6px 0">سجّل إيداعاً في هذه الفترة لحساب نسبة الادخار التلقائية.</div>';
  }

  // Distribution & Donut
  const dist = state.funds.filter(f => f.balance > 0).sort((a, b) => b.balance - a.balance);
  renderDonut(dist, all);
  $('distribution').innerHTML = dist.length && all
    ? dist.map(f => `<div style="margin-top:10px"><div class="fundfoot"><b>${esc(f.name)}</b><span>${fmt(f.balance)} ${state.currency} (${Math.round(f.balance / all * 100)}%)</span></div><div class="progress"><i style="width:${Math.min(100, f.balance / all * 100)}%"></i></div></div>`).join('')
    : empty('لا توجد بيانات', 'أضف أرصدة للصناديق');

  // Interactive 6-Month Chart (respects #repFund filter!)
  const repFundId = $('repFund')?.value || '';
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i); return d; });
  lastMonthSeries = months.map(m => {
    const mtx = state.tx.filter(t => {
      if (repFundId && String(t.fromId) !== repFundId && String(t.toId) !== repFundId) return false;
      const d = new Date(t.date);
      return d.getFullYear() === m.getFullYear() && d.getMonth() === m.getMonth();
    });
    return {
      label: m.toLocaleDateString('ar-AE', { month: 'short' }),
      income: mtx.filter(t => t.type === 'deposit').reduce((a, t) => a + t.amount, 0),
      outcome: mtx.filter(t => t.type === 'withdraw').reduce((a, t) => a + t.amount, 0)
    };
  });
  const maxVal = Math.max(...lastMonthSeries.flatMap(v => [v.income, v.outcome]), 1);
  $('chart').innerHTML = lastMonthSeries.map((v, i) =>
    `<div class="chart-dual ${selectedChartMonth === i ? 'selected' : ''}" onclick="selectChartBar(${i})"><i style="height:${Math.max(4, v.income / maxVal * 100)}%"></i><i class="out" style="height:${Math.max(4, v.outcome / maxVal * 100)}%"></i></div>`
  ).join('');
  $('chartLabels').innerHTML = lastMonthSeries.map(v => `<span>${v.label}</span>`).join('');

  // Categories (Filtered by Period & Fund!)
  const cats = new Map();
  repTx.filter(t => t.type === 'withdraw').forEach(t => cats.set(t.category || CATEGORIES[0], (cats.get(t.category || CATEGORIES[0]) || 0) + t.amount));
  const catSum = [...cats.values()].reduce((a, b) => a + b, 0);
  $('v8Categories').innerHTML = catSum
    ? [...cats].sort((a, b) => b[1] - a[1]).map(([c, n]) => `<div class="v8-list-row"><span>${esc(c)}</span><b>${fmt(n)} ${state.currency}</b></div><div class="progress"><i style="width:${n / catSum * 100}%"></i></div>`).join('')
    : empty('لا توجد سحوبات في الفترة المحددة', '');

  // 30-Day Insights & Month Compare
  const recent30 = state.tx.filter(t => new Date(t.date).getTime() >= Date.now() - 30 * 86400000);
  const dep30 = recent30.filter(t => t.type === 'deposit').reduce((s, t) => s + t.amount, 0);
  const out30 = recent30.filter(t => t.type === 'withdraw').reduce((s, t) => s + t.amount, 0);
  $('net30').textContent = (dep30 - out30 < 0 ? '−' : '+') + fmt(Math.abs(dep30 - out30));
  $('count30').textContent = String(recent30.length);
  const byFund = new Map();
  recent30.filter(t => t.type === 'withdraw').forEach(t => byFund.set(t.fromName, (byFund.get(t.fromName) || 0) + t.amount));
  const top = [...byFund].sort((a, b) => b[1] - a[1])[0];
  $('topSpending').textContent = top ? `أعلى صندوق في السحوبات: ${top[0]} · ${fmt(top[1])} ${state.currency}` : 'لا توجد سحوبات خلال آخر 30 يوماً';

  const summary = off => { const ftx = monthlyFlow(off); return { income: ftx.filter(t => t.type === 'deposit').reduce((s, t) => s + t.amount, 0), out: ftx.filter(t => t.type === 'withdraw').reduce((s, t) => s + t.amount, 0) }; };
  const cur = summary(0), prevM = summary(-1);
  $('monthCompare').innerHTML = [[cur, 'الشهر الحالي'], [prevM, 'الشهر السابق']].map(([v, label]) =>
    `<div><small><b>${label}</b></small><small style="margin-top:6px">الإيداعات</small><strong>+${fmt(v.income)}</strong><small>السحوبات</small><strong>−${fmt(v.out)}</strong><small>الصافي</small><strong>${v.income - v.out < 0 ? '−' : '+'}${fmt(Math.abs(v.income - v.out))}</strong></div>`
  ).join('');

  $('v8Goals').innerHTML = state.funds.filter(f => f.goal > 0).map(f =>
    `<div class="v8-list-row"><span>${esc(f.name)}</span><b>${Math.min(100, Math.round(f.balance / f.goal * 100))}%</b></div><div class="progress"><i style="width:${Math.min(100, f.balance / f.goal * 100)}%"></i></div><div class="muted" style="margin-bottom:8px">المتبقي: ${fmt(Math.max(0, f.goal - f.balance))} ${state.currency}</div>`
  ).join('') || empty('لا توجد أهداف مسجلة', '');

  renderRecurring();
  renderDebts();
  if ($('receipts').classList.contains('active')) renderReceiptsGallery();
}

// Fund Popover Menus
function closeFundMenus() {
  document.querySelectorAll('.fund-popover').forEach(x => x.classList.add('hide'));
  document.querySelectorAll('.fund-menu-btn').forEach(x => x.setAttribute('aria-expanded', 'false'));
}
function toggleFundMenu(event, id) {
  event.stopPropagation();
  const target = event.currentTarget.nextElementSibling;
  const wasOpen = !target.classList.contains('hide');
  closeFundMenus();
  if (!wasOpen) { target.classList.remove('hide'); event.currentTarget.setAttribute('aria-expanded', 'true'); }
}
document.addEventListener('click', e => { if (e.target.closest('.fund-popover button')) closeFundMenus(); }, true);
document.addEventListener('click', e => { if (!e.target.closest('.fund-menu-wrap')) closeFundMenus(); });

// Create / Edit / Delete Fund
function openFund(id) {
  closeFundMenus();
  const f = id ? fund(id) : null;
  show(f ? 'تعديل الصندوق' : 'إنشاء صندوق جديد', `
    <div class="field"><label>اسم الصندوق</label><input id="fName" maxlength="60" value="${esc(f?.name || '')}" placeholder="مثال: الطوارئ"></div>
    ${!f ? '<div class="field"><label>الرصيد الافتتاحي</label><input id="fBalance" type="number" min="0" step="0.01" value="0" inputmode="decimal"></div>' : ''}
    <div class="field"><label>هدف الادخار (اختياري)</label><input id="fGoal" type="number" min="0" step="0.01" value="${f?.goal ? f.goal / 100 : ''}" inputmode="decimal"></div>
    <div class="field"><label>ميزانية السحب الشهرية (اختياري)</label><input id="fBudget" type="number" min="0" step="0.01" value="${f?.budget ? f.budget / 100 : ''}" inputmode="decimal"></div>
    <div class="field"><label>اللون</label><select id="v8FundColor">${FUND_COLORS.map((v, i) => `<option value="${v}" ${v === (f?.color || FUND_COLORS[0]) ? 'selected' : ''}>${['أخضر','أزرق','ذهبي','بنفسجي','وردي','تركوازي'][i]}</option>`).join('')}</select></div>
    <div class="field"><label>أيقونة الصندوق</label><select id="v8FundIcon">${Object.entries(ICON_OPTIONS).map(([k, v]) => `<option value="${k}" ${k === (f?.icon || 'auto') ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div class="field"><label>تنبيه انخفاض الرصيد (اختياري)</label><input id="v8Low" type="number" min="0" step="0.01" inputmode="decimal" value="${f?.low ? f.low / 100 : ''}"></div>
    <div class="notice">تغيير الرصيد بعد الإنشاء يتم عبر الإيداع أو السحب فقط.</div>
  `, () => {
    const name = $('fName').value.trim();
    const goal = cents($('fGoal').value || '0');
    const bal = f ? 0 : cents($('fBalance').value || '0');
    const budget = cents($('fBudget').value || '0');
    const low = cents($('v8Low').value || '0');
    if (!name || name.length > 60 || !Number.isSafeInteger(goal) || !Number.isSafeInteger(bal) || !Number.isSafeInteger(budget) || !Number.isSafeInteger(low)) {
      return notify('راجع اسم الصندوق والمبالغ');
    }
    const extras = {
      color: FUND_COLORS.includes($('v8FundColor').value) ? $('v8FundColor').value : FUND_COLORS[0],
      icon: $('v8FundIcon').value || 'auto',
      low
    };
    const prev = JSON.stringify(state);
    if (f) { f.name = name; f.goal = goal; f.budget = budget; Object.assign(f, extras); }
    else state.funds.push({ id: state.nextId++, name, balance: bal, goal, budget, ...extras });
    if (save()) { closeModal(); notify('تم حفظ الصندوق'); }
    else { state = JSON.parse(prev); render(); }
  });
}

function deleteFund(id) {
  closeFundMenus();
  const f = fund(id);
  if (!f) return;
  const linked = state.tx.filter(t => Number(t.fromId) === f.id || Number(t.toId) === f.id);
  show('حذف الصندوق', `
    <div class="notice danger">سيُحذف صندوق <b>${esc(f.name)}</b> نهائياً مهما كان رصيده (${fmt(f.balance)} ${state.currency}) وستُحذف ${linked.length} عملية مرتبطة به. يفضّل استخدام «أرشفة الصندوق» للحفاظ على التاريخ المالي.</div>
    <div class="field"><label>للتأكيد اكتب كلمة حذف</label><input id="confirmDeleteText" placeholder="حذف" autocomplete="off"></div>
  `, () => {
    if ($('confirmDeleteText').value.trim() !== 'حذف') return notify('اكتب حذف للتأكيد');
    const previous = JSON.stringify(state);
    state.funds = state.funds.filter(x => x.id !== f.id);
    state.tx = state.tx.filter(t => Number(t.fromId) !== f.id && Number(t.toId) !== f.id);
    if (save()) { closeModal(); notify('تم حذف الصندوق وعملياته المرتبطة'); }
    else { state = JSON.parse(previous); render(); }
  }, 'حذف نهائي');
}

// Transactions (Create, Edit, Cancel, Repeat, Quick Chips, Editable Date, Quick Add Category)
function addQuickAmount(inputId, delta) {
  const el = $(inputId);
  const cur = Number(el.value || 0);
  el.value = (Math.max(0, cur) + delta).toFixed(2);
}
function txFieldsHtml(prefix, t = {}) {
  v8Attachment = t.receipt || '';
  v8AttachmentBusy = false;
  const dateVal = t.date ? String(t.date).slice(0, 10) : todayIsoDate();
  const cats = allCategories();
  return `
    <div class="field"><label>المبلغ</label>
      <input id="${prefix}Amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${t.amount ? (t.amount / 100) : ''}" placeholder="0.00">
      <div class="quick-chips">
        <button type="button" onclick="addQuickAmount('${prefix}Amount',50)">+50</button>
        <button type="button" onclick="addQuickAmount('${prefix}Amount',100)">+100</button>
        <button type="button" onclick="addQuickAmount('${prefix}Amount',500)">+500</button>
        <button type="button" onclick="addQuickAmount('${prefix}Amount',1000)">+1000</button>
      </div>
    </div>
    <div class="field"><label>التاريخ</label><input id="${prefix}Date" type="date" value="${dateVal}"></div>
    <div class="field">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
        <label style="margin:0" for="v8Category">الفئة</label>
        <button type="button" class="link" style="font-size:12px" onclick="addCustomCategory(true)">＋ فئة جديدة</button>
      </div>
      <select id="v8Category">${cats.map(c => `<option ${c === (t.category || CATEGORIES[0]) ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select>
    </div>
    <div class="field"><label>ملاحظة (اختياري)</label><input id="${prefix}Note" maxlength="180" value="${esc(t.note || '')}" placeholder="تفاصيل العملية"></div>
    <div class="field"><label>إيصال (صورة اختيارية)</label>
      <input id="v8Receipt" type="file" accept="image/jpeg,image/png,image/webp" onchange="receiptFile(event)">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px">
        <span id="v8ReceiptStatus" class="muted">${v8Attachment ? 'مرفق موجود ✓' : 'لا يوجد مرفق'}</span>
        <button type="button" class="btn ghost sm" onclick="v8Attachment='';$('v8ReceiptStatus').textContent='لا يوجد مرفق';$('v8Receipt').value=''">إزالة المرفق</button>
      </div>
    </div>
    <label style="display:flex;align-items:center;gap:8px;margin-top:8px"><input type="checkbox" id="v8Favorite" ${t.favorite ? 'checked' : ''} style="width:18px;height:18px"> إضافة العملية إلى المفضلة</label>`;
}

function openTx(type = 'deposit', id) {
  closeFundMenus();
  if (!state.funds.length) { notify('أنشئ صندوقاً أولاً'); go('funds'); return; }
  const options = state.funds.map(f => `<option value="${f.id}" ${f.id === id ? 'selected' : ''}>${esc(f.name)} (${fmt(f.balance)})</option>`).join('');
  show('عملية مالية جديدة', `
    <div class="field"><label>نوع العملية</label><select id="tType" onchange="$('toField').classList.toggle('hide',this.value!=='transfer')">
      <option value="deposit" ${type === 'deposit' ? 'selected' : ''}>إيداع</option>
      <option value="withdraw" ${type === 'withdraw' ? 'selected' : ''}>سحب</option>
      <option value="transfer" ${type === 'transfer' ? 'selected' : ''}>تحويل</option>
    </select></div>
    <div class="field"><label>الصندوق</label><select id="tFrom">${options}</select></div>
    <div class="field ${type === 'transfer' ? '' : 'hide'}" id="toField"><label>الصندوق المستلم</label><select id="tTo">${options}</select></div>
    ${txFieldsHtml('t')}
  `, () => {
    const kind = $('tType').value, from = fund($('tFrom').value), to = fund($('tTo').value), amount = cents($('tAmount').value);
    if (!from || !Number.isSafeInteger(amount) || amount <= 0) return notify('أدخل مبلغاً صحيحاً بفلسين عشريين كحد أقصى');
    if (kind !== 'deposit' && from.balance < amount) return notify('الرصيد غير كافٍ');
    if (kind === 'transfer' && (!to || to.id === from.id)) return notify('اختر صندوقاً مختلفاً');
    if (v8AttachmentBusy) return notify('انتظر تجهيز المرفق');
    const chosenDate = $('tDate').value || todayIsoDate();
    const isoDate = chosenDate === todayIsoDate() ? new Date().toISOString() : new Date(chosenDate + 'T12:00:00Z').toISOString();
    const prev = JSON.stringify(state);
    if (kind === 'deposit') from.balance += amount;
    else if (kind === 'withdraw') from.balance -= amount;
    else { from.balance -= amount; to.balance += amount; }
    const receiptRef = storeReceiptAsset(v8Attachment);
    state.tx.push({
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      date: isoDate, type: kind, fromId: from.id, fromName: from.name,
      toId: kind === 'transfer' ? to.id : null, toName: kind === 'transfer' ? to.name : null,
      amount, note: $('tNote').value.trim(),
      category: $('v8Category').value || CATEGORIES[0],
      receipt: receiptRef, favorite: $('v8Favorite').checked
    });
    if (!state.funds.every(f => Number.isSafeInteger(f.balance) && f.balance >= 0)) { state = JSON.parse(prev); return notify('المبلغ يتجاوز الحد المسموح'); }
    if (save()) { closeModal(); notify('تم تسجيل العملية'); }
    else { state = JSON.parse(prev); render(); }
  });
}

function applyTx(t, sign) {
  const from = fund(t.fromId), to = fund(t.toId);
  if (t.type === 'deposit' && from) from.balance += sign * t.amount;
  else if (t.type === 'withdraw' && from) from.balance -= sign * t.amount;
  else if (t.type === 'transfer') { if (from) from.balance -= sign * t.amount; if (to) to.balance += sign * t.amount; }
}

function editTx(id) {
  const t = state.tx.find(x => String(x.id) === String(id));
  if (!t) return;
  if (!fund(t.fromId) || (t.type === 'transfer' && !fund(t.toId))) return notify('هذه العملية مرتبطة بصندوق محذوف');
  const opts = state.funds.map(f => `<option value="${f.id}" ${f.id === Number(t.fromId) ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
  const optsTo = state.funds.map(f => `<option value="${f.id}" ${f.id === Number(t.toId) ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
  show('تعديل العملية', `
    <div class="field"><label>نوع العملية</label><select id="editType" onchange="$('editToField').classList.toggle('hide',this.value!=='transfer')">
      <option value="deposit" ${t.type === 'deposit' ? 'selected' : ''}>إيداع</option>
      <option value="withdraw" ${t.type === 'withdraw' ? 'selected' : ''}>سحب</option>
      <option value="transfer" ${t.type === 'transfer' ? 'selected' : ''}>تحويل</option>
    </select></div>
    <div class="field"><label>الصندوق</label><select id="editFrom">${opts}</select></div>
    <div class="field ${t.type === 'transfer' ? '' : 'hide'}" id="editToField"><label>الصندوق المستلم</label><select id="editTo">${optsTo}</select></div>
    ${txFieldsHtml('edit', t)}
  `, () => {
    const from = fund($('editFrom').value), to = fund($('editTo').value), type = $('editType').value, amount = cents($('editAmount').value);
    if (!from || !Number.isSafeInteger(amount) || amount <= 0 || (type === 'transfer' && (!to || from.id === to.id))) return notify('تحقق من تفاصيل العملية');
    if (v8AttachmentBusy) return notify('انتظر تجهيز المرفق');
    const chosenDate = $('editDate').value || String(t.date).slice(0, 10);
    const isoDate = chosenDate === String(t.date).slice(0, 10) ? t.date : new Date(chosenDate + 'T12:00:00Z').toISOString();
    const prev = JSON.stringify(state);
    applyTx(t, -1);
    const receiptRef = storeReceiptAsset(v8Attachment);
    const next = {
      ...t, date: isoDate, type, fromId: from.id, fromName: from.name,
      toId: type === 'transfer' ? to.id : null, toName: type === 'transfer' ? to.name : null,
      amount, note: $('editNote').value.trim(),
      category: $('v8Category').value || CATEGORIES[0],
      receipt: receiptRef, favorite: $('v8Favorite').checked
    };
    applyTx(next, 1);
    if (state.funds.some(f => f.balance < 0 || !Number.isSafeInteger(f.balance))) { state = JSON.parse(prev); return notify('التعديل ينتج رصيداً سالباً؛ راجع المبلغ'); }
    Object.assign(state.tx.find(x => String(x.id) === String(id)), next);
    if (save()) { rememberUndo(prev); closeModal(); notify('تم تعديل العملية'); }
    else { state = JSON.parse(prev); render(); }
  });
}

function executeCancelTx(id) {
  const t = state.tx.find(x => String(x.id) === String(id));
  if (!t) return;
  const prev = JSON.stringify(state);
  applyTx(t, -1);
  if (state.funds.some(f => f.balance < 0 || !Number.isSafeInteger(f.balance))) {
    state = JSON.parse(prev);
    return notify('لا يمكن الإلغاء لأنه ينتج رصيداً سالباً؛ عدّل العمليات اللاحقة أولاً');
  }
  deleteReceiptAsset(t.receipt);
  state.tx = state.tx.filter(x => String(x.id) !== String(id));
  if (save()) { rememberUndo(prev); notify('تم إلغاء العملية وتصحيح الأرصدة'); }
  else { state = JSON.parse(prev); render(); }
}
function cancelTx(id) {
  if (!confirm('إلغاء هذه العملية وحذفها من السجل؟ سيتم عكس تأثيرها على الأرصدة.')) return;
  executeCancelTx(id);
}
function cancelTxWithSheet(id) {
  show('تأكيد إلغاء العملية', '<div class="notice danger">سيتم حذف هذه العملية وعكس تأثيرها على الأرصدة، مع إمكانية التراجع الفوري بعدها.</div>', () => {
    closeModal();
    executeCancelTx(id);
  }, 'نعم، إلغاء العملية');
}

function rememberUndo(prev) { lastUndo = { before: prev, after: JSON.stringify(state) }; render(); }
function undoOperation() {
  if (!lastUndo || JSON.stringify(state) !== lastUndo.after) { lastUndo = null; render(); return notify('انتهت إمكانية التراجع بعد تغيير البيانات'); }
  if (!confirm('استعادة العملية والأرصدة كما كانت قبل آخر تعديل أو إلغاء؟')) return;
  const previous = state;
  state = JSON.parse(lastUndo.before);
  if (!save()) { state = previous; render(); return; }
  lastUndo = null;
  render();
  notify('تم التراجع عن العملية');
}

async function receiptFile(e) {
  const f = e.target.files?.[0];
  if (!f) return;
  if (!['image/jpeg','image/png','image/webp'].includes(f.type) || f.size > 10 * 1024 * 1024) {
    e.target.value = '';
    return notify('اختر صورة JPG أو PNG حتى 10 MB');
  }
  const target = $('v8ReceiptStatus');
  v8AttachmentBusy = true;
  try {
    const img = await createImageBitmap(f);
    const c = document.createElement('canvas');
    const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    img.close();
    const data = c.toDataURL('image/jpeg', 0.72);
    if (data.length > 1000000) throw Error('Large receipt');
    if (target === $('v8ReceiptStatus')) { v8Attachment = data; target.textContent = 'تم تجهيز الصورة ✓'; }
  } catch { notify('تعذر تجهيز الصورة'); }
  finally { v8AttachmentBusy = false; }
}

function repeatTx(id) {
  const t = state.tx.find(x => String(x.id) === String(id));
  if (!t || !fund(t.fromId) || (t.type === 'transfer' && !fund(t.toId))) return notify('الصندوق لم يعد موجوداً');
  openTx(t.type, Number(t.fromId));
  $('tAmount').value = (t.amount / 100).toFixed(2);
  $('tNote').value = t.note || '';
  if (t.toId) $('tTo').value = t.toId;
  $('v8Category').value = allCategories().includes(t.category) ? t.category : CATEGORIES[0];
  $('v8Favorite').checked = !!t.favorite;
}

function openFavorites() {
  const list = state.tx.filter(t => t.favorite).slice().reverse();
  show('العمليات المفضلة', list.length
    ? list.map(t => `<div class="v8-list-row"><span><b>${esc(t.fromName)}</b><br><small class="muted">${fmt(t.amount)} ${state.currency}${t.note ? ' · ' + esc(t.note) : ''}</small></span><button class="btn secondary sm" data-tx="${esc(t.id)}" onclick="repeatTx(this.dataset.tx)">استخدام</button></div>`).join('')
    : empty('لا توجد عمليات مفضلة', 'فعّل «إضافة للمفضلة» عند تسجيل أي عملية متكررة'), null, '', false);
  $('modalCancel').textContent = 'إغلاق';
}

// Salary Allocation with Saved Percentage Presets
function getAllocPresets() { try { return JSON.parse(localStorage.getItem(ALLOC_PRESET_KEY) || '{}') || {}; } catch { return {}; } }
function saveAllocPresets() {
  const totalVal = cents($('splitTotal').value);
  if (!Number.isSafeInteger(totalVal) || totalVal <= 0) return notify('أدخل الإجمالي والمبالغ أولاً لحفظ نسبها');
  const map = {};
  let pctSum = 0;
  document.querySelectorAll('.splitInput').forEach(el => {
    const amt = cents(el.value || '0');
    if (Number.isSafeInteger(amt) && amt > 0) {
      const pct = Math.round((amt / totalVal) * 10000) / 100;
      map[el.dataset.fund] = pct;
      pctSum += pct;
    }
  });
  if (pctSum <= 0) return notify('وزّع مبالغ على الصناديق أولاً');
  localStorage.setItem(ALLOC_PRESET_KEY, JSON.stringify(map));
  notify('تم حفظ نسب التوزيع كقالب للراتب ✓');
}
function applyAllocPreset() {
  const totalVal = cents($('splitTotal').value);
  if (!Number.isSafeInteger(totalVal) || totalVal <= 0) return notify('أدخل إجمالي المبلغ أولاً');
  const presets = getAllocPresets();
  const inputs = [...document.querySelectorAll('.splitInput')];
  const matched = inputs.filter(el => presets[el.dataset.fund] > 0);
  if (!matched.length) return notify('لا يوجد قالب نسب محفوظ بعد');
  let allocated = 0;
  matched.forEach((el, idx) => {
    const share = idx === matched.length - 1
      ? Math.max(0, totalVal - allocated)
      : Math.round(totalVal * (presets[el.dataset.fund] / 100));
    allocated += share;
    el.value = (share / 100).toFixed(2);
  });
  splitRemaining();
  notify('تم تطبيق قالب النسب ✓');
}

function openAllocation() {
  if (!state.funds.length) { notify('أنشئ صندوقاً أولاً'); return go('funds'); }
  const hasPreset = Object.keys(getAllocPresets()).length > 0;
  show('توزيع مبلغ على الصناديق', `
    <div class="field"><label>إجمالي المبلغ المودع</label><input id="splitTotal" type="number" min="0.01" step="0.01" inputmode="decimal" placeholder="0.00" oninput="splitRemaining()"></div>
    <div class="v7-actions" style="margin:6px 0">
      ${hasPreset ? '<button type="button" class="btn secondary sm" onclick="applyAllocPreset()">⚡ تطبيق قالب النسب</button>' : ''}
      <button type="button" class="btn ghost sm" onclick="saveAllocPresets()">💾 حفظ النسب كقالب</button>
    </div>
    <div class="notice" id="splitRemaining">حدد إجمالي المبلغ ثم وزّعه على الصناديق.</div>
    ${state.funds.filter(f => !f.archived).map(f => `<div class="v7-amount-row"><label for="split-${f.id}">${esc(f.name)}</label><input id="split-${f.id}" class="splitInput" data-fund="${f.id}" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0.00" oninput="splitRemaining()"></div>`).join('')}
    <div class="field"><label>ملاحظة (اختياري)</label><input id="splitNote" maxlength="140" placeholder="مثل: راتب الشهر"></div>
  `, () => {
    const expected = cents($('splitTotal').value);
    const entries = [...document.querySelectorAll('.splitInput')].map(el => ({ f: fund(el.dataset.fund), amount: cents(el.value || '0') }));
    if (!Number.isSafeInteger(expected) || expected <= 0 || entries.some(x => !x.f || !Number.isSafeInteger(x.amount) || x.amount < 0 || !Number.isSafeInteger(x.f.balance + x.amount))) return notify('راجع المبالغ المدخلة');
    const sum = entries.reduce((a, x) => a + x.amount, 0);
    if (sum !== expected) return notify('يجب أن يساوي مجموع التوزيع المبلغ الإجمالي');
    const previous = JSON.stringify(state), selected = entries.filter(x => x.amount > 0);
    if (!selected.length || !Number.isSafeInteger(total() + sum)) return notify('راجع المبلغ');
    const now = new Date().toISOString(), note = $('splitNote').value.trim(), group = 'split-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    selected.forEach((x, i) => {
      x.f.balance += x.amount;
      state.tx.push({ id: group + '-' + i, date: now, type: 'deposit', fromId: x.f.id, fromName: x.f.name, toId: null, toName: null, amount: x.amount, category: 'راتب', note: 'توزيع مبلغ' + (note ? ' — ' + note : ''), group });
    });
    if (!save()) { state = JSON.parse(previous); render(); return; }
    closeModal();
    notify('تم توزيع المبلغ بنجاح');
  });
}
function splitRemaining() {
  const sum = [...document.querySelectorAll('.splitInput')].reduce((a, e) => a + cents(e.value || '0'), 0);
  const expected = cents($('splitTotal').value);
  $('splitRemaining').textContent = Number.isSafeInteger(sum) && Number.isSafeInteger(expected)
    ? 'المتبقي للتوزيع: ' + fmt(expected - sum) + ' ' + state.currency
    : 'أدخل مبلغاً صحيحاً';
}

// Recurring Commitments
function recordRecurringNow(id) {
  const r = recurringList().find(x => x.id === id);
  if (!r) return;
  openTx(r.type);
  $('tAmount').value = (r.amount / 100).toFixed(2);
  $('tNote').value = r.name;
}
function renderRecurring() {
  const list = recurringList();
  const sorted = list.map(r => ({ ...r, due: nextDue(r.day) })).sort((a, b) => a.due - b.due);
  $('recurringRows').innerHTML = list.length ? list.map(r => `
    <div class="card recurring-item">
      <div class="grow">
        <strong>${esc(r.name)}</strong>
        <div class="muted">${r.type === 'deposit' ? 'إيداع' : 'سحب'} · ${fmt(r.amount)} ${state.currency} · يوم ${r.day}</div>
        <div class="muted">الموعد القادم: ${nextDue(r.day).toLocaleDateString('ar-AE')}</div>
      </div>
      <div class="recurring-actions">
        <button class="btn sm" onclick="recordRecurringNow('${esc(r.id)}')">تسجيل الآن</button>
        <button class="btn secondary sm" onclick="openRecurring('${esc(r.id)}')">تعديل</button>
        <button class="btn ghost sm" onclick="removeRecurring('${esc(r.id)}')">حذف</button>
      </div>
    </div>`).join('') : empty('لا توجد عمليات متكررة', 'أضف تذكيراً للراتب أو الالتزامات الشهرية');

  const dueOut = sorted.filter(r => r.type === 'withdraw' && r.due.getTime() - Date.now() <= 30 * 86400000);
  $('upcomingDue').innerHTML = `<strong class="card-title">الالتزامات خلال 30 يوماً</strong><div class="amount" style="margin:6px 0">${fmt(dueOut.reduce((a, r) => a + r.amount, 0))} <small>${state.currency}</small></div>`
    + (dueOut.length ? dueOut.map(r => `<div class="fundfoot"><b>${esc(r.name)} · ${r.due.toLocaleDateString('ar-AE')}</b><span>${fmt(r.amount)}</span></div>`).join('') : '<div class="muted">لا توجد التزامات قادمة</div>');

  $('v8Calendar').innerHTML = sorted.length
    ? sorted.map(r => `<div class="v8-list-row"><span><b>${esc(r.name)}</b><br><small class="muted">${r.due.toLocaleDateString('ar-AE')}</small></span><b>${fmt(r.amount)} ${state.currency}</b></div>`).join('')
    : empty('لا توجد التزامات مجدولة', '');
}
function openRecurring(id) {
  const old = recurringList().find(x => x.id === id);
  show(old ? 'تعديل التذكير' : 'تذكير مالي شهري', `
    <div class="field"><label>الاسم</label><input id="rName" maxlength="60" value="${esc(old?.name || '')}" placeholder="مثل: الراتب أو الإيجار"></div>
    <div class="field"><label>نوع العملية</label><select id="rType"><option value="withdraw" ${old?.type === 'withdraw' ? 'selected' : ''}>سحب</option><option value="deposit" ${old?.type === 'deposit' ? 'selected' : ''}>إيداع</option></select></div>
    <div class="field"><label>المبلغ</label><input id="rAmount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${old ? old.amount / 100 : ''}"></div>
    <div class="field"><label>يوم الاستحقاق الشهري (1–31)</label><input id="rDay" type="number" min="1" max="31" value="${old?.day || 1}"></div>
    <div class="notice">التذكير لا ينفذ عملية تلقائياً؛ يمكنك تسجيله بضغطة زر عند موعده.</div>
  `, () => {
    const name = $('rName').value.trim(), amount = cents($('rAmount').value), day = Number($('rDay').value), type = $('rType').value;
    if (!name || name.length > 60 || !Number.isSafeInteger(amount) || amount <= 0 || !Number.isInteger(day) || day < 1 || day > 31) return notify('راجع بيانات التذكير');
    const list = recurringList(), next = { id: old?.id || String(Date.now()) + Math.random().toString(36).slice(2, 7), name, type, amount, day };
    if (old) { const i = list.findIndex(x => x.id === old.id); list[i] = next; } else list.push(next);
    if (storeRecurring(list)) { closeModal(); renderRecurring(); notify('تم حفظ التذكير'); }
  });
}
function removeRecurring(id) {
  if (!confirm('حذف هذا التذكير الشهري؟ لن تتأثر الأرصدة.')) return;
  if (storeRecurring(recurringList().filter(r => r.id !== id))) { renderRecurring(); notify('تم حذف التذكير'); }
}

// Bank Reconciliation, Currency, Legacy Migration & Native Controls
function saveBank() {
  const c = cents($('bank').value);
  if (!Number.isSafeInteger(c)) return notify('أدخل رصيداً بنكياً صحيحاً');
  state.bank = c;
  if (save()) notify('تم حفظ المطابقة');
}
function changeCurrency(v) {
  if (!CURRENCIES.includes(v)) return;
  state.currency = v;
  save();
  notify('تغيّر رمز العملة دون تحويل الأرصدة');
}

function setLock(locked) {
  $('lockScreen').classList.toggle('hide', !locked);
  document.querySelector('.shell').classList.toggle('hide', locked);
  document.querySelector('.bottom').classList.toggle('hide', locked);
}
async function unlockVault() {
  const password = $('vaultPassword').value, msg = $('lockMessage');
  try {
    const raw = localStorage.getItem(SECURE_KEY);
    if (!raw) throw Error('Missing legacy vault');
    const record = JSON.parse(raw);
    const data = await decryptState(raw, await derive(password, un64(record.salt)));
    if (!validWallet(data)) throw Error('Invalid wallet');
    state = data;
    state.nextId = Math.max(Number(state.nextId) || 1, 1, ...state.funds.map(f => f.id + 1));
    await secureSave();
    if (dirty) throw Error('Save failed');
    setLock(false); render(); $('vaultPassword').value = '';
    notify('تم نقل بياناتك بنجاح');
  } catch { msg.textContent = 'تعذر نقل البيانات. تأكد من كلمة المرور السابقة.'; }
}

function initWallet() {
  try {
    const raw = vaultGet(PLAIN_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (!validWallet(data)) throw Error('Invalid data');
      state = data;
      state.nextId = Math.max(Number(state.nextId) || 1, 1, ...state.funds.map(f => f.id + 1));
      setLock(false); render(); return;
    }
    const legacy = vaultGet(KEY);
    if (legacy) {
      const data = JSON.parse(legacy);
      if (validWallet(data)) {
        state = data;
        state.nextId = Math.max(Number(state.nextId) || 1, 1, ...state.funds.map(f => f.id + 1));
        secureSave();
        if (dirty) throw Error('Save failed');
        setLock(false); render(); return;
      }
    }
    if (localStorage.getItem(SECURE_KEY)) { setLock(true); return; }
    state = blank();
    setLock(false);
    render();
  } catch {
    setLock(true);
    $('lockMessage').textContent = 'تعذر قراءة البيانات المحفوظة. احتفظ بنسخة احتياطية قبل إجراء أي تغيير.';
  }
}

function setBiometricStatus(enabled, available) {
  $('bioToggle').disabled = !available && !enabled;
  $('bioToggle').textContent = enabled ? 'إلغاء' : 'تفعيل';
  $('bioStatus').textContent = enabled ? 'مفعّل · يُقفل عند مغادرة التطبيق' : available ? 'غير مفعّل' : 'فعّل قفل الشاشة والبصمة من إعدادات الهاتف';
}
function toggleBiometric() { if (nativeAvailable()) WalletAndroid.toggleBiometric(); else notify('قفل البصمة متاح في تطبيق Android فقط'); }
function snapshotNow() { if (preferences().snapshots && nativeAvailable() && state) WalletAndroid.snapshot(JSON.stringify(backupData())); }
function toggleSnapshot() { if (!nativeAvailable()) return notify('النسخ التلقائية متاحة في تطبيق Android فقط'); if (setPreference('snapshots', !preferences().snapshots)) { updatePreferencesUI(); snapshotNow(); } }
function restoreSnapshotExport() { if (nativeAvailable()) WalletAndroid.exportSnapshot(); else notify('متاح في تطبيق Android فقط'); }
function checkUpdates() { if (nativeAvailable()) WalletAndroid.checkUpdates(); else notify('راجع إصدارات GitHub Releases'); }
function autoUpdatesNow() { if (nativeAvailable() && typeof WalletAndroid.autoCheckUpdates === 'function') WalletAndroid.autoCheckUpdates(!!preferences().autoUpdates); }
function toggleAutoUpdates() { if (setPreference('autoUpdates', !preferences().autoUpdates)) { updatePreferencesUI(); autoUpdatesNow(); } }

document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

// Clean Runtime Boot
initWallet();
if (state && vaultNative() && localStorage.getItem(KEY) !== null) {
  try { vaultGet(KEY); } catch { notify('تعذر ترحيل نسخة قديمة؛ لم تُحذف'); }
}
initFontSize();
updatePreferencesUI();
if (state) render();
if (nativeAvailable()) WalletAndroid.status();
snapshotNow();
autoUpdatesNow();
