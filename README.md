# Larder — Stock control for restaurants

Two things in one Next.js app:

| Path | What it is |
| --- | --- |
| `/` | The public product landing page |
| `/app` | The stock-control **web app**, behind a login |
| `mobile/` | The companion **phone app** (Expo / iOS / Android) |

The product name, tagline and contact email live in `src/lib/brand.ts`.

The stock-take app reads shelf photos with a vision model, counts the units,
reads any visible price tags, and updates the inventory once a human has
reviewed the numbers.

---

## Quick start

Requires **Node 20 or newer** (developed on Node 22) and a **Postgres** database
(Neon or Prisma Postgres). SQLite is no longer used — Vercel needs a hosted DB.

```bash
cp .env.example .env   # set DATABASE_URL and AUTH_SECRET
npm install
npm run setup          # prisma generate + db push + seed
npm run dev            # http://localhost:3111
```

### Public Vercel deploy

The production site is at **https://larder-stocktake.vercel.app**.

```bash
npx vercel link --yes
npx vercel env add DATABASE_URL production
npx vercel env add AUTH_SECRET production
npx vercel --prod --yes
```

Seed the hosted database once with `npm run db:seed` against that same
`DATABASE_URL`. Photo uploads still write to the server filesystem, so on
Vercel they will not persist across deploys — use quantity entry for now.

The phone app lives in the `mobile/` folder and does not replace the website.
See [mobile/README.md](mobile/README.md) to run it in Expo Go.

### Demo accounts

Every seeded account uses the password **`demo1234`**.

| Email | Access |
| --- | --- |
| `super@juniperkitchen.com` | Super admin — every outlet |
| `ops@juniperkitchen.com` | Super admin — every outlet |
| `harbour@juniperkitchen.com` | Outlet admin — Juniper Harbour Street |
| `oldtown@juniperkitchen.com` | Outlet admin — Juniper Old Town |
| `riverside@juniperkitchen.com` | Outlet admin — Juniper Riverside |
| `hillcrest@juniperkitchen.com` | Outlet admin — Juniper Hillcrest |
| `northgate@juniperkitchen.com` | Outlet admin — Juniper Northgate |

---

## The three features you asked for

### 1. AI photo analysis that updates stock and price

Go to **Stock takes → New stock take**, create a session, then add photos of
each storage area.

For every photo the app:

1. Saves the image to `public/uploads`.
2. Sends it to a vision model together with that outlet's product catalogue
   (names, SKUs, aliases, units, last known prices), asking it to count visible
   units and read any legible price tag.
3. Matches each detected label to a catalogue item — by SKU, exact name, alias,
   or a fuzzy token score.
4. Writes **draft** lines showing counted quantity, the quantity currently on
   record, the price it read, and the model's confidence.

Nothing touches live stock until you press **Submit stock take**. On submit, the
counted quantities become the outlet's live position, prices that the model read
replace the outlet price, and every price movement is written to an audit trail.

Deliberate design choices:

- **Low confidence is highlighted**, not hidden. Lines under 70% confidence are
  tinted so they get a second look.
- **Unmatched detections are surfaced.** If the model reads a label that is not
  in the catalogue, it appears in a "Needs your eyes" panel where you map it to
  a product or ignore it. It is never silently dropped or guessed onto the wrong
  product.
- **The same product in two photos adds up** rather than overwriting.
- **Editing an AI line marks it as human-verified**, so you can see how much of
  a count was automated.

#### Turning on real AI

Without an API key the analyser runs in **simulation mode**: it returns
plausible, deterministic readings derived from the image bytes, so the entire
capture → review → submit flow works offline and in tests. The UI tells you when
this is happening.

For real analysis, add a key to `.env`:

```bash
OPENAI_API_KEY="sk-..."
OPENAI_VISION_MODEL="gpt-4o-mini"   # any vision-capable model
```

The call is a plain `fetch` to the Chat Completions API in `src/lib/ai.ts`, so
swapping in Anthropic, Gemini or a self-hosted model means editing one function.

### 2. Login with outlet-scoped and group-wide access

Two roles:

