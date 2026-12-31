'use strict';

const KEY = 'rqamiat_financial_wallet_v2';
const SECURE_KEY = 'rqamiat_wallet_secure_v3';
const PLAIN_KEY = 'rqamiat_wallet_local_v4';
const RECURRING_KEY = 'rqamiat_recurring_v5';
const DEBTS_KEY = 'rqamiat_debts_v8';
const CATEGORIES_KEY = 'rqamiat_categories_v8';
const PREF_KEY = 'rqamiat_wallet_preferences_v7';
const ALLOC_PRESET_KEY = 'rqamiat_alloc_presets_v8';
const CURRENCIES = ['AED','SAR','USD','EGP','KWD','QAR','OMR','BHD','JOD','SDG','EUR','GBP'];
const CATEGORIES = ['غير مصنّف','سكن','طعام','مواصلات','فواتير','تسوّق','صحة','تعليم','ترفيه','راتب','أخرى'];
const FUND_COLORS = ['#14694d','#336b9b','#a36b2e','#7255a6','#a55165','#507c72'];
const ICON_OPTIONS = {auto:'تلقائي',coins:'ادخار',wallet:'محفظة',shield:'طوارئ',plane:'سفر',graduation:'تعليم',heart:'عائلة',home:'منزل',box:'صندوق'};

let state = null;
let dirty = false;
let lastUndo = null;
let reorderMode = false;
let selectedChartMonth = -1;
let debtTab = 'lent';
let v8Attachment = '';
let v8AttachmentBusy = false;

const $ = id => document.getElementById(id);
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = b => { const a = new Uint8Array(b); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); };
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const cents = x => { const s = String(x ?? '').trim(); const n = Number(s); if (!s || !Number.isFinite(n) || n < 0 || n > 1e12 || !/^\d+(?:\.\d{1,2})?$/.test(s)) return NaN; return Math.round(n * 100); };
const fmt = x => (x / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const total = () => state.funds.reduce((a, f) => a + f.balance, 0);
const fund = id => state.funds.find(f => f.id === Number(id));
const todayIsoDate = () => new Date().toISOString().slice(0, 10);
const blank = () => ({ version: 2, funds: [], tx: [], bank: null, currency: 'AED', nextId: 1 });

function notify(s) {
  const t = $('toast');
  t.textContent = s;
  t.style.display = 'block';
  clearTimeout(window.toastTimer);
  window.toastTimer = setTimeout(() => { t.style.display = 'none'; }, 2800);
}

// Native Android Bridge Helpers
function nativeAvailable() { return typeof WalletAndroid !== 'undefined'; }
function vaultNative() { return nativeAvailable() && typeof WalletAndroid.vaultRead === 'function'; }
function receiptNative() { return nativeAvailable() && typeof WalletAndroid.receiptSave === 'function'; }

function vaultGet(k) {
  if (!vaultNative()) return localStorage.getItem(k);
  const secured = WalletAndroid.vaultRead(k);
  if (secured === '!ERROR') throw Error('Vault unreadable');
  if (secured != null && secured !== '!ABSENT') {
    const old = localStorage.getItem(k);
    if (old === secured) localStorage.removeItem(k);
    return secured;
  }
  const old = localStorage.getItem(k);
  if (old !== null) {
    if (k === PLAIN_KEY || k === KEY) {
      if (!validWallet(JSON.parse(old))) throw Error('Invalid old wallet');
    }
    if (!WalletAndroid.vaultWrite(k, old) || WalletAndroid.vaultRead(k) !== old) throw Error('Migration failed');
    localStorage.removeItem(k);
  }
  return old;
}

function vaultPut(k, v) {
  if (!vaultNative()) { localStorage.setItem(k, v); return; }
  if (!WalletAndroid.vaultWrite(k, v)) throw Error('Vault write failed');
  localStorage.removeItem(k);
}

// Dedicated Encrypted Receipt Storage
function storeReceiptAsset(dataUrl) {
  if (!dataUrl) return null;
  if (dataUrl.startsWith('rcpt:')) return dataUrl;
  if (!receiptNative()) return dataUrl;
  const id = 'r_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  return WalletAndroid.receiptSave(id, dataUrl) ? 'rcpt:' + id : dataUrl;
}
function loadReceiptAsset(ref) {
  if (!ref) return '';
  if (ref.startsWith('rcpt:')) {
    return receiptNative() ? (WalletAndroid.receiptRead(ref.slice(5)) || '') : '';
  }
  return ref;
}
function deleteReceiptAsset(ref) {
  if (ref && ref.startsWith('rcpt:') && nativeAvailable() && typeof WalletAndroid.receiptDelete === 'function') {
    WalletAndroid.receiptDelete(ref.slice(5));
  }
}
function getReceiptStats() {
  if (nativeAvailable() && typeof WalletAndroid.receiptStats === 'function') {
    try { return JSON.parse(WalletAndroid.receiptStats()); } catch {}
  }
  const withR = (state?.tx || []).filter(t => !!t.receipt);
  const bytes = withR.reduce((s, t) => s + (typeof t.receipt === 'string' ? t.receipt.length : 0), 0);
  return { count: withR.length, bytes };
}

// Crypto (PBKDF2-SHA256 + AES-256-GCM)
async function derive(password, salt) {
  const material = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 310000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function encryptState(data, key, salt) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(data)));
  return JSON.stringify({ format: 'rqamiat-vault', version: 3, kdf: 'PBKDF2-SHA256', iterations: 310000, salt: b64(salt), iv: b64(iv), ciphertext: b64(bytes) });
}
async function decryptState(raw, key) {
  const v = JSON.parse(raw);
  if (v.format !== 'rqamiat-vault' || v.version !== 3 || v.iterations !== 310000) throw Error('Unsupported vault');
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(v.iv) }, key, un64(v.ciphertext))));
}

