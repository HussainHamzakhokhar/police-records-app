# Police Records App — Project Notes

_Last updated: 29 December 2026 · Current version: **2.0** (versionCode 6), branch `upgrade-v2`_
_Developed by HussainDevelopersCompany_

## What this is
An offline Android app for police record keeping, in English and Urdu.
- **FIR Record:** enter and check FIRs with the full investigation workflow.
- **Police File / Misaal Record (مثل ریکارڈ):** enter and check file movement records.
- All data stays in a SQLite database on the phone. The app has no internet permission.

## Where everything is
| What | Location |
|---|---|
| APK to install on phones | `~/Desktop/PoliceRecords-APK/PoliceRecords-v2.1-release.apk` |
| Play Store upload file | `~/Desktop/PoliceRecords-APK/PoliceRecords-v2.1-PlayStore.aab` |
| Play Store guide, listing text, privacy policy | `PLAY-STORE-GUIDE.md`, `PRIVACY-POLICY.md` |
| Source code | `~/Desktop/police-records-app/` |
| Full guide (install, use, backup, build) | `~/Desktop/police-records-app/README.md` |
| Database schema | `~/Desktop/police-records-app/database/schema.sql` |
| **Release signing key — keep safe!** | `~/Desktop/police-records-app/signing/` |

> ⚠️ Copy the `signing/` folder to a USB stick. Every future update must be signed with this key.
> Without it, phones cannot update the app, and reinstalling it deletes the records.

## Features done
- Home screen: FIR and Misaal cards, 6 summary counts from the database, Backup & Restore, Settings
- **English / اردو** switch at the top of every screen (Urdu is shown right-to-left in Nastaliq font)
- "HussainDevelopersCompany" in small text at the bottom of the home screen
- **FIR:** FIR No. and date, complainant plus extra complainants, multiple accused,
  Investigation Under Process / Completed, Arrested / Not Arrested, Police and Judicial Remand,
  Section 173 (Khana 2 / Khana 3 / Ikhraj), Arrest Pending stages (Warrant, Ishtiharat, 512, Munshi),
  Road Baraye Front Desk, Prosecution Branch, Road Pending / Road Wapis
- **Misaal:** Misaal No., Muqadma No., date, subject, remarks, plus four locations
  (Tafteeshi / Afsaran-e-Bala / Adalat / Prosecution), each with its own date and remarks
- A record can be saved at any stage. After saving, the app shows the internal record no. with View, Enter Another, and Dashboard buttons
- Check Record: search and filters, then View / Edit / Print-PDF / Delete, plus CSV export
- Dates can be typed as DD-MM-YYYY or picked from a calendar. Today's date is never filled in automatically
- Backup through the Android file picker, a daily automatic copy (last 7 kept), and restore that checks the file and saves a safety copy first
- Optional PIN lock and DEMO records (in Settings)

## Changes in v1.1 (requested 5 Dec 2026)
1. **Check Record starts empty.** Records only show after tapping Search or choosing a filter. Reset clears the list.
2. **Misaal: only ONE of the four options can be ticked.** Ticking one unticks the others. Dates already typed under the other options are kept.

## Changes in v1.2 (requested 5 Dec 2026)
1. **Name of Police Station (نام تھانہ)** on both FIR and Misaal records: entry form (first field), view, print/PDF,
   CSV export, result cards, and a new "Police Station" search button. New records start with the station used last time.
   Database migration 2 adds the column; old records are kept (their station is blank until edited).
2. **Security:** screenshots/screen recording blocked and app hidden in recent apps (FLAG_SECURE); PIN hashed with
   PBKDF2 (old PINs upgrade automatically on next unlock); wait after 5 wrong PINs (30 s doubling, max 15 min, survives
   restarting the app); current PIN needed to change/remove PIN; 🔒 Lock-now button and "set a PIN" reminder on home.
