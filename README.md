# Financial Wallet — Raqamyat (رقميات)

تطبيق إدارة مالية شخصية لنظام **Android** يعمل محلياً بالكامل (**Offline-First**) بتشفير **Android Keystore + AES-256-GCM** دون أي خوادم خارجية.

## هيكل المستودع
- [`wallet-7/`](wallet-7/) — **الإصدار النشط (Financial Wallet 8.2.0 · `versionCode 80200`)**:
  - `wallet-7/web-src/` — الشيفرة المصدرية المعيارية للواجهة (`template.html`, `styles.css`, `core.js`, `export.js`, `app.js`).
  - `wallet-7/scripts/build-web.mjs` — سكريبت التجميع الصفري (بدون اعتماديات) لتوليد `index.html` وفحص تطابقه (`--check`).
  - `wallet-7/app/` — مشروع Android الأصلي (Java / Gradle / Biometric / Keystore / App Shortcuts / FileProvider).
  - `wallet-7/tests/finance-smoke.cjs` — اختبارات Playwright الشاملة للمحاسبة والتشفير والنسخ الاحتياطي والواجهات.
- [`legacy/`](legacy/) — أرشيف الإصدارات التاريخية (`v4-capacitor` و `wallet-6`) محفوظة للرجوع التاريخي فقط.

## التطوير والبناء المحلي
```bash
cd wallet-7
# 1. إعادة تجميع الواجهة بعد تعديل web-src/
node scripts/build-web.mjs

# 2. التحقق من التطابق
node scripts/build-web.mjs --check

# 3. بناء نسخة Android
gradle :app:assembleDebug :app:assembleRelease :app:lintRelease
```

## الإصدارات والتحديثات التلقائية
يتم بناء التطبيق وفحصه آلياً عبر GitHub Actions ([`.github/workflows/wallet-7-apk.yml`](.github/workflows/wallet-7-apk.yml)). عند ضبط أسرار التوقيع (`WALLET_KEYSTORE_B64` و `WALLET_KEYSTORE_PASSWORD`)، يتم توقيع النسخة الرسمية ونشرها تلقائياً في **GitHub Releases** لتعمل ميزة التحديث الموثّق داخل التطبيق.
