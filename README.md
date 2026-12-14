# Box Cricket Fund

A simple website that shows:
- **Upcoming box cricket matches**, each with a **Contribute** link and UPI ID
- **How much was raised** for each match
- **How much was spent**, item by item, and the **balance left**
- **Overall totals** across all matches

There is no database or login. All the data is in **one file**: `data/events.json`.

---

## 1. Put it on GitHub (one time)

1. Sign in at https://github.com and click **New repository**.
2. Name it, for example `box-cricket-fund`. Choose **Public** or **Private** (both work with Cloudflare). Do **not** add a README.
3. In this folder, run:
   ```
   git remote add origin https://github.com/<your-username>/box-cricket-fund.git
   git branch -M main
   git push -u origin main
   ```
   (Or open the new repo on GitHub, click **uploading an existing file**, and drag in every file and folder from here.)

## 2. Put it online with Cloudflare Pages (one time)

1. Sign in at https://dash.cloudflare.com (a free account is enough).
2. Go to **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Allow access to GitHub and pick the `box-cricket-fund` repository.
4. Build settings:
   - Framework preset: **None**
   - Build command: *(leave empty)*
   - Build output directory: `/`
5. Click **Save and Deploy**. After about a minute your site is live at
   `https://box-cricket-fund.pages.dev` (or a similar address). Share that link in your group.

From now on, **every change you save on GitHub goes live automatically** within about a minute.

## 3. Updating the site (every match)

### Easiest: the organiser page (works on phone)
Open `https://<your-site>/admin.html` (also linked as **Organiser login** at the bottom of the site).
Sign in once with a GitHub fine-grained token (the page shows how: repository **box-cricket-fund** only, **Contents: Read and write**).
Then you can add/edit/delete matches, record payments and expenses. Each save is a commit to GitHub, and the site updates in about a minute.

If you also edit files on your computer, run `git pull` first so you have the latest changes made from the organiser page.

### Let contributors add their own name (one-time Cloudflare setup)
Contributors tap **"I've paid – add my name"** on the site and enter their name and amount.
Entries wait in **Waiting for confirmation** on the organiser page until you Approve (adds them to the
contributor list and to "raised") or Reject them.

This needs free Cloudflare KV storage, set up once:
1. Cloudflare dashboard → **Storage & Databases → KV** → **Create** → name it `box-cricket-donations`.
2. **Workers & Pages → box-cricket-fund → Settings → Bindings → Add → KV namespace**.
   Variable name: `DONATIONS` · KV namespace: `box-cricket-donations` → **Save**.
3. **Deployments** tab → on the latest deployment, **⋯ → Retry deployment** (bindings apply to new deployments).

### Or edit the file directly on GitHub
Open `data/events.json` on github.com, click the ✏️ pencil icon, edit, then click **Commit changes**.

### Add a new match
Copy one `{ ... }` event block, paste it at the top of the `"events"` list, and change the values:

```json
{
  "id": "2027-01-10-weekend",
  "title": "Weekend Box Cricket – Match Day 4",
  "date": "2027-01-10",
  "time": "7:00 AM – 10:00 AM",
  "venue": "Turf name, area",
  "fundraisingLink": "https://your-payment-link",
  "upiId": "yourname@okbank",
  "perPlayer": 300,
  "target": 6000,
  "raised": 0,
  "contributors": 0,
  "notes": "",
  "expenses": []
},
```

| Field | What to put |
|---|---|
| `date` | `YYYY-MM-DD`. Matches on or after today show as **Upcoming**; older ones move to **Past** automatically. |
| `fundraisingLink` | Any payment link (Razorpay, Google Form, Splitwise, payment page…). Leave `""` for none. |
| `upiId` | Your UPI ID. Adds a **Pay by UPI app** button (works on phones) and a copy button. |
| `perPlayer` | Amount per person, shown on the button. |
| `target` | Total needed. Shows a progress bar. Use `0` to hide it. |
| `raised` | Money received so far. Update it as people pay. |
| `contributors` | Number of people who paid. |

### Record money spent
Add a line in that match's `"expenses"` list:
```json
"expenses": [
  { "item": "Turf booking", "amount": 4500, "date": "2027-01-10" },
  { "item": "Balls", "amount": 600, "date": "2027-01-09" }
]
```
Spent and balance are calculated automatically.

### JSON rules (so the site doesn't break)
- Text goes in `"double quotes"`; numbers don't.
- Items in a list are separated by commas, with **no comma after the last one**.
- If the page says *"Could not load event data"*, paste the file into https://jsonlint.com to find the mistake.

## Preview on your own computer
```
npx serve .
```
Then open the address it prints. (Opening `index.html` directly by double-clicking won't load the data.)
