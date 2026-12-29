# Police Records — Offline Android App

An offline Android app for keeping **FIR records** and **Police File / Misaal (مثل) records**.
It works in **English and Urdu**. Tap the language button at the top of any screen to switch.

- Works fully offline. The internet is used only for the optional **Improve with Online OCR**, which sends one scanned page to
  **your own server** after the user agrees (see `ocr-server/README.md`).
- Data is kept in a local **SQLite** database in the app's private storage.
- The app only stores the records you type in. It does not investigate anything, make legal decisions, or upload data by itself.

Developed by HussainDevelopersCompany.

---

## 1. Install the APK on a phone

The APK files are in `~/Desktop/PoliceRecords-APK/`:

| File | Use |
|---|---|
| `PoliceRecords-v1.2-release.apk` | **Install this one** on police phones |
| `PoliceRecords-v1.2-PlayStore.aab` | Upload this one to Google Play (see `PLAY-STORE-GUIDE.md`) |

Steps:
1. Copy the release APK to the phone (USB cable, WhatsApp "Message yourself", Google Drive, etc.).
2. On the phone, open the file from **Files → Downloads** (or tap it in WhatsApp).
3. If Android says *"For your security, your phone is not allowed to install unknown apps from this source"*,
   tap **Settings**, turn on **Allow from this source**, then go back and tap **Install**.
4. If Google Play Protect shows a warning, tap **More details → Install anyway**. This happens with any app that doesn't come from the Play Store.
5. Open **Police Records** from the app drawer.

Requirements: Android 7.0 or newer.

### Updating to a new version
Install the new release APK over the old one. **Do not uninstall first**: uninstalling deletes all records on the phone.
Make a backup (section 4) before every update, just in case.

> ⚠️ **Keep the `signing/` folder safe** (it holds `police-records-release.jks` and its password).
> Every future update must be signed with this same key. Without it, Android will refuse the update and
> the app would have to be uninstalled (losing data unless restored from a backup). Keep a copy on a USB stick.

---

## 2. Using the app

**Home screen:** two big options (FIR Record, Misaal Record), summary counts taken from the database,
**Backup & Restore**, and **Settings**.

**FIR Record**
- *Enter Record*: Name of Police Station (نام تھانہ), FIR No., date, complainant (مدعی), as many accused (ملزم) as you need, investigation status,
  arrest status, police and judicial remand, Section 173 report (Khana 2 / Khana 3 / Ikhraj), Arrest Pending stages
  (Warrant, Ishtiharat, 512 Challan, Munshi), Road Baraye Front Desk, Prosecution Branch, and Final Road Status (Pending / Wapis).
- You can save at **any stage**. Only an FIR No. or a complainant name is needed.
- *Check Record*: search by FIR No., complainant, accused, or date range, and filter by investigation, arrest, or road status.
  Each result has **View / Edit / Print**. **Export CSV** saves the current results to a spreadsheet file.

**Misaal Record**
- Name of Police Station (نام تھانہ), Misaal No., Muqadma No., date, subject, and remarks, plus four independent statuses:
  Tafteeshi Ke Pass, Afsaran-e-Bala Ke Pass, Adalat Mein, and Prosecution Branch Mein. Each status has its own date and remarks.
- Search by Misaal No., Muqadma No., Police Station, date, or any of the four statuses.

**Dates:** type them as DD-MM-YYYY (the dashes are added for you), or tap the calendar button.
The app never fills in today's date by itself.

**Print / PDF:** opens Android's print screen. Pick a printer, or choose **Save as PDF**. This works offline.

---

## 3. Settings
- **Language:** English or اردو.
- **PIN lock:** optional (the home screen reminds you until one is set), 4–8 digits. The app asks for the PIN when it opens,
  after it has been in the background for more than a minute, and when you tap the 🔒 button on the home screen.
  The PIN is stored only as a salted PBKDF2 hash (150,000 rounds). After 5 wrong PINs the app makes you wait
  30 seconds, then longer after each further wrong PIN (up to 15 minutes). Changing or removing the PIN needs the current PIN.
- **Screen protection:** screenshots and screen recording are allowed for now. To block them for everyone, set `ALLOW_SCREEN_CAPTURE = false`
  in `MainActivity.java` and rebuild.