function validWallet(x) {
  return x && x.version === 2 && Array.isArray(x.funds) && Array.isArray(x.tx)
    && CURRENCIES.includes(x.currency) && x.funds.length <= 10000 && x.tx.length <= 200000
    && x.funds.every(f => Number.isSafeInteger(f.id) && f.id > 0 && typeof f.name === 'string' && f.name.length <= 60
      && Number.isSafeInteger(f.balance) && f.balance >= 0 && Number.isSafeInteger(f.goal) && f.goal >= 0
      && (f.budget === undefined || (Number.isSafeInteger(f.budget) && f.budget >= 0)))
    && x.tx.every(t => ['deposit','withdraw','transfer'].includes(t.type) && Number.isSafeInteger(t.amount) && t.amount > 0)
    && (x.bank === null || (Number.isSafeInteger(x.bank) && x.bank >= 0));
}

function secureSave() {
  try {
    vaultPut(PLAIN_KEY, JSON.stringify(state));
    dirty = false;
    snapshotNow();
    return Promise.resolve(true);
  } catch (e) {
    dirty = true;
    notify('تعذر حفظ البيانات. تحقق من مساحة التخزين');
    return Promise.resolve(false);
  }
}
function save() {
  secureSave();
  if (dirty) return false;
  render();
  return true;
}

// Preferences, Theme, Privacy, Font Scale & 14-Day Backup Reminder
function preferences() { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch { return {}; } }
function setPreference(key, value) {
  try { localStorage.setItem(PREF_KEY, JSON.stringify({ ...preferences(), [key]: value })); return true; }
  catch { notify('تعذر حفظ التفضيل'); return false; }
}
function markBackupDone() {
  setPreference('lastBackupAt', Date.now());
  updateBackupReminderUI();
}
function daysSinceLastBackup() {
  const p = preferences();
  if (typeof p.lastBackupAt === 'number' && p.lastBackupAt > 0) {
    return Math.floor((Date.now() - p.lastBackupAt) / 86400000);
  }
  const first = typeof p.firstSeenAt === 'number' && p.firstSeenAt > 0 ? p.firstSeenAt : Date.now();
  return Math.floor((Date.now() - first) / 86400000);
}
function updateBackupReminderUI() {
  const p = preferences();
  if (!p.firstSeenAt) setPreference('firstSeenAt', Date.now());
  const hasData = !!(state && (state.funds.length > 0 || state.tx.length > 0));
  const days = daysSinceLastBackup();
  const overdue = hasData && days >= 14;
  const dot = $('backupDot');
  const box = $('backupReminderBox');
  if (dot) dot.classList.toggle('hide', !overdue);
  if (box) {
    box.classList.toggle('hide', !overdue);
    if (overdue) {
      box.textContent = p.lastBackupAt
        ? `مضى ${days} يوماً منذ آخر نسخة احتياطية — يُنصح بحفظ أو مشاركة نسخة مشفّرة الآن.`
        : `مضى ${days} يوماً دون نسخة احتياطية خارجية — احفظ أو شارك نسخة مشفّرة لحماية بياناتك.`;
    }
  }
}

function updatePreferencesUI() {
  const p = preferences();
  const dark = !!p.dark;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.classList.toggle('v7-private', !!p.private);
  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', dark ? '#0e1f1a' : '#f3f8fa');
  if (nativeAvailable() && typeof WalletAndroid.setTheme === 'function') WalletAndroid.setTheme(dark);
  $('themeToggle').textContent = dark ? 'إلغاء' : 'تفعيل';
  $('snapshotToggle').textContent = p.snapshots ? 'إلغاء' : 'تفعيل';
  $('autoUpdateToggle').textContent = p.autoUpdates ? 'إلغاء' : 'تفعيل';
  $('privacyToggle').innerHTML = p.private
    ? '<svg viewBox="0 0 24 24"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.8 21.8 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19M14.12 14.12a3 3 0 1 1-4.24-4.24M1 1l22 22"/></svg>'
    : '<svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  $('privacyToggle').setAttribute('aria-label', p.private ? 'إظهار الأرصدة' : 'إخفاء الأرصدة');
  updateBackupReminderUI();
}
function toggleTheme() { setPreference('dark', !preferences().dark); updatePreferencesUI(); }
function togglePrivate() { setPreference('private', !preferences().private); updatePreferencesUI(); }
function changeFontSize(v) {
  const scale = ['1','1.12','1.25'].includes(String(v)) ? String(v) : '1';
  document.documentElement.style.setProperty('--font-scale', scale);
  localStorage.setItem('rqamiat_font_scale', scale);
}
function initFontSize() {
  const scale = localStorage.getItem('rqamiat_font_scale') || '1';
  document.documentElement.style.setProperty('--font-scale', scale);
  if ($('fontScale')) $('fontScale').value = ['1','1.12','1.25'].includes(scale) ? scale : '1';
}

