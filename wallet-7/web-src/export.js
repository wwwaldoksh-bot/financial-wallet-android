// Export Sheet, Styled 2-Sheet XLSX, Formula-Safe CSV, Branded PDF Statement & Encrypted Backup/Share

function openExportSheet() {
  show('تصدير كشف العمليات', `
    <div class="muted" style="margin-bottom:12px">سيتم تصدير العمليات المطابقة للفلاتر الحالية (${filteredTx().length} عملية).</div>
    <button class="btn full" style="margin-bottom:8px" onclick="closeModal();exportXlsx()">📊 ملف Excel منسّق (.xlsx)</button>
    <button class="btn secondary full" style="margin-bottom:8px" onclick="closeModal();printReport(true)">📄 كشف رسمي للطباعة / PDF</button>
    <button class="btn ghost full" onclick="closeModal();exportCSV()">📑 ملف CSV متوافق مع Excel</button>
  `, null, '', false);
  $('modalCancel').textContent = 'إغلاق';
}

function csvSafe(v) {
  let s = String(v ?? '');
  if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
  return '"' + s.replaceAll('"', '""') + '"';
}
function exportCSV() {
  const header = ['التاريخ','النوع','الصندوق','المستلم','المبلغ','العملة','الفئة','الملاحظة'];
  const rows = filteredTx().map(t => [
    String(t.date).slice(0, 10), ({ deposit: 'إيداع', withdraw: 'سحب', transfer: 'تحويل' })[t.type],
    t.fromName, t.toName, (t.amount / 100).toFixed(2), state.currency, t.category || CATEGORIES[0], t.note
  ]);
  download('\uFEFF' + [header, ...rows].map(r => r.map(csvSafe).join(',')).join('\r\n'), 'wallet-statement.csv', 'text/csv');
}

