# How to change this app or add a feature

You do not need to be a programmer to ask for a change. Open this folder in Claude Code and describe it in plain words, for example:
*"In police-records-app, add a Vehicle Number field to the FIR form, its view, the PDF and the search. Read DEVELOPMENT.md first."*
The rules below keep old records safe whoever makes the change.

## Rules that protect records
1. **Never edit an old database migration.** Add a new one at the end of `MIGRATIONS` in `src/db/schema.js`.
2. **Never delete or rename a column** that is in use. Add a new one instead.
3. **Never lose the `signing/` folder.** It is not on GitHub on purpose. Without it, phones refuse updates. Keep a copy on a USB stick.
4. **Never put real FIRs, backups, passwords or server keys** in this folder's commits, tests or screenshots.
5. Raise `versionCode` in `android/app/build.gradle` for every release.

## Get started on a new computer
Needs Node 18+, JDK 21 and the Android SDK.
```bash
git clone https://github.com/HussainHamzakhokhar/police-records-app.git
cd police-records-app
npm install
npm run dev                          # opens a preview at http://localhost:5173
node --test tests/*.test.mjs         # checks the data rules (Node 22+)
```
Backup, camera and PDF saving work only in the Android app, not in the browser preview.

## Where things are
| To change | Look in |
|---|---|
| A word or label, English or Urdu | `src/i18n.jsx`, `src/strings-v2.js` |
| Colours and shared styles | `tailwind.config.js`, `src/index.css` |
| Dashboard | `src/screens/Home.jsx` |
| Bottom bar and side menu | `src/components/AppShell.jsx` |
| FIR form / view / search | `src/screens/FirForm.jsx`, `FirView.jsx`, `FirSearch.jsx` |
| Misaal form / view / search | `src/screens/MisaalForm.jsx`, `MisaalView.jsx`, `MisaalSearch.jsx` |
| Court orders and remand | `src/components/CourtSection.jsx`, `src/db/courtRepo.js`, `src/court/status.js` |
| Date typing, and checks before saving | `src/utils/dates.js`, `src/utils/checks.js` |
| PDF and print pages | `src/print/templates.js` |
| Who may do what | `src/db/session.js`, `src/db/usersRepo.js` |
| Scanning on the phone | `src/ocr/` |
| Online Urdu reading server | `ocr-server/` (own README) |
| Android-only parts (files, PDF, screenshots) | `native/*.java`, then copy to `android/app/src/main/java/pk/policerecords/app/` |

## Example: add a field to the FIR
1. `src/db/schema.js`: add a migration with the next number: `ALTER TABLE fir_records ADD COLUMN vehicle_number TEXT;`
2. `src/db/firRepo.js`: add `vehicle_number` to the FIR field list and to the empty form.
3. `src/strings-v2.js`: add the label: `vehicleNumber: ['Vehicle Number', 'گاڑی نمبر'],`
4. `src/screens/FirForm.jsx`: add a `<TextField …>` line like the ones beside it.
5. `src/screens/FirView.jsx` and `src/print/templates.js`: add it to the list of rows.
6. `tests/data.test.mjs`: check that it saves, and that an old database still opens.

## Example: add a new screen
1. Create `src/screens/MyScreen.jsx`.
2. In `src/App.jsx`, import it and add a line like the one for `reports`.
3. Open it from a button with `nav.push('myScreen')`, or add it to `NAV` in `AppShell.jsx`.
4. If only the Admin may use it, check the role in `App.jsx` **and** call `requireAdmin()` in the function that changes data.

## Before giving a new version to anyone
1. `node --test tests/*.test.mjs` passes.
2. Build the signed APK (README, section 5).
3. Install it **over** the previous release on a test phone. Check that the old records are there.
4. Test: save, search, court order, PDF, backup, restore.
5. Commit and push:
   ```bash
   git checkout -b my-change
   git add -A && git commit -m "What changed" && git push -u origin my-change
   ```
