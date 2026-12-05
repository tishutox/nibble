# Deployment

## GitHub Pages

The repository Actions workflows install from `package-lock.json`, run lint, type-check, tests and a production build, then upload and deploy `dist` from the default branch. Pull requests run validation only. The Vite base path is built as `/<repository-name>/`; update the deploy workflow to `/` for a custom domain or root host.

Configure repository variables:

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

Do not configure the service-role key. Ensure GitHub Pages uses GitHub Actions as its source. Verify the app route, manifest start URL and service-worker scope after deployment.

## Supabase

Migrations are intentionally not run by the frontend deployment workflow. Link the Supabase CLI to the intended project, inspect pending migrations, back up production, then apply `supabase db push` through a separate approved operator process. Do not use `supabase db reset` against production.

For static hosting without Supabase values, the production build intentionally displays a configuration error. A local demo is enabled explicitly in `.env.development`; GitHub Pages builds set demo mode to false.