- *If the PIN is forgotten, the only way back in is to reinstall the app and restore a backup.*
- **Online OCR server:** connect or disconnect your own Urdu reading server with a one-time code.
- **Demo records:** adds sample records marked `DEMO-…` so you can try the app, and removes them again.

---

## 4. Backup and restore (important)

**Create a backup:** Home → Backup & Restore → **Create Backup** → choose a folder (Downloads, SD card, Google Drive…) → Save.
The file is named `police_records_backup_YYYYMMDD_HHMMSS.db`. Every backup gets a new name, so older backups are never overwritten.
The screen shows when and where the last backup was saved.

**Automatic backups:** each day, the first time the app opens, it saves a copy inside the app and keeps the last 7.
These copies protect against mistakes, but they are **deleted if the app is uninstalled**. Make manual backups to another place regularly.

**Restore:** Backup & Restore → **Choose Backup File** → pick a `.db` file. The app then:
1. checks that the file is a valid Police Records database,
2. shows how many records are in the backup and how many are on the phone now, and asks you to confirm,
3. saves a safety copy of the current records (listed under automatic backups as `police_records_before_restore_…`),
4. replaces the database, reopens it, and checks that the record counts match.

**Moving records to another phone:** make a backup on the old phone, copy the file to the new phone, and restore it there.
Phones do **not** sync with each other. Each phone has its own separate database.

---

## 5. For developers

**Stack:** React 18 + Vite + Tailwind CSS 3, Capacitor 8, `@capacitor-community/sqlite` 8.1, and a small native
plugin (`PoliceNativePlugin.java`) for the Android file picker, database file copy, and printing.

```
src/
  i18n.jsx              English + Urdu text (every label)
  db/schema.js          database schema + versioned migrations
  db/database.js        connection, migrations, transactions
  db/firRepo.js         FIR save/load/search/delete, dashboard counts
  db/misaalRepo.js      Misaal save/load/search/delete
  db/settingsRepo.js    PIN, demo data
  screens/              Home, FirForm, FirSearch, FirView, Misaal*, Backup, Settings
  print/templates.js    printable sheets, PDF + CSV
  ocr/                  image clean-up, offline reader (Tesseract), online client, field finder, review rules
  native/policeNative.js  JS bridge to the native plugin
ocr-server/             the self-hosted Urdu OCR server (Python) and its installation guide
tests/                  run with: node --test tests/*.test.mjs
native/                 master copies of the Java files (also in android/app/src/main/java/…)
android/                Android Studio / Gradle project
signing/                release key — DO NOT LOSE, DO NOT SHARE
```

**Database:** `police_records`. On the phone it is stored at
`/data/data/pk.policerecords.app/databases/police_recordsSQLite.db` (the SQLite plugin adds the `SQLite.db` ending).
Tables: `fir_records`, `fir_accused`, `fir_complainants` (extra complainants), `fir_workflow`, `misaal_records`,
`misaal_movements`, `app_settings`. Foreign keys are on, related rows are saved in a single transaction,
every query is parameterized, and the most-searched columns are indexed. See `src/db/schema.js`.

**Changing the database structure later:** add a new entry to `MIGRATIONS` in `src/db/schema.js` with the next
version number. Never edit an old entry. Existing records are kept, and older backup files are upgraded automatically when restored.

**Encryption:** the database is not encrypted. It sits in private app storage that other apps can't read, and Android
cloud backup is turned off. A plain file also means backups can be checked and restored on any phone. If encryption is
needed later, the SQLite plugin supports SQLCipher, but the backup and restore code would have to handle the key.

**Build** (needs Node 18+, JDK 21, Android SDK):
```bash
npm install
npm run build && npx cap sync android
cd android
export JAVA_HOME=~/.jdks/jdk-21.0.12.1+1/Contents/Home ANDROID_HOME=~/Library/Android/sdk
./gradlew assembleDebug assembleRelease
# APKs: android/app/build/outputs/apk/{debug,release}/
```
Before each new release, raise `versionCode` (and `versionName`) in `android/app/build.gradle`.

**Browser preview (development only):** `npm run dev`, then open http://localhost:5173. This uses an in-browser SQLite (jeep-sqlite).
Backup and restore only work in the Android app.
