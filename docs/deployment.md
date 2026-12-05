# Deployment

## GitHub Pages

The repository Actions workflows install from `package-lock.json`, run lint, type-check, tests and a production build, then upload and deploy `dist` from the default branch. Pull requests run validation only. The Vite base path is built as `/<repository-name>/`; update the deploy workflow to `/` for a custom domain or root host. The Vite workflow is the only Pages deployment workflow; do not enable a competing Jekyll workflow.

Configure repository variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Do not configure the service-role key. Ensure GitHub Pages uses GitHub Actions as its source. Verify the app route, manifest start URL and service-worker scope after deployment.

## Supabase

Migrations are intentionally not run by the frontend deployment workflow. Link the Supabase CLI to the intended project, inspect pending migrations, back up production, then apply `supabase db push` through a separate approved operator process. Do not use `supabase db reset` against production.

For GitHub Pages, the deploy workflow explicitly enables the isolated local demo if either Supabase repository variable is missing. Set both variables to build the connected production app. Other static builds without Supabase values display a configuration error. A local demo is enabled explicitly in `.env.development`.