// Custom Categories (Encrypted Vault Store)
function customCategories() {
  try {
    const arr = JSON.parse(vaultGet(CATEGORIES_KEY) || '[]');
    return Array.isArray(arr) ? arr.filter(x => typeof x === 'string' && x.trim().length > 0 && x.trim().length <= 32 && !CATEGORIES.includes(x.trim())).slice(0, 50) : [];
  } catch { return []; }
}
function allCategories() { return [...CATEGORIES, ...customCategories()]; }
function saveCustomCategories(arr) {
  try {
    const clean = [...new Set(arr.map(x => String(x || '').trim()).filter(x => x && x.length <= 32 && !CATEGORIES.includes(x)))].slice(0, 50);
    vaultPut(CATEGORIES_KEY, JSON.stringify(clean));
    snapshotNow();
    return true;
  } catch { notify('تعذر حفظ الفئات المخصصة'); return false; }
}

// Debts & Loans (Encrypted Vault Store)
function debtsList() {
  try {
    const arr = JSON.parse(vaultGet(DEBTS_KEY) || '[]');
    return Array.isArray(arr)
      ? arr.filter(d => d && typeof d.person === 'string' && ['lent','owed'].includes(d.type) && Number.isSafeInteger(d.amount) && d.amount > 0).slice(0, 500)
      : [];
  } catch { return []; }
}
function storeDebts(arr) {
  try {
    if (vaultNative() && WalletAndroid.vaultRead(DEBTS_KEY) === '!ERROR') throw Error('Unreadable');
    vaultPut(DEBTS_KEY, JSON.stringify(arr));
    snapshotNow();
    return true;
  } catch { notify('تعذر حفظ سجل الديون'); return false; }
}

// Recurring Commitments (Encrypted Vault Store)
function recurringList() {
  try {
    const x = JSON.parse(vaultGet(RECURRING_KEY) || '[]');
    return Array.isArray(x) ? x.filter(r => r && typeof r.name === 'string' && ['deposit','withdraw'].includes(r.type) && Number.isSafeInteger(r.amount) && r.amount > 0 && Number.isInteger(r.day) && r.day >= 1 && r.day <= 31).slice(0, 200) : [];
  } catch { return []; }
}
function storeRecurring(x) {
  try {
    if (vaultNative() && WalletAndroid.vaultRead(RECURRING_KEY) === '!ERROR') throw Error('Unreadable');
    vaultPut(RECURRING_KEY, JSON.stringify(x));
    snapshotNow();
    return true;
  } catch { notify('تعذر حفظ التذكير'); return false; }
}
function nextDue(day) {
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = 0; i < 3; i++) {
    const y = now.getFullYear(), m = now.getMonth() + i;
    const last = new Date(y, m + 1, 0).getDate();
    const due = new Date(y, m, Math.min(day, last));
    if (due >= today) return due;
  }
  return today;
}

// Monthly Flow & Burn-Rate Forecast
function monthlyFlow(offset = 0) {
  const now = new Date();
  const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  return state.tx.filter(t => {
    const d = new Date(t.date);
    return d.getFullYear() === month.getFullYear() && d.getMonth() === month.getMonth();
  });
}
function monthlySpent(id) {
  return monthlyFlow().filter(t => t.type === 'withdraw' && Number(t.fromId) === Number(id)).reduce((a, t) => a + t.amount, 0);
}
function burnRateInfo(f) {
  if (!f || !f.budget || f.budget <= 0) return null;
  const spent = monthlySpent(f.id);
  if (spent > f.budget) {
    return { status: 'over', projected: spent, text: `تجاوز الميزانية بـ ${fmt(spent - f.budget)} ${state.currency}` };
  }
  if (spent === 0) {
    return { status: 'ok', projected: 0, text: `وتيرة آمنة · لم يُسجل سحب هذا الشهر` };
  }
  const now = new Date();
  const day = Math.max(1, now.getDate());
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const dailyPace = spent / day;
  const projected = Math.round(dailyPace * daysInMonth);
  if (projected > f.budget) {
    const daysLeft = Math.max(0, Math.floor((f.budget - spent) / dailyPace));
    return {
      status: 'risk',
      projected,
      text: `وتيرة عالية · متوقع نهاية الشهر ${fmt(projected)} ${state.currency}${daysLeft <= 12 ? ` (قد تنفد خلال ${daysLeft} يوم)` : ''}`
    };
  }
  return { status: 'ok', projected, text: `وتيرة آمنة · متوقع نهاية الشهر ${fmt(projected)} من ${fmt(f.budget)} ${state.currency}` };
}
