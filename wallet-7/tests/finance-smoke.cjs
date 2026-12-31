const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
try{
const page=await browser.newPage({viewport:{width:390,height:844}});
const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
await page.goto('file://'+path.resolve(__dirname,'../app/src/main/assets/htmlapp/root/index.html'));
await page.evaluate(()=>{state={version:2,funds:[{id:1,name:'الادخار',balance:10000,goal:50000},{id:2,name:'الطوارئ',balance:20000,goal:0},{id:3,name:'النفقات',balance:30000,goal:0},{id:4,name:'السفر',balance:40000,goal:0}],tx:[],bank:100000,currency:'AED',nextId:5};save();});
assert.equal(await page.locator('#homeFunds .fund-card').count(),4);
assert.equal(await page.locator('#homeFunds .reorder-mini').count(),0);
assert.equal(await page.locator('#home #v7Recon').count(),0);
assert.equal(await page.locator('#home button[onclick="openAllocation()"]').count(),0);
assert.equal(await page.locator('#home button[onclick="go(\'recurring\')"]').count(),0);
assert.equal(await page.locator('#funds button[onclick="openAllocation()"]').count(),1);
assert.equal(await page.locator('#settings #v7Recon').count(),1);

assert.match(await page.locator('#v7ReconStatus').textContent(),/متطابقة/);
await page.evaluate(()=>openAllocation());
await page.locator('#splitTotal').fill('100');
await page.locator('#split-1').fill('40');await page.locator('#split-2').fill('60');
await page.locator('#modalSave').click();
assert.equal(await page.evaluate(()=>total()),110000);
assert.equal(await page.evaluate(()=>state.tx.length),2);
await page.evaluate(()=>openAllocation());
await page.locator('#splitTotal').fill('20');await page.locator('#split-1').fill('10');await page.locator('#modalSave').click();
assert.equal(await page.evaluate(()=>total()),110000);await page.evaluate(()=>closeModal());
await page.evaluate(()=>{go('funds');openFund(1)});
await page.locator('#fBudget').fill('80');await page.locator('#modalSave').click();
assert.equal(await page.evaluate(()=>fund(1).budget),8000);
await page.evaluate(()=>openTx('withdraw',1));await page.locator('#tAmount').fill('25');await page.locator('#modalSave').click();
assert.equal(await page.evaluate(()=>monthlySpent(1)),2500);
const balance=await page.evaluate(()=>total());
await page.evaluate(()=>cancelTx(state.tx.at(-1).id));assert.equal(await page.evaluate(()=>total()),balance+2500);
await page.evaluate(()=>undoOperation());assert.equal(await page.evaluate(()=>total()),balance);
await page.evaluate(()=>{go('settings');toggleTheme();togglePrivate()});
assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
assert.match(await page.locator('html').getAttribute('class'),/v7-private/);
await page.reload();assert.equal(await page.evaluate(()=>total()),balance);
assert.equal(await page.evaluate(()=>fund(1).budget),8000);
assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
const backup=await page.evaluate(()=>backupData());
await page.evaluate(()=>{state.funds=[];state.tx=[];save();go('settings')});
await page.locator('#restore').setInputFiles({name:'wallet-v6.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
await page.waitForFunction(()=>state.funds.length===4);
assert.equal(await page.evaluate(()=>total()),balance);

// 8.0 enhancements: stable ledger, filters, duplicate and metadata.
await page.evaluate(()=>{go('funds');openFund(1)});
await page.locator('#v8FundColor').selectOption('#336b9b');
await page.locator('#v8FundIcon').selectOption('shield');
await page.locator('#v8Low').fill('500');
await page.locator('#modalSave').click();
assert.equal(await page.evaluate(()=>fund(1).color),'#336b9b');
assert.equal(await page.locator('#v8FundAlerts .v8-warning').count(),1);
await page.evaluate(()=>reorderFund(1,3));
assert.equal(await page.evaluate(()=>state.funds[2].id),1);
await page.evaluate(()=>openTx('withdraw',1));await page.locator('#tAmount').fill('10');
await page.locator('#v8Category').selectOption('طعام');await page.locator('#v8Favorite').check();
await page.locator('#modalSave').click();
assert.equal(await page.evaluate(()=>state.tx.at(-1).category),'طعام');
assert.equal(await page.evaluate(()=>state.tx.at(-1).favorite),true);
const newBalance=await page.evaluate(()=>total());
await page.evaluate(()=>go('history'));
await page.locator('#filterToggleBtn').click();
await page.locator('#txFund').selectOption('1');await page.locator('#txCategory').selectOption('طعام');
assert.equal(await page.locator('#historyRows .txrow').count(),1);
await page.evaluate(()=>repeatTx(state.tx.at(-1).id));
assert.equal(await page.locator('#tAmount').inputValue(),'10.00');
await page.evaluate(()=>closeModal());
await page.reload();
assert.equal(await page.evaluate(()=>total()),newBalance);
assert.equal(await page.evaluate(()=>fund(1).color),'#336b9b');
assert.equal(await page.locator('.bottom button').count(),4);
assert.deepEqual(await page.locator('.bottom button').evaluateAll(buttons=>buttons.map(b=>b.dataset.page)),['home','funds','history','reports']);
assert.equal(await page.locator('.bottom [data-page=settings]').count(),0);
await page.locator('.head button[aria-label="الإعدادات"]').click();
assert.equal(await page.locator('#settings').evaluate(el=>el.classList.contains('active')),true);
assert.equal(await page.locator('#autoUpdateToggle').count(),1);
assert.equal(await page.locator('#home .v8-grip').count(),0);
assert.equal(await page.evaluate(()=>{const data=workbookXlsx([['المبلغ'],[12.5]]);return new DataView(data.buffer).getUint32(0,true)===0x04034b50}),true);
assert.equal(await page.evaluate(()=>{return csvSafe('=1+1').startsWith("\"'")}),true);
const encrypted=await page.evaluate(async()=>{const salt=crypto.getRandomValues(new Uint8Array(16));const key=await derive('fictional-test-only',salt);const raw=await encryptState(backupData(),key,salt);const open=await decryptState(raw,key);return {count:open.wallet.funds.length,total:open.wallet.funds.reduce((s,f)=>s+f.balance,0),raw}});
assert.equal(encrypted.count,4);assert.equal(encrypted.total,newBalance);
assert.equal(encrypted.raw.includes('الادخار'),false);

// Mock Android bridge: vault migration + encrypted share + quick action + receiptStats
const nativePage=await browser.newPage({viewport:{width:390,height:844}});
await nativePage.addInitScript(({seed})=>{
 const store={};window.sharedFiles=[];
 window.WalletAndroid={
   vaultRead:k=>store[k]??'!ABSENT',
   vaultWrite:(k,v)=>{store[k]=v;return true},
   shareEncrypted:(c,f)=>{window.sharedFiles.push({f,len:c.length});return true},
   receiptStats:()=>JSON.stringify({count:1,bytes:2048}),
   status:()=>{},snapshot:()=>{}
 };
 window.mockVault=store;localStorage.setItem('rqamiat_wallet_local_v4',JSON.stringify(seed));
},{seed:backup.wallet});
await nativePage.goto('file://'+path.resolve(__dirname,'../app/src/main/assets/htmlapp/root/index.html'));
assert.equal(await nativePage.evaluate(()=>total()),balance);
assert.equal(await nativePage.evaluate(()=>localStorage.getItem('rqamiat_wallet_local_v4')),null);
assert.equal(await nativePage.evaluate(()=>JSON.parse(mockVault.rqamiat_wallet_local_v4).funds.length),4);
await nativePage.evaluate(()=>window.openQuickAction('deposit'));
assert.equal(await nativePage.locator('#modal.show').count(),1);
assert.equal(await nativePage.locator('#tType').inputValue(),'deposit');
await nativePage.evaluate(()=>closeModal());
await nativePage.close();

// 8.1.0 enhancements: Dark Mode contrast, Android Back handler, 2-sheet XLSX
await page.evaluate(() => { go('home'); if (document.documentElement.dataset.theme !== 'dark') toggleTheme(); });
const darkBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
assert.notEqual(darkBg, 'rgb(243, 248, 250)');
const darkFundAmountColor = await page.evaluate(() => getComputedStyle(document.querySelector('#homeFunds .amount')).color);
assert.notEqual(darkFundAmountColor, 'rgb(19, 44, 40)');
await page.evaluate(() => { go('settings'); });
assert.equal(await page.evaluate(() => window.handleAndroidBack()), true);
assert.equal(await page.locator('#home').evaluate(el => el.classList.contains('active')), true);
assert.equal(await page.evaluate(() => window.handleAndroidBack()), false);
assert.equal(await page.evaluate(() => { const data = workbookXlsx([['المبلغ'],[12.5]],[['الصندوق','الرصيد'],['الادخار',100]]); return new DataView(data.buffer).getUint32(0, true) === 0x04034b50 && data.length > 2000; }), true);

// 8.2.0 enhancements: Burn-Rate forecast, Savings Rate + Report filters, Debts + Settlement, Custom Categories, Receipts Gallery, 14-day backup reminder & Branded PDF
await page.evaluate(() => go('funds'));
assert.equal(await page.locator('#allFunds .burn-pill').count() >= 1, true);

await page.evaluate(() => go('reports'));
assert.match(await page.locator('#savingsRateCard').textContent(), /%/);
await page.locator('#repPeriod').selectOption('month');
await page.locator('#repFund').selectOption('1');
assert.match(await page.locator('#repIn').textContent(), /40\.00/);

// Debts & Loans + Settlement
await page.evaluate(() => { go('debts'); openDebtModal(); });
await page.locator('#dPerson').fill('خالد');
await page.locator('#dAmount').fill('150');
await page.locator('#modalSave').click();
assert.equal(await page.evaluate(() => debtsList().length), 1);
assert.match(await page.locator('#debtsLentTotal').textContent(), /150\.00/);
await page.evaluate(() => settleDebt(debtsList()[0].id));
assert.equal(await page.evaluate(() => debtsList()[0].settled), true);
assert.equal(await page.locator('#tAmount').inputValue(), '150.00');
await page.evaluate(() => closeModal());

// Custom Categories
await page.evaluate(() => openCategoriesManager());
await page.locator('#newCatInput').fill('اشتراكات');
await page.locator('#modalBody button:has-text("إضافة")').click();
assert.equal(await page.evaluate(() => allCategories().includes('اشتراكات')), true);
await page.evaluate(() => closeModal());

// Receipts Gallery & Remove Receipt Only
await page.evaluate(() => {
  state.tx[0].receipt = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==';
  save();
  go('receipts');
});
assert.equal(await page.locator('#receiptsGrid .receipt-tile').count(), 1);
await page.evaluate(() => removeReceiptOnly(state.tx[0].id));
assert.equal(await page.evaluate(() => state.tx[0].receipt), null);
assert.equal(await page.locator('#receiptsGrid .receipt-tile').count(), 0);

// 14-day backup reminder
await page.evaluate(() => { setPreference('lastBackupAt', Date.now() - 16 * 86400000); updateBackupReminderUI(); });
assert.equal(await page.locator('#backupDot').evaluate(el => el.classList.contains('hide')), false);
assert.equal(await page.locator('#backupReminderBox').evaluate(el => el.classList.contains('hide')), false);
await page.evaluate(() => markBackupDone());
assert.equal(await page.locator('#backupDot').evaluate(el => el.classList.contains('hide')), true);

// Branded PDF statement HTML check
const pdfHtml = await page.evaluate(() => buildStatementHtml(false));
assert.match(pdfHtml, /Financial Wallet 8\.2/);
assert.match(pdfHtml, /ملخص الصناديق المالية/);

assert.deepEqual(errors, []);
console.log('PASS: v6/v7/v8.1/v8.2 full suite — Modular bundle, App Shortcuts, Burn-Rate, Savings Rate, Debts, Custom Categories, Receipts Gallery, 14-day Reminder, Branded PDF & Native Vault');
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
