# Database and migrations

Apply migrations separately from frontend deployment. The first migration defines communities, memberships, hashed invitations, categories, products, sealed stock batches, opened packages, the movement ledger, contributions, requests/votes, proposals, stocktakes and community settings.

The member inventory migration enables immediate product creation for active members, stores receipt-specific package capacity and adds up/down wish votes. Apply it before deploying the matching frontend. Existing votes become upvotes; existing pending product proposals remain pending.

The contributor-name migration adds an explicitly public, optional batch name. Only names entered through the new forms are exposed to community members; older contribution records are not made public. The name describes who brought the batch, not ownership.

The product-visuals migration adds an optional icon key and a list of predefined labels to products. Existing products start without labels or an icon. Active community members can update them, and creation stores them atomically with initial stock and any contributor name. Apply this migration before deploying the matching frontend. Labels are unverified member-provided data, not a guarantee about ingredients.

The product-images migration lets active members attach a custom image to a product via the existing `image_path` column. Images are stored as resized data URLs (PNG/JPEG/WebP, capped in size) and validated by a check constraint. The same migration adds `member_delete_empty_product`, which soft-deletes (`is_active = false`) only products without sealed batches or open packages, keeping the movement history auditable.

## Important invariants

- Sealed stock is the sum of `stock_batches.remaining_sealed_quantity`; there is no duplicate editable stock counter.
- Each opened package records its source batch, initial and remaining quantities, unit/tracking snapshots, version and lifecycle.
- Package capacity, movement quantity and package count remain distinct. All movement rows retain unit and capacity.
- Tracking/capacity changes are rejected while sealed or opened inventory exists.
- Stock movement rows are append-only.
- Mutations identify the actor with `auth.uid()`, verify membership, lock records and use transaction-scoped UUID idempotency.
- Opened package consumption rejects stale versions and records quantities under the selected measurement method.
- FEFO selects batches with a best-before date first, then FIFO.

## Implemented RPCs

`redeem_invitation_code`, `receive_stock`, `open_package`, `open_and_consume_package`, `consume_package`, `consume_whole_units`, `consume_whole_packages`, `discard_opened_package`, `create_snack_request`, `toggle_request_vote`, `submit_product_proposal`, `admin_create_product`, `member_update_product_visuals`, `member_update_product_image`, and `member_delete_empty_product`.

All security-definer RPCs use a fixed `search_path`, fully qualified application tables and explicit membership/role checks. Execution is revoked from `PUBLIC` and `anon`, then granted to `authenticated`. Direct application writes to protected tables are not granted.

## Local development

```sh
supabase start
supabase db reset
supabase test db
```

`supabase/seed.sql` is for local development only. It must not be used as a deployment migration or against production. The seed uses deliberately fictional package capacities.

The current migration does not yet include every planned business function: transaction reversal, admin corrections, sealed-stock disposal, stocktake creation/finalization, product proposal approval, full settings management and all concurrency scenarios remain future work.
