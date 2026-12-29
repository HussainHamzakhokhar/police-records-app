# Putting Police Records on the Google Play Store

The file to upload is **`~/Desktop/PoliceRecords-APK/PoliceRecords-v1.2-PlayStore.aab`**
(Google Play takes `.aab` files, not `.apk`). It is signed with the key in `signing/`. Keep that folder safe.

---

## Step 1: Create a Google Play developer account (you have to do this yourself)
1. Go to **https://play.google.com/console/signup** and sign in with your Gmail.
2. Choose an account type:
   - **Personal**: easiest. Before you can publish to everyone, Google requires a **closed test with at least
     12 testers, opted in for 14 days in a row**.
   - **Organization**: needs a free **D-U-N-S number** for your company (HussainDevelopersCompany), which can take
     up to about 30 days to get. Reports say organization accounts skip the 12-tester rule.
3. Pay the **one-time US $25 fee** with a debit or credit card that works internationally.
4. Verify your identity (CNIC/passport) and phone number. Approval can take a few days.

## Step 2: Create the app in Play Console
- **Create app** → App name: `Police Records – FIR & Misaal` → Default language: English → App → Free (or Paid, see below).
  ⚠️ **Free → Paid cannot be changed later.** Paid → Free can.
- **Play App Signing**: accept the default ("Let Google manage and protect your app signing key").
  You will upload the `.aab`, which is signed with your upload key in `signing/`.

## Step 3: Fill in "App content" (Policy section)
| Item | What to choose |
|---|---|
| Privacy policy | A public web link to `PRIVACY-POLICY.md` (put it on any website first and add your email to it) |
| Ads | No ads |
| App access | The app asks for an Admin name and PIN on first start; say that the reviewer can choose any name and PIN |
| Content rating | Fill in the questionnaire: Reference/Utility, no violence or graphic content → usually rated "Everyone" |
| Target audience | 18+ |
| Data safety | ⚠️ v2.0 has internet permission for the optional online OCR. Declare that scanned pages may be sent to the organisation's own server, with consent, and are not stored |
| Government app | **No**. This is an independent tool and isn't made by or for a government body |
| Financial features, health, news | None |

> ⚠️ **Important policy risk.** Google is strict about apps that look like they come from a government.
> Do **not** use any official police logo, badge, or the words "Punjab Police" or "Official" in the name,
> icon or screenshots. Keep the disclaimer in the description (below). If you sell the app to a police
> department and they want it under their name, they should publish it from **their own** developer account.

## Step 4: Store listing (copy and paste this)
**App name (max 30):** `Police Records – FIR & Misaal`

**Short description (max 80):**
`Offline FIR & Misaal record keeping in English and Urdu. Works offline.`

**Full description:**
```
Police Records helps police station staff and record keepers keep FIR and Misaal (police file) records on their phone. It works fully offline, in English and Urdu.

FIR RECORD
• Police station name, FIR number and date
• Complainant (مدعی) and any number of accused (ملزم)
• Investigation status, arrest status, police and judicial remand
• Section 173 report (Khana 2 / Khana 3 / Ikhraj)
• Arrest pending stages: warrant, ishtiharat, 512, munshi
• Front desk, prosecution branch, road pending or wapis

MISAAL RECORD
• Police station, Misaal number, Muqadma number, date, subject
• File location: Tafteeshi, Afsaran-e-Bala, Adalat or Prosecution Branch, each with a date and remarks

SEARCH, PRINT AND EXPORT
• Search by FIR number, complainant, accused, police station or date
• Print or save as PDF
• Export to CSV (Excel)

PRIVATE AND SECURE
• Works offline. A scanned page goes to your own server only if you agree
• Records stay on your phone. Nothing is uploaded
• Admin and User accounts with PIN sign-in
• Court orders and remand history for each accused
• Backup and restore to a file you choose

Disclaimer: This is an independent record-keeping tool. It is not an official app of, and is not affiliated with, any government, police department or court. It only stores the information you type in.
```

**Graphics you need** (Play Console → Main store listing):
- App icon **512 × 512 PNG**
- Feature graphic **1024 × 500 PNG**
- At least **2 phone screenshots** (Settings → Screenshots → allow for Admin first, and use demo records only.)

**Category:** Productivity · **Contact email:** your support email

## Step 5: Testing, then production
1. **Testing → Closed testing → Create track** → upload the `.aab` → add testers' Gmail addresses (at least 12 people:
   friends, family, colleagues) → each tester opens the opt-in link and installs the app.
2. Wait **14 days** with all 12 or more still opted in. Ask them to open the app a few times.
3. **Apply for production access** (Dashboard) and answer the questions about your test.
4. After approval: **Production → Create release** → upload the `.aab` → **Send for review** (review usually takes 1–7 days).

## Updating the app later
Raise `versionCode` in `android/app/build.gradle` (3 → 4 …), build with `./gradlew bundleRelease`,
then upload the new `.aab` under **Production → Create new release**.

---

## How to earn money from this app
Be realistic: this is a **niche** app. Its users are police station staff (moharrir / record keepers) in Pakistan,
so it won't get millions of downloads. The money is in **selling it as a tool**, not in ads.

| Option | How | Fit for this app |
|---|---|---|
| **1. Paid app** | Set a one-time price in Play Console (for example Rs 500–1,500). Requires a **Payments profile** (merchant account) linked to a Pakistani bank account. Google keeps 15% | ✅ Simple. Users pay once |
| **2. Free + "Pro" unlock (in-app purchase)** | Free version limited (for example 50 records, no CSV/PDF), with a one-time "Pro" unlock | ✅ Best for downloads, since people try it first. Needs Google Play Billing code, which *requires* adding internet permission for the purchase check only |
| **3. Sell directly to police stations / districts** | Demo to SHOs/DPO offices, charge per station (setup, training, support) or a yearly fee. Give them the APK, or a custom version with their station name built in | ✅✅ **Likely the biggest income.** One district = many stations |
| **4. Custom features / support** | Charge for extra reports, custom print formats, Excel reports, data transfer between phones | ✅ Ongoing income |
| 5. Ads (AdMob) | Show ads | ❌ **Not recommended.** Needs internet, breaks the "100% offline, private" promise that is your main selling point, and police staff won't trust it. Income from a small audience would be tiny anyway |

**Recommended path:** publish **free** (or with a Pro unlock) to get the app visible and trusted, then use it as your
showcase to sell **direct deals to police stations and districts** (option 3), with paid customisation and support.

**Getting paid on Google Play:** Play Console → **Settings → Payments profile**, then add your bank account.
Pakistan has been a supported merchant country since 2014 (payout in PKR). Confirm it is still listed when you set
up your payments profile. Payouts arrive monthly once you pass the minimum amount.
