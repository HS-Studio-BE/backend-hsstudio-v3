# HS Studio — backend (v3)

The API for the HS Studio site (`frontend-hsstudio-v3`). For now it serves the blog (posts, their photos, venues and artists), and lets you sign in to write it and upload photos. NestJS + Drizzle on MySQL, set up like `mi-media-backend`.

## Commands

```sh
pnpm install
pnpm start:dev        # API on http://localhost:3001/api (reads .env.dev)
pnpm db:generate      # a new migration after changing src/drizzle/schema.ts
pnpm db:migrate:dev   # apply the migrations to the dev database
pnpm db:seed:dev      # fill the blog from src/drizzle/seed-data/blog.json (safe to repeat)
pnpm user:dev         # make the account from ADMIN_EMAIL/ADMIN_PASSWORD, or reset its password
pnpm build
```

Copy `.env.example` to `.env.dev` (local) or `.env` (production) and fill it in. Locally the database is the schema `hsstudio-dev` on the same MySQL server as mi-media's dev database.

## API

- `GET /api/posts?lang=nl|en`: the published posts, newest first, without their bodies.
- `GET /api/posts/:slug?lang=nl|en`: `{ post, newer, older }`, or 404.
- `GET /api/health/ping`

### Signing in

- `POST /api/sessions` `{ email, password, remember? }`: `{ token, user }`. The token lasts 12 hours, or 30 days with `remember`.
- `GET /api/sessions/me`: who's signed in.

Everything under `/api/admin` needs `Authorization: Bearer <token>`; every route is closed unless it's marked `@Public()`. There's one kind of account and no sign-up: `pnpm user` (or `user:dev`) makes it from `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the env file. Locally that's `admin@hsstudio.local`, with a random password in `.env.dev`.

### Writing (signed in)

- Posts: `GET /api/admin/posts` (drafts too), `GET /api/admin/posts/:id` (as stored, both languages, with its photos), `GET /api/admin/posts/:id/preview?lang=` (as the site would show it), `POST /api/admin/posts`, `PATCH /api/admin/posts/:id` (only what's sent), `DELETE /api/admin/posts/:id`.
  A post is sent with both languages (`title: { nl, en }`), `photoIds` in order (the first is the cover) and its `body`. New posts are drafts until `status: "published"`. The body is checked before it's saved (`src/blog/body.validate.ts`): rows of 2 or 3 pieces, photo indexes within `photoIds`, an artist card or venue break only when the post has one. A 400 lists every problem.
- Photos: `POST /api/admin/photos` (multipart: `file`, and `altNl`/`altEn` if you like), `GET /api/admin/photos` (with how many posts use each), `PATCH /api/admin/photos/:id` `{ alt }`, `DELETE /api/admin/photos/:id` (only when no post uses it).
  An upload is turned upright, stripped of its metadata (location included) and stored as two WebPs: 1600 px for the posts and 2800 px for the lightbox, with width and height measured. They go to Cloudflare R2 when `R2_BUCKET` is set, otherwise to the `uploads` folder, which this server hands out under `/uploads`.
- Venues and artists: `GET`, `POST`, `PATCH /:id`, `DELETE /:id` under `/api/admin/venues` and `/api/admin/artists`. One still used by a post can't be deleted.

Both hand the posts out in the shape the frontend's pages already read (see `frontend-hsstudio-v3/src/api/blog.js`). The frontend uses the API when `VITE_BLOG_API` is set (in its `.env.local`: `VITE_BLOG_API=http://localhost:3001/api`), and its own local posts otherwise or when the API can't be reached.

### The AI helper (signed in)

Set up like mi-media's, on free tiers: Gemini models are tried in order, then Groq. One key is enough (`GEMINI_API_KEY`, `GROQ_API_KEY`).

- `POST /api/admin/ai/draft` `{ type, context, photoIds }`: a whole post in both languages from the owner's notes, the pages behind the links in them (public http(s) pages only, at most five) and the photos (Gemini sees them; Groq only knows their shapes). Venues and artists it recognises come back by id, new ones as `newVenue`/`newArtist` to add. Blocks that don't pass the body check are left out. Nothing is saved.
- `POST /api/admin/ai/translate` `{ to, texts }`: the texts translated, in the same order (Groq first).
- `GET /api/admin/ai/style`, `PUT /api/admin/ai/style/:lang` `{ notes, examples }`, `DELETE /api/admin/ai/style/:lang`: the writing reference per language. Both drafting and translating imitate it. Until one is saved, the built-in style (from the blog's own posts) is used.

## The blog's data

- **post**: slug, type (`journal`, `story`, `photo`), status (`draft`, `published`; only published posts are served), date, reading time, venue, artist, tags, and title, excerpt and body.
- **body**: the blocks in order, as JSON: paragraphs, headings, quotes and photos, or a story's collage row by row (rows of 2 or 3 pieces: a tall or wide photo, a paragraph, the artist card; quotes and the venue as breaks). Types in `src/blog/blog.types.ts`.
- **photo**: `src` (web size), `large` (lightbox), width, height and alt text. The seeded photos are still the frontend's portfolio photos, written as `asset:<path under src/assets>`; uploaded ones have full addresses and a `storage_key`.
- **post_photo**: a post's photos in order (the first is the cover). Photos in the body are indexes into this list.
- **venue**, **artist**: reusable across posts.
- **user**: who may sign in (email, name, argon2 password hash, active).
- **ai_style**: the AI helper's writing reference per language (notes and examples).

Every text is stored in both languages as `{ "nl": ..., "en": ... }`; the API hands out only the language asked for.

## Next

- An editor for the posts in the frontend (sign-in page, post list, the collage laid out by dragging photos).
- Production: an R2 bucket with a public domain, and hosting for this API.