// Genuine OOXML XLSX Writer (supports 1 or 2 sheets, styled bold emerald header, auto column widths & currency format)
function workbookXlsx(rows, summaryRows = null) {
  const utf = new TextEncoder();
  const xml = s => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const buildSheet = (data, widths) => {
    const colsXml = widths ? '<cols>' + widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>' : '';
    const body = data.map((row, i) => '<row r="' + (i + 1) + '">' + row.map((v, j) => {
      const ref = String.fromCharCode(65 + j) + (i + 1);
      const st = i === 0 ? ' s="1"' : (typeof v === 'number' && Number.isFinite(v) ? ' s="2"' : '');
      return typeof v === 'number' && Number.isFinite(v)
        ? `<c r="${ref}"${st}><v>${v}</v></c>`
        : `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
    }).join('') + '</row>').join('');
    return head + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" rightToLeft="1"/></sheetViews>' + colsXml + '<sheetData>' + body + '</sheetData></worksheet>';
  };
  const stylesXml = head + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF086B4C"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>';

  const hasSummary = Array.isArray(summaryRows) && summaryRows.length > 0;
  const files = {
    '[Content_Types].xml': head + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${hasSummary ? '<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' : ''}</Types>`,
    '_rels/.rels': head + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': head + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="كشف العمليات" sheetId="1" r:id="rId1"/>${hasSummary ? '<sheet name="ملخص الصناديق" sheetId="2" r:id="rId2"/>' : ''}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': head + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>${hasSummary ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>' : ''}<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': stylesXml,
    'xl/worksheets/sheet1.xml': buildSheet(rows, [14, 12, 20, 20, 15, 10, 16, 28])
  };
  if (hasSummary) files['xl/worksheets/sheet2.xml'] = buildSheet(summaryRows, [24, 16, 16, 16, 12]);

  const crc = a => { let c = 0xffffffff; for (const b of a) { c ^= b; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0); } return (c ^ 0xffffffff) >>> 0; };
  const u16 = (d, i, v) => d.setUint16(i, v, true), u32 = (d, i, v) => d.setUint32(i, v, true);
  const chunks = [], central = []; let offset = 0, cdLen = 0;
  for (const [name, value] of Object.entries(files)) {
    const n = utf.encode(name), v = utf.encode(value), sum = crc(v);
    const lh = new Uint8Array(30 + n.length), ld = new DataView(lh.buffer);
    u32(ld, 0, 0x04034b50); u16(ld, 4, 20); u16(ld, 6, 0x800); u16(ld, 12, 33); u32(ld, 14, sum); u32(ld, 18, v.length); u32(ld, 22, v.length); u16(ld, 26, n.length); lh.set(n, 30);
    const ch = new Uint8Array(46 + n.length), cd = new DataView(ch.buffer);
    u32(cd, 0, 0x02014b50); u16(cd, 4, 20); u16(cd, 6, 20); u16(cd, 8, 0x800); u16(cd, 14, 33); u32(cd, 16, sum); u32(cd, 20, v.length); u32(cd, 24, v.length); u16(cd, 28, n.length); u32(cd, 42, offset); ch.set(n, 46);
    chunks.push(lh, v); central.push(ch); offset += lh.length + v.length; cdLen += ch.length;
  }
  const e = new Uint8Array(22), ed = new DataView(e.buffer);
  u32(ed, 0, 0x06054b50); u16(ed, 8, central.length); u16(ed, 10, central.length); u32(ed, 12, cdLen); u32(ed, 16, offset);
  const out = new Uint8Array(offset + cdLen + 22); let pos = 0;
  for (const a of [...chunks, ...central, e]) { out.set(a, pos); pos += a.length; }
  return out;
}

function exportXlsx() {
  const rows = [
    ['التاريخ','النوع','الصندوق','المستلم','المبلغ','العملة','الفئة','الملاحظة'],
    ...filteredTx().map(t => [String(t.date).slice(0, 10), ({ deposit: 'إيداع', withdraw: 'سحب', transfer: 'تحويل' })[t.type], t.fromName, t.toName || '', t.amount / 100, state.currency, t.category || CATEGORIES[0], t.note || ''])
  ];
  const summaryRows = [
    ['الصندوق','الرصيد الحالي','هدف الادخار','الميزانية الشهرية','العملة'],
    ...state.funds.map(f => [f.name, f.balance / 100, (f.goal || 0) / 100, (f.budget || 0) / 100, state.currency]),
    ['الإجمالي', total() / 100, '', '', state.currency]
  ];
  const bytes = workbookXlsx(rows, summaryRows);
  const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (bytes.length > 15_000_000) return notify('حدد فترة أقصر للتصدير');
  if (nativeAvailable() && typeof WalletAndroid.saveBinary === 'function') WalletAndroid.saveBinary(b64(bytes), 'wallet-statement.xlsx', mime);
  else { const u = URL.createObjectURL(new Blob([bytes], { type: mime })); const a = document.createElement('a'); a.href = u; a.download = 'wallet-statement.xlsx'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); }
}

// Upgraded Official Branded Raqamyat PDF Statement
function buildStatementHtml(filtered) {
  const tx = filtered ? filteredTx() : (typeof reportFilteredTx === 'function' ? reportFilteredTx() : state.tx);
  const sumIn = tx.filter(t => t.type === 'deposit').reduce((a, t) => a + t.amount, 0);
  const sumOut = tx.filter(t => t.type === 'withdraw').reduce((a, t) => a + t.amount, 0);
  const nowStr = new Date().toLocaleDateString('ar-AE', { year: 'numeric', month: 'long', day: 'numeric' });
  const logoSvg = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#ffffff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="16" rx="3"/><path d="M2 9V5a3 3 0 0 1 3-3h14M15 12h7v7h-7a3.5 3.5 0 0 1 0-7Z"/></svg>';
  const fundsHtml = state.funds.map(f => `<tr><td>${esc(f.name)}</td><td class="num">${fmt(f.balance)} ${state.currency}</td><td class="num">${f.goal ? fmt(f.goal) : '—'}</td><td class="num">${f.budget ? fmt(f.budget) : '—'}</td></tr>`).join('');
  const txHtml = tx.map(t => `<tr><td>${esc(String(t.date).slice(0, 10))}</td><td>${({ deposit: 'إيداع', withdraw: 'سحب', transfer: 'تحويل' })[t.type]}</td><td>${esc(t.fromName)}${t.toName ? ' ← ' + esc(t.toName) : ''}</td><td>${esc(t.category || CATEGORIES[0])}</td><td class="num">${fmt(t.amount)}</td><td>${esc(t.note || '')}</td></tr>`).join('');
  return `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>Financial Wallet Statement</title><style>
    body{font-family:Arial,sans-serif;margin:0;padding:24px;color:#112922;background:#fff}
    .hdr{display:flex;align-items:center;justify-content:space-between;background:linear-gradient(135deg,#064d36,#0c845d);color:#fff;padding:18px 22px;border-radius:14px;margin-bottom:18px}
    .hdr-brand{display:flex;align-items:center;gap:12px}
    .hdr-logo{width:46px;height:46px;border-radius:12px;background:rgba(255,255,255,.16);display:grid;place-items:center}
    .hdr h1{margin:0;font-size:20px}
    .hdr small{opacity:.88;font-size:12px}
    .kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:18px}
    .kpi{border:1px solid #d5e2dc;border-radius:12px;padding:12px 14px;background:#f7fbf9}
    .kpi span{display:block;font-size:12px;color:#526e65;margin-bottom:4px}
    .kpi strong{font-size:18px;color:#086b4c;direction:ltr;display:inline-block}
    .kpi.out strong{color:#c0392b}
    h2{font-size:15px;color:#086b4c;margin:18px 0 8px}
    table{border-collapse:collapse;width:100%;font-size:12.5px}
    td,th{border:1px solid #d5e2dc;padding:7px 9px;text-align:right}
    th{background:#e4f3ec;color:#0a3b2c;font-weight:700}
    tr{break-inside:avoid}
    .num{direction:ltr;text-align:left;font-variant-numeric:tabular-nums;white-space:nowrap}
    .ftr{margin-top:22px;font-size:11px;color:#667f77;text-align:center;border-top:1px solid #e2ece7;padding-top:10px}
  </style>
  <div class="hdr">
    <div class="hdr-brand"><div class="hdr-logo">${logoSvg}</div><div><h1>${filtered ? 'كشف العمليات المالية' : 'التقرير المالي الشامل'}</h1><small>Financial Wallet 8.2 · by Raqamyat رقميات</small></div></div>
    <div style="text-align:left"><div style="font-weight:700">${nowStr}</div><small>العملة: ${state.currency} · ${tx.length} عملية</small></div>
  </div>
  <div class="kpis">
    <div class="kpi"><span>إجمالي الأرصدة الحالية</span><strong>${fmt(total())} ${state.currency}</strong></div>
    <div class="kpi"><span>إيداعات الكشف</span><strong>+${fmt(sumIn)} ${state.currency}</strong></div>
    <div class="kpi out"><span>سحوبات الكشف</span><strong>−${fmt(sumOut)} ${state.currency}</strong></div>
  </div>
  <h2>ملخص الصناديق المالية</h2>
  <table><thead><tr><th>الصندوق</th><th>الرصيد الحالي</th><th>هدف الادخار</th><th>الميزانية الشهرية</th></tr></thead><tbody>${fundsHtml || '<tr><td colspan="4">لا توجد صناديق</td></tr>'}</tbody></table>
  <h2>سجل العمليات (${tx.length})</h2>
  <table><thead><tr><th>التاريخ</th><th>النوع</th><th>الصندوق</th><th>الفئة</th><th>المبلغ</th><th>الملاحظة</th></tr></thead><tbody>${txHtml || '<tr><td colspan="6">لا توجد عمليات</td></tr>'}</tbody></table>
  <div class="ftr">تم إنشاء هذا الكشف محلياً على جهازك بواسطة Financial Wallet 8.2 (Raqamyat) دون اتصال بأي خادم خارجي.</div>
  </html>`;
}
function printReport(filtered) {
  const html = buildStatementHtml(filtered);
  if (nativeAvailable() && typeof WalletAndroid.printReport === 'function') WalletAndroid.printReport(html);
  else { const w = window.open('', '_blank'); if (w) { w.document.write(html); w.document.close(); w.print(); } }
}

// Download, Full Backup, Encrypted Backup & 1-Tap Encrypted Share
function download(content, name, type) {
  const u = URL.createObjectURL(new Blob([content], { type })), a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 2000);
}
function backupData() {
  return {
    format: 'rqamiat-wallet-backup-v5',
    wallet: state,
    recurring: recurringList(),
    debts: debtsList(),
    categories: customCategories(),
    allocPresets: getAllocPresets(),
    fontScale: localStorage.getItem('rqamiat_font_scale') || '1'
  };
}
async function backup() {
  const d = new Date().toISOString().replace(/[:.]/g, '-');
  download(JSON.stringify(backupData(), null, 2), 'financial-wallet-' + d + '.json', 'application/json');
  markBackupDone();
  notify('تم حفظ نسخة احتياطية كاملة ✓');
}
function openEncryptedBackup(shareMode = false) {
  show(shareMode ? 'مشاركة نسخة احتياطية مشفّرة' : 'نسخة احتياطية مشفّرة', `
    <div class="notice">${shareMode ? 'سيتم تشفير بياناتك بـ AES-256-GCM ثم فتح نافذة المشاركة لإرسالها لنفسك (واتساب / تيليجرام / Drive) بأمان تام.' : 'سيتم تشفير بياناتك بكلمة مرور خاصة بالنسخة (AES-256-GCM + PBKDF2).'}</div>
    <div class="field"><label>كلمة مرور النسخة فقط</label><input id="v8BackupPass" type="password" minlength="8" autocomplete="new-password" placeholder="8 أحرف على الأقل"></div>
    <div class="field"><label>تأكيد كلمة المرور</label><input id="v8BackupConfirm" type="password" autocomplete="new-password"></div>
  `, async () => {
    const p = $('v8BackupPass').value;
    if (p.length < 8 || p !== $('v8BackupConfirm').value) return notify('استخدم 8 أحرف على الأقل وتأكد من التطابق');
    $('modalSave').disabled = true;
    try {
      const salt = crypto.getRandomValues(new Uint8Array(16)), key = await derive(p, salt);
      const sealed = await encryptState(backupData(), key, salt);
      const stamp = new Date().toISOString().slice(0, 10);
      const fname = `financial-wallet-encrypted-${stamp}.json`;
      closeModal();
      if (shareMode && nativeAvailable() && typeof WalletAndroid.shareEncrypted === 'function') {
        WalletAndroid.shareEncrypted(sealed, fname);
        markBackupDone();
      } else {
        download(sealed, fname, 'application/json');
        markBackupDone();
        notify('تم حفظ النسخة المشفّرة ✓');
      }
    } catch { notify('تعذر إنشاء النسخة المشفّرة'); }
    finally { $('modalSave').disabled = false; }
  }, shareMode ? '🔒 تشفير ومشاركة' : '🔒 تشفير وحفظ');
}

async function applyRestoredPayload(payload) {
  const wallet = payload.format === 'rqamiat-wallet-backup-v5' ? payload.wallet : payload;
  if (!validWallet(wallet)) throw Error('Invalid wallet');
  if (!confirm('ستستبدل جميع بيانات المحفظة الحالية. هل تريد المتابعة؟')) return;
  const oldState = state;
  wallet.nextId = Math.max(Number(wallet.nextId) || 1, 1, ...wallet.funds.map(f => f.id + 1));
  state = wallet;
  await secureSave();
  if (dirty) { state = oldState; throw Error('save failed'); }
  if (Array.isArray(payload.recurring)) storeRecurring(payload.recurring);
  if (Array.isArray(payload.debts)) storeDebts(payload.debts);
  if (Array.isArray(payload.categories)) saveCustomCategories(payload.categories);
  if (payload.allocPresets && typeof payload.allocPresets === 'object') {
    try { localStorage.setItem(ALLOC_PRESET_KEY, JSON.stringify(payload.allocPresets)); } catch {}
  }
  if (['1','1.12','1.25'].includes(String(payload.fontScale))) changeFontSize(payload.fontScale);
  render();
  notify('تمت استعادة البيانات بنجاح ✓');
}

async function restoreFile(e) {
  const input = e.target, file = input.files?.[0];
  if (!file) return;
  try {
    const raw = await file.text();
    const obj = JSON.parse(raw);
    if (obj.format === 'rqamiat-vault' && obj.version === 3) {
      show('فك تشفير النسخة الاحتياطية', `
        <div class="notice">أدخل كلمة مرور النسخة المشفّرة لفك تشفيرها واستعادتها بأمان.</div>
        <div class="field"><label>كلمة مرور النسخة</label><input id="restorePassInput" type="password" autocomplete="off" placeholder="••••••••"></div>
      `, async () => {
        const pass = $('restorePassInput').value;
        if (!pass) return notify('أدخل كلمة المرور');
        $('modalSave').disabled = true;
        try {
          const decrypted = await decryptState(raw, await derive(pass, un64(obj.salt)));
          closeModal();
          await applyRestoredPayload(decrypted);
        } catch { notify('كلمة المرور غير صحيحة أو الملف تالف'); }
        finally { $('modalSave').disabled = false; }
      }, 'فك التشفير والاستعادة');
      return;
    }
    await applyRestoredPayload(obj);
  } catch { notify('تعذر استعادة النسخة الاحتياطية'); }
  finally { input.value = ''; }
}
