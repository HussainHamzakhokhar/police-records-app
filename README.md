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

### Updating to version 2.0
**Which version is on the phone now?** Look in Settings → About.

| Now installed | What to do | Records |
|---|---|---|
| 1.1 / 1.2 **release** APK | Install the 2.0 release APK over it. **Do not uninstall.** | Kept and upgraded on first start |
| **1.3 debug** (or any debug APK) | It was signed with a different key, so Android refuses to install over it. In 1.3: **Backup & Restore → Create Backup** and save the file to Downloads or Drive. Check that the file is there. Then uninstall 1.3, install 2.0, create the Admin account, and use **Backup & Restore → Choose Backup File**. | **Lost without that backup file** |

On first start, 2.0 asks for an **Admin** name and PIN (and the old app PIN if there was one). If the only Admin forgets the PIN,
it cannot be recovered, so keep a password-protected backup and consider adding a second Admin.

> ⚠️ **Keep the `signing/` folder safe** (it holds `police-records-release.jks` and its password).
> Every future update must be signed with this same key. Without it, Android will refuse the update and
> the app would have to be uninstalled (losing data unless restored from a backup). Keep a copy on a USB stick.

---

## 2. Using the app

**Dashboard:** totals, pending investigations, remand counts, production dates that are close or have passed, recent FIRs and
court entries, and quick actions. Tap a number to open that list. The bottom bar opens FIR, Misaal, Accused, Reports and Settings.

**Court and remand** (inside each FIR and Misaal record)
- Every accused has their own history: physical remand, judicial remand, discharge, and court hearing. One order can be
  saved for several accused at once, with a photo of the order.
- Status and the next production date come from the newest entry that has not been cancelled. **Discharge is not an acquittal and does not close the FIR.**
- Entries are never deleted. A correction keeps the old values in the change history. A cancelled entry (Admin, with a reason) stays visible.
- A Misaal shows the history of the FIR with the same Muqadma number. If that FIR is not on the phone, accused can be named in the Misaal itself.
- The single remand entry of older versions is still shown and printed where it was used.

**Accused:** all accused with remand status and due dates, with search and filters.

**Reports:** court entries, accused and remand status, production dates, and investigation status, as PDF (Admin: also CSV).

**FIR Record**
- *Enter Record*: Name of Police Station (نام تھانہ), FIR No., date, complainant (مدعی), as many accused (ملزم) as you need, investigation status,
  arrest status, Section 173 report (Khana 2 / Khana 3 / Ikhraj), Arrest Pending stages
  (Warrant, Ishtiharat, 512 Challan, Munshi), Road Baraye Front Desk, Prosecution Branch, and Final Road Status (Pending / Wapis).
- You can save at **any stage**. Only an FIR No. or a complainant name is needed.
- *Check Record*: search by FIR No., complainant, accused, or date range, and filter by investigation, arrest, or road status.
  Each result has **View / Edit / Print**. **Export CSV** saves the current results to a spreadsheet file.

**Misaal Record**
- Name of Police Station (نام تھانہ), Misaal No., Muqadma No., date, subject, and remarks, plus four independent statuses:
  Tafteeshi Ke Pass, Afsaran-e-Bala Ke Pass, Adalat Mein, and Prosecution Branch Mein. Each status has its own date and remarks.
- Search by Misaal No., Muqadma No., Police Station, date, or any of the four statuses.

**Dates:** type DD-MM-YYYY (dashes are added for you), or any short form: `5-1`, `5/1/26`, `050126`. Urdu digits work too.
If the year is left out, the closest matching date is used. The full date with its weekday is shown underneath, so you can check it.
There are also **Today** / **Yesterday** buttons (+1, +7, +14 days for the next production date) and a calendar.
The app never fills in a date by itself.

**Checks before saving:** the app lists unusual values, such as a CNIC without 13 digits, an incomplete phone number, an occurrence date
after the FIR date, the same accused twice, or physical remand of more than 15 days in total. You can go back and fix them, or save as it is.

**Print / PDF:** opens Android's print screen. Pick a printer, or choose **Save as PDF**. This works offline.

---