3. Tested in Chrome: 20 automated checks (station save/search/view in FIR and Misaal, prefill, Urdu label, PIN rules).

## Changes in v2.0 (requested December 2026)
1. The v1.3 features were rebuilt from the v1.3 APK, because their source had been lost: Dafa, scanning, and PDF sharing.
2. **Court and remand** inside FIR and Misaal: separate history for each accused, corrections and cancellations kept, photo of the order.
3. **Admin/User accounts.** Screenshots and recording are blocked for everyone; only an Admin can allow them. Change history.
4. New dashboard, navigation, Accused list, Reports, search by court and remand type.
5. Password-encrypted backup files. Old `.db` backups can still be restored.
6. Full-form FIR scanning on the phone. Printed numbers read best; Urdu Nastaliq reads poorly and usually has to be typed.
   A better reader on an own server (Waraq) was built and measured, then removed: the owner decided the app stays offline (29 Dec 2026).
   It is in the git history, commit "OCR server: straighten tilted pages".
7. Database migrations 3 to 5 only add columns and tables; no old value is changed.

## Testing status
- Automated: `node --test tests/*.test.mjs` (data rules and upgrades from old databases) and browser checks of every main screen.
- See the table at the end of this file for what has and has not been tested on Android.

## Differences from the original prompt
- The database file on the phone is named `police_recordsSQLite.db` (the SQLite plugin adds that ending)
- Arrest Pending stages appear automatically when "Accused Not Arrested" is selected
- The working database is not encrypted (private app storage, Google cloud backup off). Backup files are encrypted
- "Pending Roads" counts only FIRs marked Road Pending. "Files with Prosecution Branch" counts Misaal files only
- If a half-filled entry form is open and you open a record from Check Record, the form is cleared

## How to make a new version
1. Change the code in `src/`
2. In `android/app/build.gradle`, raise `versionCode` (e.g. 7 → 8) and `versionName` (e.g. "2.2")
3. Build:
   ```bash
   cd ~/Desktop/police-records-app
   npm run build && npx cap sync android
   cd android
   export JAVA_HOME=~/.jdks/jdk-21.0.12.1+1/Contents/Home ANDROID_HOME=~/Library/Android/sdk
   ./gradlew assembleRelease bundleRelease
   ```
4. The new APK is created at `android/app/build/outputs/apk/release/app-release.apk`
   and the Play Store bundle at `android/app/build/outputs/bundle/release/app-release.aab`
5. Install it over the old app. **Never uninstall first**, because that deletes the records

## What was tested on Android (29 December 2026)
Tested on a virtual Android 14 phone with made-up records. **No real phone has been tested yet.**

| Check | Result |
|---|---|
| v1.2 release updated to 2.0 release, old record kept | Pass |
| v1.3 debug backup restored into 2.0 | Pass |
| Admin set-up, sign-in, auto-lock, half-filled form kept | Pass |
| Screenshots blocked at start; Admin setting changes it | Pass |
| Court order saved, still there after the app is closed | Pass |
| Encrypted backup: saved, unreadable, wrong password refused, restored | Pass |
| FIR PDF | Pass |
| Scan from the gallery with the internet off | Works (42 seconds). Read only the FIR number and a phone number |
| Camera, sharing to other apps, printing on paper, Android 7 to 13, small phones | Not tested |

## Version 2.1: Judicial Records inside the FIR (29 December 2026)
- `src/components/JudicialRecords.jsx`, directly after Investigation Status in the FIR form (new and edit) and in the saved FIR.
- Three options: Judicial Remand, Physical Remand, Discharge. Each accused has their own history. No database change.
- In the form, entries are stored together with the FIR. An entry that is still open is included, or saving stops with a message.
- A court order can be a photo or a PDF (up to 10 pages; each page is kept as a picture).
- Misaal records were left as they were, as the owner asked.
- Tested on the virtual Android 14 phone: all three options, PDF attachment, closing the app, update from the 2.0 release.
