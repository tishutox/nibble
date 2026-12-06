# Architecture

nibble&lt;&gt; is a single React/Vite deployment with two route groups: member self-service and the administrator workspace. Both share the same product and package domain, Supabase Auth session, validation and PostgreSQL community scope. There is no separate application server.

## Runtime boundaries

- `src/domain/` contains tracking and quantity rules.
- `src/data/` owns demo fixtures and the inventory context contract.
- `src/app/` wires route layouts, Supabase access, state refresh and application screens.
- `src/locales/` owns German/English translation resources.
- `supabase/migrations/` is the authoritative schema, access-control and transactional mutation layer.
- Demo data is initialized only when `VITE_DEMO_MODE=true`; writes are browser-local and never call Supabase.

Production configuration is fail-closed: a missing Supabase URL or publishable key displays a setup screen rather than substituting demo state. With Supabase configured, unauthenticated visitors must start an anonymous session or use administrator email/password sign-in. Guests must redeem a hashed invitation before inventory access.

## Request path

```mermaid
sequenceDiagram
  participant UI as React screen
  participant Auth as Supabase Auth
  participant DB as PostgreSQL RPC
  UI->>Auth: Restore session / sign in
  Auth-->>UI: JWT
  UI->>DB: Read membership and community data
  DB-->>UI: RLS-scoped rows
  UI->>DB: Authorized RPC + UUID idempotency key
  DB->>DB: Check membership, lock stock, write movement
  DB-->>UI: Commit result
  UI->>DB: Refresh community queries
```

Supabase Realtime subscriptions, service-worker update UI and background stale-query indicators are not enabled in the current release. The database is the source of truth; the browser is not authoritative for production inventory.
