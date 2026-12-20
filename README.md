# Anavi's flicks: darkroom portfolio

A photography portfolio that pulls every post from Instagram **@anavisflics** with the official
Instagram API (Instagram API with Instagram Login). Post on Instagram and the site shows it within
about 15 minutes. New Meta apps issue a token that never expires; for older 60-day tokens a daily job refreshes it automatically.

Hosting is free: Vercel Hobby plan (plus Upstash Redis free tier only for old-style tokens). No third-party feed service.

```
index.html              the whole site (design, film strip, contact sheet, light table, viewer)
api/feed.js             GET /api/feed  -> your posts as JSON (cached 15 min at Vercel's edge)
api/refresh-token.js    GET /api/refresh-token -> refreshes the token (run daily by Vercel Cron)
api/_store.js           saves the refreshed token in Redis
vercel.json             the daily cron schedule
```

Until Instagram is connected the site shows a sample roll, so you can deploy first and connect later.

---

## Step 1. Make your Instagram a Professional account (2 min)

The API only works for Professional accounts. It's free and you can switch back any time.

1. In the Instagram app: **Profile → ☰ menu → Settings and privacy → Account type and tools →
   Switch to professional account**.
2. Pick **Creator** (best for a photographer) or Business, choose a category such as
   "Photographer", and finish. You do **not** need a Facebook Page.

## Step 2. Create a Meta app (5 min)

1. Go to <https://developers.facebook.com/apps>, log in with Facebook and register as a developer if asked.
2. **Create app** → use case **"Manage messaging & content on Instagram"** → connect (or create) a
   free **business portfolio** → finish.

## Step 3. Get your access token (5 min)

New Meta apps use **API setup with Unified login**, which gives a *system-user token that never
expires*. (Older apps used a 60-day Instagram Login token; the code supports both.)

1. **Use cases → Customize → API setup with Unified login**.
2. Under **1. Configure your app**, click **Create new configuration**. Keep Login variation
   *General*, Access token *System-user access token*, expiry **Never**, asset **Instagram account**.
   The site only needs `instagram_basic`; the other default permissions are harmless.
3. Under **Generate access tokens**, click **Add account** and enter `anavisflics`. Accept the tester
   invite on Instagram: **Settings → Website permissions → Apps and websites → Tester invites**.
4. Click **Generate token**, copy it (it starts with `EAA`). Meta may show it only once.
5. Keep it secret: it goes only into Vercel's environment variables, never into the code.

The app can stay in **Development** mode. You're only reading your own account, so no App Review is needed.

## Step 4. Put the site on GitHub and Vercel (10 min)

1. Create a free GitHub repository (for example `anavisflics-portfolio`) and upload the files of
   this folder. (Or ask Claude to create the repository for you.)
2. Go to <https://vercel.com/new>, sign in with GitHub (Hobby plan is free) and **Import** the repo.
   No build settings needed. Click **Deploy**. You'll get a URL like `anavisflics.vercel.app`.

## Step 5. Token store (only for old 60-day "IG…" tokens)

Skip this if your token starts with `EAA` (it never expires). For an `IG…` token: **Storage →
Create Database → Upstash for Redis** (free) and connect it, so the daily cron can save refreshed tokens.

## Step 6. Add your environment variables (2 min)

In **Settings → Environment Variables** add:

| Name | Value |
|---|---|
| `IG_ACCESS_TOKEN` | the token from Step 3 |
| `CRON_SECRET` | any long random text (protects the refresh endpoint) |
| `IG_USER_ID` | optional, your Instagram account id if the site can't find it by itself |
| `IG_MAX_POSTS` | optional, cap on how many posts to show (default: all) |

Then **Deployments → ⋯ → Redeploy** so the variables take effect.

## Step 7. Check it

- Open `https://<your-site>/api/feed`. You should see your posts as JSON.
- Open the site. The badge under the title should say **Live from Instagram**.
- With an `EAA` token there's nothing to refresh. With an old `IG` token, the daily
  `/api/refresh-token` cron (Vercel → **Settings → Cron Jobs**) refreshes it about weekly.

## If something breaks

- **Site shows the sample roll**: open `/api/feed` and read the error. Most often the token is
  missing, was pasted with extra spaces, or the variables were added without a redeploy.
- **"Session has expired" / token errors**: generate a new token (Step 3), paste it into
  `IG_ACCESS_TOKEN`, redeploy. The new token automatically replaces the stored one.
- **Cron says "Connect an Upstash Redis store"**: do Step 5, then redeploy.
- Changed your Instagram password? That can invalidate the token too. Same fix: new token.

## Customize

- Texts (headline, about, footer) are plain HTML in `index.html`.
- Colours live at the top of the `<style>` block (`--red` is the safelight accent).
- Your own domain: Vercel → **Settings → Domains**.

## Real capture dates (taken.json)

Posts often go up on Instagram long after the photo was taken. `taken.json` maps a post's shortcode
(the part after `/p/` in its link) to the local date and time the photo was actually taken, found by
matching each post against Google Photos. When a post is listed there, its date stamp and its place in
the chronology use that date; otherwise the Instagram posting date is used. Add a line for new posts
the same way, e.g. `"DhIXESUkxAC": "2026-12-19T18:16"`.
