# nibble&lt;&gt;

Community-powered snack management for shared snack shelves and volunteer-run spaces. nibble&lt;&gt; models inventory as product master data, sealed stock batches, individually tracked opened packages and an append-only movement ledger—not as a checkout or debt system.

> **Current delivery:** functional, isolated browser demo plus a Supabase-backed foundation for membership, inventory reads and core stock RPCs. The database migration is a starting point for a staged rollout; see [known limitations](#known-limitations) before using it with real inventory.

## Features

- Responsive self-service catalog with search, category filters, opened-package-first suggestions and quantity-aware consumption.
- Four tracking methods: whole units, countable pieces, estimated percentage and grams.
- Member-created products without moderation, batch-specific package sizes, package opening, receipts, snack requests and up/down voting.
- Optional product icons and community-entered ingredient/dietary labels; active members can also edit them on existing products.
- Product creation warns about exact normalized name matches and offers to reuse the existing product without blocking intentional variants.
- Management routes for live inventory overview, products, open packages, movements, stocktakes and analytics.
- Explicit development demo mode with isolated browser storage; production does not silently load demo data.
- German-default locale, English option, dark/light theme, hash routing and an installable PWA shell.
- Supabase SQL schema with RLS, invitation redemption, role checks and transactional stock RPCs.

## Screens

The app is designed to work at phone, tablet and desktop widths. The seeded demo makes the main flows explorable without credentials. Add screenshots here after capturing a real running build.

## Technology

React, TypeScript (strict), Vite, Tailwind CSS, Lucide, React Router (`HashRouter`), Supabase JS/Auth/PostgreSQL, TanStack Query, React Hook Form, Zod, Recharts, i18next, date-fns, Vitest, React Testing Library, ESLint, Prettier, Workbox and GitHub Actions.

The supplied Lucide SVG icons and the Lucide React dependency are distributed under their respective [icon](public/licenses/lucide.txt) and [package](public/licenses/lucide-react.txt) licenses.

## Architecture

```mermaid
flowchart LR
  Browser[React PWA<br/>HashRouter + TanStack Query]
  Domain[Shared inventory domain<br/>tracking, validation, totals]
  Supabase[Supabase Auth + PostgreSQL<br/>RLS + transactional RPC]
  Demo[Explicit demo mode<br/>localStorage only]
  Browser --> Domain
  Domain --> Supabase
  Domain --> Demo
```

In demo mode, changes remain in the current browser and are visibly marked. In production, the frontend requires a Supabase URL and publishable key, then requires a Supabase session and an active community membership. A guest must redeem an invitation before inventory is queried. Any active member can create products immediately and record goods receipts. The browser does not receive service-role credentials.

On new products and goods receipts, the optional “Mitgebracht von” field records a name or nickname for that batch. The name is visible to community members in the product dialog; leaving it blank displays no name. Sessions remain pseudonymous. Previously recorded private contribution names are not automatically published.

When adding a product, select an optional icon and labels. To update an existing product, open it in the snack shelf and choose “Icon und Labels bearbeiten”. Labels are unverified member-provided information, not an allergy or dietary guarantee; a missing label does not mean an ingredient is absent. Always check the packaging.

### Package lifecycle

```mermaid
stateDiagram-v2
  [*] --> SEALED: goods receipt
  SEALED --> OPENED: open package
  OPENED --> OPENED: partial consumption
  OPENED --> CONSUMED: remaining quantity reaches zero
  OPENED --> DISCARDED: disposal with reason
```

### Inventory relationships

```mermaid
erDiagram
  COMMUNITIES ||--o{ MEMBERSHIPS : authorizes
  COMMUNITIES ||--o{ PRODUCTS : owns
  PRODUCTS ||--o{ STOCK_BATCHES : received_as
  STOCK_BATCHES ||--o{ OPENED_PACKAGES : opened_from
  PRODUCTS ||--o{ STOCK_MOVEMENTS : audited_by
  OPENED_PACKAGES ||--o{ STOCK_MOVEMENTS : records
  COMMUNITIES ||--o{ SNACK_REQUESTS : collects
  SNACK_REQUESTS ||--o{ SNACK_REQUEST_VOTES : receives
```

## Local development

Requirements: Node.js 22+ and npm.

```sh
npm ci
npm run dev
```

The local `.env.development` explicitly enables the isolated demo data for previews. End-to-end tests configure demo mode independently of local environment files. Demo changes are stored under the `voidventory:demo:v1` localStorage key; use Settings → reset to restore the seeded state.

For production-mode local development:

1. Copy `.env.example` to `.env.local`.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Set `VITE_DEMO_MODE=false`.
4. Restart Vite after changing environment variables.

Never put a Supabase service-role key, database password or other private credential in a `VITE_` variable. The publishable key is public; database security comes from RLS and RPC authorization.

## Supabase setup

1. Create a Supabase project and configure Auth to allow anonymous sign-in and administrator email/password sign-in. Disable public permanent-account registration.
2. Create a Cloudflare Turnstile widget for the GitHub Pages hostname (and `localhost` for local testing). Configure its **secret key** in Supabase Auth's CAPTCHA settings and keep it there. Set the widget's **site key** as `VITE_CAPTCHA_SITE_KEY` in `.env.local` and as a GitHub Actions variable. The app renders Turnstile and sends its one-time token with anonymous and administrator sign-in; both stay disabled when the site key is missing.
3. Install the Supabase CLI and link your project.
4. Apply migrations deliberately:

   ```sh
   supabase link --project-ref <project-ref>
   supabase db push
   ```

   For local development, use `supabase start` and `supabase db reset`. Seed data is development-only; never reset or reseed a production database.
5. Create the initial community and its settings/categories using SQL Editor, then add the first administrator through the secure SQL process below.
6. Create an invitation code using a cryptographically secure random value (at least 128 bits). Store only its SHA-256 hash:

   ```sql
   insert into public.invitation_codes (community_id, code_hash, expires_at, max_uses, created_by)
   values (
     '<community-uuid>',
     encode(extensions.digest('<one-time-random-code>', 'sha256'), 'hex'),
     now() + interval '30 days',
     100,
     '<admin-auth-user-uuid>'
   );
   ```

   Deliver the plaintext code to the community out-of-band and do not save it in source control.
7. Generate database types after migration:

   ```sh
   supabase gen types typescript --project-id <project-ref> > src/types/database.types.ts
   ```

### First administrator

Create a permanent Auth user from the Supabase dashboard, then assign the role in SQL Editor. Do not assign roles through user metadata or the browser.

```sql
insert into public.memberships (community_id, user_id, role, display_name)
values ('<community-uuid>', '<auth-user-uuid>', 'ADMIN', 'Inventory administrator');
```

Administrators remain scoped to communities with an active membership. The dashboard route check is only a usability guard; the database RPCs and RLS enforce authorization.

## GitHub Pages

The CI workflow runs on pull requests. The deploy workflow validates pushes to the default branch and publishes only after all checks pass.

1. In repository Settings → Pages, select **GitHub Actions** as the source.
2. Add repository Actions variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `VITE_CAPTCHA_SITE_KEY` for the production project.
3. The workflow sets `VITE_APP_BASE_PATH` to the project subdirectory and always builds in production mode. For a custom domain or root host, change the base path to `/` and configure the domain in GitHub Pages. If Supabase configuration is missing, the deployed app shows a setup error rather than falling back to demo data.
4. Verify the deployed `/#/` route, `/#/admin/login`, manifest and service-worker scope.

Do not configure the service-role key as a repository variable or secret for this frontend. Database migrations are applied separately and are never run by the deployment workflow.

## Tests and build

```sh
npm run lint
npm run typecheck
npm test
npm run test:e2e
npm run build
```

Focused unit tests cover package-equivalent calculations, low-stock detection, quantity formatting and tracking-method validation. Playwright checks catalog search and the demo piece/percentage consumption flows. Database security assertions are in `supabase/tests/security.test.sql`; running them requires the Supabase CLI and a local Supabase stack. Database concurrency scenarios are not yet part of the automated suite.

## ERP concepts represented

Product master data is separate from physical package records. Goods receipts create batch positions with their own package capacity; members select a batch when opening a package, so different pack sizes remain distinct. Percentage-tracked packages use 100% and whole units use one unit. Consumption/disposal produce movement records; stocktake discrepancies are reviewed instead of silently overwritten. Voluntary goods contributions do not create debts or payment obligations.

Members may cast one upvote or downvote per open wish. Clicking the same button again removes the vote; clicking the other changes it. Existing votes migrate as upvotes. Anonymous sessions are browser-specific, so a new session is treated as a different member.

## Privacy and security

- Anonymous Supabase sessions are pseudonymous, not guaranteed anonymity.
- Community membership is required before inventory queries or writes.
- Inventory tables reject direct application writes; mutations use authorized RPCs.
- Movement history is append-only; corrections must be compensating operations.
- Member activity rows are limited to the caller and administrators; contributor identity columns are not broadly granted.
- No third-party analytics trackers or payment processing are included.
- Operators must define retention, deletion/anonymization and access-review procedures appropriate to their community. This project does not claim automatic GDPR compliance.

## Known limitations

- The SQL migrations implement invitation redemption, goods receipt, package opening, combined opening/consumption, partial/percentage consumption, whole-unit consumption, opened-package disposal, snack requests, voting and product creation. Administrative correction/reversal and stocktake finalization remain incomplete; older pending proposals are not automatically published.
- The stocktake screen updates browser-local demo stock and records discrepancy movements. It is not a production reconciliation RPC; do not use it to reconcile real stock.
- Product/category editing, batch-level sealed disposal, pagination, production CSV export for all management datasets, and several admin sections are not complete.
- The service worker precaches the application shell and avoids runtime API caching, but there is no update prompt UI, persistent safe offline snapshot timestamp or native install prompt yet.
- The database migration has not been applied to a live Supabase project in this environment. RLS and RPC behavior require review/testing against a disposable local Supabase stack before production.
- A production admin session must be an active database administrator membership; no Supabase project credentials are included here.

## License

MIT. See [LICENSE](./LICENSE).
