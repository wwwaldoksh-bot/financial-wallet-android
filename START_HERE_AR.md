# Financial Wallet 4.0 — إنشاء APK عبر GitHub Actions

1. افتح https://github.com/new وأنشئ مستودعاً **Private** باسم financial-wallet-android.
2. من المستودع اختر **Add file → Upload files** وارفع **محتويات هذا المجلد** (بما فيها `.github/workflows/android-apk.yml`) وليس ملف ZIP نفسه. قد لا تظهر المجلدات المخفية عند رفعها من مدير الملفات؛ في هذه الحالة استخدم GitHub Codespaces أو Git لرفع المشروع كاملاً.
3. افتح **Actions → Build Android APK → Run workflow**، أو انتظر البناء الذي يبدأ عند رفع الملفات إلى الفرع `main`.
4. بعد نجاح البناء افتح تشغيل المهمة ثم **Artifacts → Financial-Wallet-4-debug-APK**.
5. فك ضغط ملف artifact وثبّت `app-debug.apk` على هاتفك.

## مهم
- APK الناتج **Debug للتجربة فقط**، وليس إصدار Google Play النهائي.
- لم يتم اختبار نجاح البناء أو البصمة على جهاز Android فعلي.
- بصمة الإصدار الحالي تكامل أولي؛ ليست حماية تشفير معتمدة على Keystore ومصادقة بيومترية لكل عملية فك تشفير.
- لا تحذف التطبيق القديم ولا تنقل بيانات حقيقية قبل اختبار النسخ الاحتياطي والاستعادة.
- لأن التوقيع مختلف قد لا يُثبت هذا الإصدار كتحديث مباشر فوق تطبيق WebIntoApp.
