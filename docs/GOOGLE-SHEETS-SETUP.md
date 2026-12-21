# Google Sheets Registration & Score Sync Setup

The Maths Day Event web app enforces roll-number uniqueness, generates 8-character one-time access codes, and grades submissions in Upstash Redis with zero client-side score/answer leakage. To mirror every registration and score automatically into a Google Sheet:

## 1. Create the Google Sheet & Apps Script
1. Create a new Google Sheet (e.g. **Maths Day Event — Quiz Tracking**).
2. Open **Extensions -> Apps Script**.
3. Replace the default `Code.gs` contents with [`scripts/google-apps-script.gs`](../scripts/google-apps-script.gs).
4. In Apps Script, open **Project Settings -> Script Properties** and add:
   - Property: `SHEETS_SECRET`
   - Value: a random secret string (or the same value as your Vercel `ADMIN_TOKEN` / `SHEETS_SECRET`).

## 2. Deploy as a Web App
1. Click **Deploy -> New deployment**.
2. Select type **Web app**.
3. Set **Execute as**: `Me`.
4. Set **Who has access**: `Anyone`.
5. Click **Deploy**, authorize the script, and copy the **Web app URL** (`https://script.google.com/macros/s/.../exec`).

## 3. Configure Vercel Environment Variables
Add these two variables in **Vercel -> Project -> Settings -> Environment Variables** (Preview & Production):
- `SHEETS_WEBHOOK_URL` = the Apps Script Web app URL from step 2
- `SHEETS_SECRET` = the exact `SHEETS_SECRET` value from step 1 (if omitted, the API falls back to `ADMIN_TOKEN`)

Redeploy after saving the variables (`vercel deploy --prod`).

## 4. Sheet Columns Created Automatically
`Timestamp | Student Name | Roll Number | Year | Department | Class Section | Quiz Attendance | Access Code | Score | Correct Count | Total Time (ms) | Submitted At`
