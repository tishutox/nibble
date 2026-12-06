# Deployment

## GitHub Pages

The repository Actions workflows install from `package-lock.json`, run lint, type-check, tests and a production build, then upload and deploy `dist` from the default branch. Pull requests run validation only. The service worker applies new releases automatically so installed clients do not remain on a waiting update. The Vite base path is built as `/<repository-name>/`; update the deploy workflow to `/` for a custom domain or root host. The Vite workflow is the only Pages deployment workflow; do not enable a competing Jekyll workflow.

Configure repository variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`
- `VITE_CAPTCHA_SITE_KEY`

The Turnstile site key is public. Configure the matching Turnstile secret only in Supabase Auth's CAPTCHA settings; never put it in GitHub or frontend variables. Ensure GitHub Pages uses GitHub Actions as its source. Verify the app route, manifest start URL and service-worker scope after deployment.

## Supabase

Migrations are intentionally not run by the frontend deployment workflow. Link the Supabase CLI to the intended project, inspect pending migrations, back up production, then apply `supabase db push` through a separate approved operator process. Do not use `supabase db reset` against production.

Apply the honey-label migration before enabling the label in production; older database constraints reject it. After applying it, set the repository variable `VITE_HONEY_LABEL_ENABLED` to `true` and redeploy. The demo supports the label without this setting.

The GitHub Pages deploy workflow always builds in production mode. Missing Supabase configuration therefore displays a setup error instead of silently publishing local demo data. Configure the Supabase URL, publishable key and Turnstile site key for the connected production app. Configure Turnstile as the Supabase CAPTCHA provider before enabling anonymous sign-in. A local demo is enabled explicitly in `.env.development` or by setting `VITE_DEMO_MODE=true` for a local preview only.
