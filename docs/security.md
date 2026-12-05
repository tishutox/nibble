# Security and privacy

## Trust boundaries

The frontend is untrusted. A public Supabase publishable key is expected and does not grant data access by itself. Database RLS requires an active membership in the target community. Administrative RPCs check the database membership role, not editable user metadata or route state.

The initial administrator must be assigned through SQL after creating a permanent Auth account. Anonymous users receive no inventory access until a single-use/limited-use invitation is redeemed. Invitation plaintext is not returned from database queries; only its SHA-256 digest is stored. The RPC applies per-user attempt throttling and invitation expiry/use-count checks.

Inventory changes happen in security-definer RPC transactions. The movement ledger blocks application updates/deletes. `mutation_requests` stores a request hash and committed response so replaying a UUID with the same payload returns the prior outcome; a different payload is rejected.

## Privacy

Ordinary snack consumption does not need a real name. Anonymous Supabase accounts are pseudonymous, not equivalent to guaranteed anonymity. Member access to movement rows is restricted to their own actor id; administrators can read movements within their community. Contributor identity fields are not broadly selectable.

No third-party analytics, payment processing, personal consumption leaderboard or public contribution ranking is implemented. Community operators remain responsible for access reviews, account deletion/anonymization, retention, privacy notices and applicable legal obligations.

Cloudflare Turnstile is loaded for anonymous and administrator sign-in. Its challenge request exposes browser/network information to Cloudflare; operators must disclose this in the community privacy notice.

## Operator checklist

- Keep service-role keys, database passwords and CAPTCHA verification secrets off the frontend.
- Disable public permanent-account registration.
- Enable Supabase anonymous auth only with rate limits and dashboard CAPTCHA protection before public use. The app renders Cloudflare Turnstile and sends its token to Supabase; guest sign-in is disabled if the public site key is missing.
- Keep the Turnstile secret in Supabase Auth CAPTCHA settings only. Restrict GitHub repository variables to the public Supabase URL, publishable key and Turnstile site key.
- Test RLS and RPC permissions against a disposable Supabase project before onboarding real members.
- Apply reviewed SQL migrations manually; do not reset/seed production.
- Configure backups, retention, incident response and data removal outside this frontend.

This repository does not claim that a deployment is automatically GDPR-compliant.