- **Outlet admin** — sees only their own outlet. The scope is enforced on the
  server on every read and every write; passing another outlet's ID in the URL
  does not widen access.
- **Super admin** — sees every outlet, can switch scope with the outlet picker,
  and gets the extra **Outlets** and **Team** sections.

Sessions are signed JWTs in an `httpOnly`, `sameSite=lax` cookie. Passwords are
bcrypt hashed. Access is checked in `src/lib/auth.ts` via `requireUser`,
`requireSuperAdmin`, `resolveOutletScope` and `assertOutletAccess`.

### 3. Global inventory

One shared catalogue for the whole group, at **Global inventory**.

- Group scope shows total units and value per product, plus how many outlets
  stock it.
- Pick an outlet and the same table shows that outlet's quantity, price, par
  level and last counted date.
- Search by name, SKU, brand or alias; filter by category; filter to low stock.
- Click a product for a per-outlet breakdown, its price history, and the recent
  stock takes it appeared in.

Quantities and prices live per outlet (`OutletStock`), so one catalogue can
serve venues with different pricing.

---

## Verifying it works

With the dev server running:

```bash
# Drives the whole photo pipeline: upload → analyse → draft lines → submit
npx tsx scripts/e2e-photo-test.ts http://localhost:3000

# Checks label matching and outlet access control
npx tsx scripts/verify.ts http://localhost:3000
```

`verify.ts` asserts that an outlet admin gets a 403 on another outlet's count,
that unauthenticated and forged sessions get 401, and that submitted counts are
immutable.

Two browser-driven helpers are also included. They talk to a headless Chrome, so
they need Google Chrome installed at the usual macOS path:

```bash
# Signs in and writes full-page + viewport screenshots of every screen
node scripts/shots.mjs /tmp/larder-shots super@juniperkitchen.com demo1234

# Confirms an outlet admin cannot open another outlet's records.
# Pass their own count last as a control: it should read LEAKED.
node scripts/check-scoping.mjs harbour@juniperkitchen.com demo1234 \
  /app/outlets /app/team /app/stock-takes/<some-other-outlets-id>
```

---

## Project layout

```
prisma/
  schema.prisma          Outlets, users, catalogue, per-outlet stock, counts, photos
  seed.ts                5 outlets, 68 products, users, stock and count history
src/
  app/
    (site)/              Landing page
    login/               Sign in
    app/                 Stock-control app (dashboard, counts, inventory, outlets, team)
    api/stock-takes/[id]/photos/   Photo upload + analysis endpoint
  components/
    brand/marks.tsx      Logo and logo mark
    marketing/           Landing page header, footer, hero preview, scroll reveal
    app/                 App navigation and outlet switcher
    ui.tsx               Shared primitives
  lib/
    brand.ts             Product name, tagline, contact email
    ai.ts                Vision analysis + simulation fallback
    matching.ts          Detected label → catalogue item
    stock.ts             Draft lines and the submit transaction
    auth.ts              Sessions, roles, outlet scoping
    queries.ts           Dashboard and reporting queries
```

## Design

Tokens live in `src/app/globals.css`. The colour names are roles: `clay` is the
ember brand accent (`#C94A16`), `sage` the supporting green for positive states,
`cream` the neutral canvas and `ink` the text colour. Type is Bricolage
Grotesque (display) with Instrument Sans (body). Motion is limited to scroll
reveals, a short page fade in the app and the looping hero preview, and all of
it is switched off under `prefers-reduced-motion`.

## Notes and limitations

- **SQLite** keeps setup to one command. The schema is portable; switch the
  `datasource` provider and adapter in `src/lib/db.ts` for Postgres.
- **Uploads go to `public/uploads`** on local disk. For multi-server hosting,
  point the upload route at S3 or similar.
- There is no user-management UI yet; add users via `prisma/seed.ts` or Prisma
  Studio (`npx prisma studio`).

## Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | Website + API at http://localhost:3111 |
| `npm run app` | Phone app (Expo) |
| `npm run build` | Production build |
| `npm start` | Serve the production build |
| `npm run setup` | Generate client, create DB, seed |
| `npm run db:reset` | Delete the DB and reseed from scratch |
| `npm run db:seed` | Reseed only |