## 3. Settings
- **Language:** English or اردو.
- **Users:** the Admin adds people, sets new PINs, and disables accounts.

  | | User | Admin |
  |---|---|---|
  | Add and edit records and court orders, scan, search, PDF, print | ✓ | ✓ |
  | Delete a record, cancel a court entry | | ✓ |
  | CSV export, backup, restore | | ✓ |
  | Users, screenshots setting, OCR server, demo records, full change history | | ✓ |
- **Sign-in:** the app locks after more than a minute in the background. A half-filled form is still there when the same person signs in again.
  After 5 wrong PINs it makes you wait 30 seconds, then longer (up to 15 minutes). PINs are stored only as salted PBKDF2 hashes.
- **Screenshots and screen recording:** blocked for everyone. The Admin can allow them for Admins only or for everyone.
- These rules protect the app's screens. They cannot stop someone photographing the phone, or a person with full control of a rooted phone.
- **Online OCR server:** connect or disconnect your own Urdu reading server with a one-time code.
- **Demo records:** adds sample records marked `DEMO-…` so you can try the app, and removes them again.

---

## 4. Backup and restore (important)

**Create a backup:** Home → Backup & Restore → **Create Backup** → choose a folder (Downloads, SD card, Google Drive…) → Save.
You choose a password of 8 or more characters, and the file (`police_records_backup_….prb`) is encrypted with it (AES-256). **If the password is lost, nobody can open the file.**
The screen shows when and where the last backup was saved.

**Automatic backups:** each day, the first time the app opens, it saves a copy inside the app and keeps the last 7.
These copies protect against mistakes, but they are **deleted if the app is uninstalled**. Make manual backups to another place regularly.

**Restore:** Backup & Restore → **Choose Backup File** → pick a `.prb` file and enter its password, or pick a `.db` file made by version 1. The app then:
1. checks that the file is a valid Police Records database,
2. shows how many records are in the backup and how many are on the phone now, and asks you to confirm,
3. saves a safety copy of the current records (listed under automatic backups as `police_records_before_restore_…`),
4. replaces the database, reopens it, and checks that the record counts match,
5. signs out. The backup brings its own user accounts, and the Admin who restored it can still sign in with the same PIN.

**Moving records to another phone:** make a backup on the old phone, copy the file to the new phone, and restore it there.
Phones do **not** sync with each other. Each phone has its own separate database.

---

## 5. For developers

**Want to change something or add a feature? Start with [DEVELOPMENT.md](DEVELOPMENT.md).**

**Stack:** React 18 + Vite + Tailwind CSS 3, Capacitor 8, `@capacitor-community/sqlite` 8.1, and a small native
plugin (`PoliceNativePlugin.java`) for the Android file picker, database file copy, and printing.

```
src/
  i18n.jsx              English + Urdu text (every label)
  db/schema.js          database schema + versioned migrations
  db/database.js        connection, migrations, transactions
  db/firRepo.js         FIR save/load/search/delete, dashboard counts
  db/misaalRepo.js      Misaal save/load/search/delete
  db/courtRepo.js       court orders, remand history, attachments
  db/usersRepo.js       accounts, sign-in, capture setting
  db/audit.js           change history
  db/settingsRepo.js    settings, demo data
  court/status.js       works out remand status and due dates
  screens/              SignIn, Home, Fir*, Misaal*, Accused, Reports, Scan, Backup, Settings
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
Main tables: `fir_records`, `fir_accused`, `fir_complainants` (extra complainants), `fir_workflow`, `misaal_records`,
`misaal_movements`, `app_settings`, `users`, `misaal_accused`, `court_proceedings`, `court_attachments`, `audit_log`. Foreign keys are on, related rows are saved in a single transaction,
every query is parameterized, and the most-searched columns are indexed. See `src/db/schema.js`.

**Changing the database structure later:** add a new entry to `MIGRATIONS` in `src/db/schema.js` with the next
version number. Never edit an old entry. Existing records are kept, and older backup files are upgraded automatically when restored.

**Encryption:** backup files are encrypted. The working database and the automatic daily copies inside the app are not; they sit in private
app storage that other apps can't read, and Android cloud backup is turned off. Use a phone with a screen lock, which encrypts the phone's storage.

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
