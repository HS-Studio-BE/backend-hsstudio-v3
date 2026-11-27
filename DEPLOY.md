# Deploying HS Studio (same setup as mi-media)

- **Site**: the built frontend (`frontend-hsstudio-v3/dist`) on the Alfanet webhosting of hsstudio.be, as before.
- **API**: this backend as a Node.js app in DirectAdmin at `https://api.hsstudio.be`, with a MySQL database on the same server.
- **Photos**: the private R2 bucket `hsstudio` (Western Europe). The API hands them out at `https://api.hsstudio.be/photos/<key>` (no public bucket address, no DNS change).

Already done: the bucket exists, and the blog's uploaded photos are in it under `blog/<name>.webp`.

## 1. R2 key for the API (Cloudflare dashboard)

R2 > **Manage API tokens** > **Create API token**:
- Permissions: **Object Read & Write**
- Specify bucket: **hsstudio** only
- Create, and keep the **Access Key ID** and **Secret Access Key** open for step 4 (the secret is shown once).

## 2. Subdomain and database (DirectAdmin)

1. **Subdomain Management**: add `api` to hsstudio.be. Then **SSL Certificates**: include `api.hsstudio.be` in the Let's Encrypt certificate.
2. **MySQL Management**: create a database and user (for example `hsstudio_blog`). Note the name, user and password for `DATABASE_URL`.

## 3. Upload the API (DirectAdmin > Setup Node.js App)

1. Make the package here: `pnpm package:hosting` gives `release/backend-hsstudio-v3.zip`.
2. **Create application**:
   - Node.js version: 20 or newer (the same as mi-media's)
   - Application mode: Production
   - Application root: for example `api-hsstudio`
   - Application URL: `api.hsstudio.be`
   - Application startup file: `dist/main.js`
3. Upload the zip to that application root (File Manager) and extract it there, so `dist/`, `migrations/` and `package.json` sit directly in it.
4. Back in the app: **Run NPM Install**.

## 4. Environment variables (in the Node.js app)

| Name | Value |
|---|---|
| `NODE_ENV` | `production` |
| `API_PUBLIC_URL` | `https://api.hsstudio.be` |
| `CORS_ORIGINS` | `https://www.hsstudio.be,https://hsstudio.be` |
| `DATABASE_URL` | `mysql://USER:PASSWORD@localhost:3306/DATABASE` (from step 2) |
| `RUN_MIGRATIONS` | `true` |
| `AUTH_JWT_SECRET` | a long random key: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `R2_ACCOUNT_ID` | `86d4c7400fb17230b29fae68f94bada6` |
| `R2_ACCESS_KEY_ID` | from step 1 |
| `R2_SECRET_ACCESS_KEY` | from step 1 |
| `R2_BUCKET` | `hsstudio` |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | the same as in your `.env.dev` (for the AI helper in the editor) |

Leave `R2_PUBLIC_URL` empty: that's what makes the API hand out the photos itself. **Restart** the app, then open `https://api.hsstudio.be/api/health/ping`: it should answer. Starting the app made the tables (RUN_MIGRATIONS).

## 5. The blog's content and your account (phpMyAdmin)

1. Make the export here: `pnpm export:data` gives `release/hsstudio-data.sql` (posts, venues, artists, photos, with the photo addresses pointing at the API).
2. phpMyAdmin > the database from step 2 > **Import** > that file.
3. Your sign-in: run `pnpm user:sql` here, type your email and a new password (at least 12 characters; it isn't shown or saved), and paste the SQL it prints into phpMyAdmin > **SQL**.
4. Check `https://api.hsstudio.be/api/posts?lang=nl`: it lists the 3 posts. Open one photo address from it: it shows the photo.

## 6. The site

In `frontend-hsstudio-v3`, once the API answers: `pnpm build`. The production build reads `.env.production`, so it fetches the posts from `https://api.hsstudio.be/api` and puts them in the prerendered pages and the sitemap. Then upload the contents of `dist/` to the site's `public_html`, as before (it includes the PHP mail scripts and `_guard.php`).

Afterwards: Google Search Console and Bing Webmaster Tools > submit `https://www.hsstudio.be/sitemap.xml`.

## Updating later

- API: `pnpm package:hosting`, upload and extract over the old files, **Run NPM Install** if the dependencies changed, **Restart**. New migrations run on start.
- Site: `pnpm build` and upload `dist/`.
