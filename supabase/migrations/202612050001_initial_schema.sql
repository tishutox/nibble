create extension if not exists pgcrypto with schema extensions;

create type public.member_role as enum ('MEMBER', 'ADMIN');
create type public.tracking_method as enum ('WHOLE_UNIT', 'PIECE_BASED', 'PERCENTAGE_BASED', 'WEIGHT_BASED');
create type public.package_status as enum ('OPENED', 'CONSUMED', 'DISCARDED');
create type public.movement_type as enum (
  'GOODS_RECEIPT', 'PACKAGE_OPENED', 'WHOLE_PACKAGE_CONSUMPTION',
  'PARTIAL_CONSUMPTION', 'PACKAGE_DISCARDED', 'SEALED_STOCK_DISCARDED',
  'STOCK_ADJUSTMENT_INCREASE', 'STOCK_ADJUSTMENT_DECREASE',
  'STOCKTAKE_ADJUSTMENT', 'REVERSAL'
);
create type public.request_status as enum ('OPEN', 'PLANNED', 'FULFILLED', 'REJECTED', 'ARCHIVED');
create type public.stocktake_status as enum ('DRAFT', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

create table public.communities (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  timezone text not null default 'Europe/Berlin',
  default_locale text not null default 'de',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  user_id uuid not null references auth.users(id) on delete cascade,
  role public.member_role not null default 'MEMBER',
  display_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (community_id, user_id)
);

create table public.invitation_codes (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  code_hash text not null,
  expires_at timestamptz,
  max_uses integer check (max_uses is null or max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  is_active boolean not null default true,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  unique (code_hash)
);

create table public.invitation_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  attempt_count integer not null default 0,
  window_started_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  name text not null,
  slug text not null,
  icon text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (community_id, slug),
  unique (community_id, id)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  category_id uuid,
  sku text not null,
  name text not null,
  description text,
  barcode text,
  image_path text,
  brand text,
  tracking_method public.tracking_method not null,
  package_capacity numeric(12, 3) not null,
  unit_of_measure text not null,
  minimum_sealed_stock integer not null default 0 check (minimum_sealed_stock >= 0),
  storage_instructions text,
  allergen_information text,
  default_open_shelf_life_days integer check (default_open_shelf_life_days is null or default_open_shelf_life_days > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users(id),
  unique (community_id, sku),
  unique (community_id, id),
  foreign key (community_id, category_id) references public.categories(community_id, id),
  check (
    (tracking_method = 'WHOLE_UNIT' and package_capacity = 1 and unit_of_measure = 'unit')
    or (tracking_method = 'PIECE_BASED' and package_capacity > 0 and package_capacity = trunc(package_capacity) and unit_of_measure = 'pieces')
    or (tracking_method = 'PERCENTAGE_BASED' and package_capacity = 100 and unit_of_measure = 'percent')
    or (tracking_method = 'WEIGHT_BASED' and package_capacity > 0 and unit_of_measure = 'g')
  )
);

create or replace function public.prevent_tracking_change_with_stock()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if (new.tracking_method is distinct from old.tracking_method or new.package_capacity is distinct from old.package_capacity or new.unit_of_measure is distinct from old.unit_of_measure)
    and (
      exists (select 1 from public.stock_batches b where b.product_id = old.id and b.remaining_sealed_quantity > 0)
      or exists (select 1 from public.opened_packages p where p.product_id = old.id and p.status = 'OPENED')
    ) then
    raise exception using errcode = '22023', message = 'TRACKING_CHANGE_WITH_STOCK';
  end if;
  return new;
end;
$$;

create trigger products_prevent_tracking_change before update on public.products
for each row execute function public.prevent_tracking_change_with_stock();

create table public.contributions (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  contributor_id uuid references auth.users(id),
  contributor_display_name text,
  contribution_type text not null check (contribution_type in ('GOODS', 'MONETARY')),
  estimated_value_cents bigint check (estimated_value_cents is null or estimated_value_cents >= 0),
  currency text not null default 'EUR',
  is_anonymous boolean not null default false,
  notes text,
  contributed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.stock_batches (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  product_id uuid not null,
  original_quantity integer not null check (original_quantity > 0),
  remaining_sealed_quantity integer not null check (remaining_sealed_quantity >= 0),
  best_before_date date,
  package_capacity_snapshot numeric(12, 3) not null check (package_capacity_snapshot > 0),
  unit_of_measure_snapshot text not null,
  tracking_method_snapshot public.tracking_method not null,
  received_at timestamptz not null default now(),
  received_by uuid references auth.users(id),
  contribution_id uuid references public.contributions(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (community_id, product_id) references public.products(community_id, id),
  check (remaining_sealed_quantity <= original_quantity)
);

create table public.opened_packages (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  product_id uuid not null,
  source_batch_id uuid references public.stock_batches(id),
  package_code text not null,
  initial_quantity numeric(12, 3) not null check (initial_quantity > 0),
  remaining_quantity numeric(12, 3) not null check (remaining_quantity >= 0 and remaining_quantity <= initial_quantity),
  tracking_method_snapshot public.tracking_method not null,
  unit_of_measure_snapshot text not null,
  status public.package_status not null default 'OPENED',
  best_before_date date,
  opened_at timestamptz not null default now(),
  opened_by uuid references auth.users(id),
  recommended_use_by date,
  closed_at timestamptz,
  updated_at timestamptz not null default now(),
  version bigint not null default 1,
  disposal_reason text,
  foreign key (community_id, product_id) references public.products(community_id, id),
  unique (community_id, package_code),
  check (
    (status = 'OPENED' and remaining_quantity > 0)
    or (status = 'CONSUMED' and remaining_quantity = 0)
    or (status = 'DISCARDED' and disposal_reason is not null)
  )
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  product_id uuid not null,
  stock_batch_id uuid references public.stock_batches(id),
  opened_package_id uuid references public.opened_packages(id),
  transaction_group_id uuid not null default gen_random_uuid(),
  movement_type public.movement_type not null,
  quantity numeric(12, 3) not null check (quantity > 0),
  unit_of_measure text not null,
  package_capacity_snapshot numeric(12, 3) not null check (package_capacity_snapshot > 0),
  quantity_before numeric(12, 3),
  quantity_after numeric(12, 3),
  actor_id uuid references auth.users(id),
  reason text,
  notes text,
  idempotency_key uuid not null,
  reverses_movement_id uuid references public.stock_movements(id),
  created_at timestamptz not null default now(),
  foreign key (community_id, product_id) references public.products(community_id, id),
  unique (community_id, actor_id, idempotency_key)
);

create table public.mutation_requests (
  community_id uuid not null references public.communities(id),
  actor_id uuid not null references auth.users(id),
  idempotency_key uuid not null,
  operation text not null,
  payload_hash text not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (community_id, actor_id, idempotency_key)
);

create table public.snack_requests (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  product_id uuid,
  requested_name text not null,
  description text,
  requested_by uuid references auth.users(id),
  status public.request_status not null default 'OPEN',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (community_id, product_id) references public.products(community_id, id)
);

create table public.snack_request_votes (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  request_id uuid not null references public.snack_requests(id) on delete cascade,
  voter_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (request_id, voter_id)
);

create table public.product_proposals (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  proposed_name text not null,
  proposed_barcode text,
  proposed_category_id uuid,
  proposed_tracking_method public.tracking_method not null,
  proposed_package_capacity numeric(12, 3) not null check (proposed_package_capacity > 0),
  proposed_quantity integer not null check (proposed_quantity > 0),
  proposed_by uuid references auth.users(id),
  status text not null default 'PENDING' check (status in ('PENDING', 'APPROVED', 'REJECTED')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  foreign key (community_id, proposed_category_id) references public.categories(community_id, id)
);

create table public.stocktakes (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references public.communities(id),
  status public.stocktake_status not null default 'DRAFT',
  started_by uuid references auth.users(id),
  started_at timestamptz not null default now(),
  completed_by uuid references auth.users(id),
  completed_at timestamptz,
  notes text
);

create table public.stocktake_items (
  id uuid primary key default gen_random_uuid(),
  stocktake_id uuid not null references public.stocktakes(id) on delete cascade,
  product_id uuid not null references public.products(id),
  stock_batch_id uuid references public.stock_batches(id),
  opened_package_id uuid references public.opened_packages(id),
  expected_quantity numeric(12, 3) not null check (expected_quantity >= 0),
  counted_quantity numeric(12, 3) check (counted_quantity is null or counted_quantity >= 0),
  unit_of_measure text not null,
  counted_at timestamptz,
  notes text,
  check (stock_batch_id is null or opened_package_id is null)
);

create table public.community_settings (
  community_id uuid primary key references public.communities(id),
  display_name text not null,
  timezone text not null default 'Europe/Berlin',
  default_locale text not null default 'de',
  open_package_prioritization boolean not null default true,
  restock_threshold integer not null default 2 check (restock_threshold >= 0),
  reversal_window_minutes integer not null default 5 check (reversal_window_minutes >= 0),
  expiration_warning_days integer not null default 7 check (expiration_warning_days >= 0),
  feature_flags jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index memberships_user_community_idx on public.memberships (user_id, community_id) where is_active;
create index products_community_active_idx on public.products (community_id, is_active, name);
create index stock_batches_fefo_idx on public.stock_batches (community_id, product_id, best_before_date, received_at) where remaining_sealed_quantity > 0;
create index opened_packages_first_idx on public.opened_packages (community_id, product_id, best_before_date, opened_at) where status = 'OPENED';
create index stock_movements_community_created_idx on public.stock_movements (community_id, created_at desc);
create index snack_requests_community_status_idx on public.snack_requests (community_id, status, created_at desc);

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger communities_touch_updated_at before update on public.communities for each row execute function public.touch_updated_at();
create trigger categories_touch_updated_at before update on public.categories for each row execute function public.touch_updated_at();
create trigger products_touch_updated_at before update on public.products for each row execute function public.touch_updated_at();
create trigger stock_batches_touch_updated_at before update on public.stock_batches for each row execute function public.touch_updated_at();
create trigger opened_packages_touch_updated_at before update on public.opened_packages for each row execute function public.touch_updated_at();
create trigger snack_requests_touch_updated_at before update on public.snack_requests for each row execute function public.touch_updated_at();

create or replace function public.reject_movement_change()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception using errcode = '42501', message = 'MOVEMENT_LEDGER_APPEND_ONLY';
end;
$$;
create trigger stock_movements_append_only before update or delete on public.stock_movements for each row execute function public.reject_movement_change();

create or replace function public.is_community_member(target_community uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.memberships m
    join public.communities c on c.id = m.community_id and c.is_active
    where m.community_id = target_community and m.user_id = auth.uid() and m.is_active
  );
$$;

create or replace function public.is_community_admin(target_community uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.memberships m
    join public.communities c on c.id = m.community_id and c.is_active
    where m.community_id = target_community and m.user_id = auth.uid() and m.is_active and m.role = 'ADMIN'
  );
$$;

create or replace function public.claim_mutation(
  p_community_id uuid,
  p_idempotency_key uuid,
  p_operation text,
  p_payload jsonb
)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_hash text := encode(extensions.digest(p_payload::text, 'sha256'), 'hex');
  v_existing public.mutation_requests%rowtype;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  insert into public.mutation_requests (community_id, actor_id, idempotency_key, operation, payload_hash)
  values (p_community_id, v_actor, p_idempotency_key, p_operation, v_hash)
  on conflict do nothing;
  select * into v_existing from public.mutation_requests
  where community_id = p_community_id and actor_id = v_actor and idempotency_key = p_idempotency_key
  for update;
  if v_existing.operation <> p_operation or v_existing.payload_hash <> v_hash then
    raise exception using errcode = '22023', message = 'IDEMPOTENCY_KEY_REUSED';
  end if;
  return v_existing.response;
end;
$$;

create or replace function public.redeem_invitation_code(p_code text, p_display_name text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_attempt public.invitation_attempts%rowtype;
  v_invitation public.invitation_codes%rowtype;
begin
  if v_actor is null then raise exception using errcode = '42501', message = 'AUTHENTICATION_REQUIRED'; end if;
  if length(trim(coalesce(p_code, ''))) < 8 or length(p_code) > 160 then
    return jsonb_build_object('ok', false, 'code', 'INVALID_INVITATION');
  end if;
  insert into public.invitation_attempts(user_id) values (v_actor) on conflict do nothing;
  select * into v_attempt from public.invitation_attempts where user_id = v_actor for update;
  if v_attempt.window_started_at < now() - interval '15 minutes' then
    update public.invitation_attempts set attempt_count = 0, window_started_at = now() where user_id = v_actor;
    v_attempt.attempt_count := 0;
  end if;
  if v_attempt.attempt_count >= 5 then
    return jsonb_build_object('ok', false, 'code', 'RATE_LIMITED');
  end if;
  update public.invitation_attempts set attempt_count = attempt_count + 1 where user_id = v_actor;
  select * into v_invitation from public.invitation_codes
  where code_hash = encode(extensions.digest(trim(p_code), 'sha256'), 'hex')
    and is_active
    and (expires_at is null or expires_at > now())
    and (max_uses is null or used_count < max_uses)
  order by created_at desc
  for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'INVALID_INVITATION'); end if;
  insert into public.memberships (community_id, user_id, display_name)
  values (v_invitation.community_id, v_actor, nullif(trim(p_display_name), ''))
  on conflict (community_id, user_id) do update set is_active = true;
  update public.invitation_codes set used_count = used_count + 1 where id = v_invitation.id;
  return jsonb_build_object('ok', true, 'community_id', v_invitation.community_id);
end;
$$;

create or replace function public.receive_stock(
  p_community_id uuid, p_product_id uuid, p_quantity integer, p_best_before date,
  p_idempotency_key uuid, p_contributor_name text default null, p_anonymous boolean default false, p_notes text default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_product public.products%rowtype;
  v_batch uuid;
  v_group uuid := gen_random_uuid();
  v_result jsonb;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  if p_quantity is null or p_quantity < 1 then raise exception using errcode = '22023', message = 'INVALID_QUANTITY'; end if;
  v_result := public.claim_mutation(p_community_id, p_idempotency_key, 'receive_stock',
    jsonb_build_object('product', p_product_id, 'quantity', p_quantity, 'best_before', p_best_before, 'name', p_contributor_name, 'anonymous', p_anonymous, 'notes', p_notes));
  if v_result is not null then return v_result; end if;
  select * into v_product from public.products where id = p_product_id and community_id = p_community_id and is_active for update;
  if not found then raise exception using errcode = '22023', message = 'PRODUCT_NOT_FOUND'; end if;
  insert into public.contributions (community_id, contributor_id, contributor_display_name, contribution_type, is_anonymous, notes)
  values (p_community_id, v_actor, case when p_anonymous then null else nullif(trim(p_contributor_name), '') end, 'GOODS', p_anonymous, nullif(trim(p_notes), ''))
  returning id into v_batch;
  insert into public.stock_batches (community_id, product_id, original_quantity, remaining_sealed_quantity, best_before_date,
    package_capacity_snapshot, unit_of_measure_snapshot, tracking_method_snapshot, received_by, contribution_id)
  values (p_community_id, p_product_id, p_quantity, p_quantity, p_best_before, v_product.package_capacity,
    v_product.unit_of_measure, v_product.tracking_method, v_actor, v_batch)
  returning id into v_batch;
  insert into public.stock_movements (community_id, product_id, stock_batch_id, transaction_group_id, movement_type,
    quantity, unit_of_measure, package_capacity_snapshot, actor_id, idempotency_key, notes)
  values (p_community_id, p_product_id, v_batch, v_group, 'GOODS_RECEIPT', p_quantity,
    'packages', v_product.package_capacity, v_actor, p_idempotency_key, nullif(trim(p_notes), ''));
  v_result := jsonb_build_object('ok', true, 'batch_id', v_batch, 'quantity', p_quantity, 'transaction_group_id', v_group);
  update public.mutation_requests set response = v_result
  where community_id = p_community_id and actor_id = v_actor and idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;

create or replace function public.open_package(p_community_id uuid, p_product_id uuid, p_idempotency_key uuid, p_batch_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_product public.products%rowtype;
  v_batch public.stock_batches%rowtype;
  v_package uuid;
  v_code text;
  v_capacity numeric;
  v_result jsonb;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  v_result := public.claim_mutation(p_community_id, p_idempotency_key, 'open_package', jsonb_build_object('product', p_product_id, 'batch', p_batch_id));
  if v_result is not null then return v_result; end if;
  select * into v_product from public.products where id = p_product_id and community_id = p_community_id and is_active for update;
  if not found then raise exception using errcode = '22023', message = 'PRODUCT_NOT_FOUND'; end if;
  if v_product.tracking_method = 'WHOLE_UNIT' then raise exception using errcode = '22023', message = 'WHOLE_UNIT_CANNOT_BE_OPENED'; end if;
  if p_batch_id is null then
    select * into v_batch from public.stock_batches
    where community_id = p_community_id and product_id = p_product_id and remaining_sealed_quantity > 0
    order by best_before_date nulls last, received_at, id for update skip locked limit 1;
  else
    select * into v_batch from public.stock_batches
    where id = p_batch_id and community_id = p_community_id and product_id = p_product_id and remaining_sealed_quantity > 0
    for update;
  end if;
  if not found then raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK'; end if;
  update public.stock_batches set remaining_sealed_quantity = remaining_sealed_quantity - 1 where id = v_batch.id;
  v_capacity := v_batch.package_capacity_snapshot;
  v_code := upper(regexp_replace(v_product.name, '[^A-Za-z]', '', 'g'));
  v_code := left(v_code, 3) || '-' || lpad((nextval('public.package_code_seq'))::text, 3, '0');
  insert into public.opened_packages (community_id, product_id, source_batch_id, package_code, initial_quantity,
    remaining_quantity, tracking_method_snapshot, unit_of_measure_snapshot, best_before_date, opened_by, recommended_use_by)
  values (p_community_id, p_product_id, v_batch.id, v_code, v_capacity, v_capacity, v_product.tracking_method,
    v_batch.unit_of_measure_snapshot, v_batch.best_before_date, v_actor,
    case when v_product.default_open_shelf_life_days is not null then current_date + v_product.default_open_shelf_life_days else null end)
  returning id into v_package;
  insert into public.stock_movements (community_id, product_id, stock_batch_id, opened_package_id, movement_type,
    quantity, unit_of_measure, package_capacity_snapshot, actor_id, idempotency_key)
  values (p_community_id, p_product_id, v_batch.id, v_package, 'PACKAGE_OPENED', 1, 'packages', v_capacity, v_actor, p_idempotency_key);
  v_result := jsonb_build_object('ok', true, 'package_id', v_package, 'package_code', v_code, 'remaining', v_capacity);
  update public.mutation_requests set response = v_result where community_id = p_community_id and actor_id = v_actor and idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;

create sequence public.package_code_seq;

create or replace function public.open_and_consume_package(
  p_community_id uuid, p_product_id uuid, p_quantity numeric, p_idempotency_key uuid, p_batch_id uuid default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_product public.products%rowtype;
  v_batch public.stock_batches%rowtype;
  v_package uuid;
  v_code text;
  v_remaining numeric;
  v_group uuid := gen_random_uuid();
  v_result jsonb;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  v_result := public.claim_mutation(p_community_id, p_idempotency_key, 'open_and_consume_package',
    jsonb_build_object('product', p_product_id, 'quantity', p_quantity, 'batch', p_batch_id));
  if v_result is not null then return v_result; end if;
  select * into v_product from public.products where id = p_product_id and community_id = p_community_id and is_active for update;
  if not found then raise exception using errcode = '22023', message = 'PRODUCT_NOT_FOUND'; end if;
  if v_product.tracking_method = 'WHOLE_UNIT' then raise exception using errcode = '22023', message = 'WHOLE_UNIT_CANNOT_BE_OPENED'; end if;
  if p_batch_id is null then
    select * into v_batch from public.stock_batches
    where community_id = p_community_id and product_id = p_product_id and remaining_sealed_quantity > 0
    order by best_before_date nulls last, received_at, id for update skip locked limit 1;
  else
    select * into v_batch from public.stock_batches where id = p_batch_id and community_id = p_community_id and product_id = p_product_id and remaining_sealed_quantity > 0 for update;
  end if;
  if not found then raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK'; end if;
  if (v_product.tracking_method = 'PERCENTAGE_BASED' and (p_quantity < 0 or p_quantity >= v_product.package_capacity or p_quantity <> trunc(p_quantity)))
    or (v_product.tracking_method <> 'PERCENTAGE_BASED' and (p_quantity <= 0 or (v_product.tracking_method = 'PIECE_BASED' and p_quantity <> trunc(p_quantity)))) then
    raise exception using errcode = '22023', message = 'INVALID_QUANTITY';
  end if;
  if v_product.tracking_method = 'PERCENTAGE_BASED' then
    v_remaining := p_quantity;
  else
    if p_quantity >= v_product.package_capacity then raise exception using errcode = '22023', message = 'INVALID_QUANTITY'; end if;
    v_remaining := v_batch.package_capacity_snapshot - p_quantity;
  end if;
  update public.stock_batches set remaining_sealed_quantity = remaining_sealed_quantity - 1 where id = v_batch.id;
  v_code := left(upper(regexp_replace(v_product.name, '[^A-Za-z]', '', 'g')), 3) || '-' || lpad(nextval('public.package_code_seq')::text, 3, '0');
  insert into public.opened_packages (community_id, product_id, source_batch_id, package_code, initial_quantity,
    remaining_quantity, tracking_method_snapshot, unit_of_measure_snapshot, status, best_before_date, opened_by,
    closed_at, recommended_use_by)
  values (p_community_id, p_product_id, v_batch.id, v_code, v_batch.package_capacity_snapshot, v_remaining,
    v_product.tracking_method, v_batch.unit_of_measure_snapshot, case when v_remaining = 0 then 'CONSUMED' else 'OPENED' end,
    v_batch.best_before_date, v_actor, case when v_remaining = 0 then now() else null end,
    case when v_product.default_open_shelf_life_days is not null then current_date + v_product.default_open_shelf_life_days else null end)
  returning id into v_package;
  insert into public.stock_movements (community_id, product_id, stock_batch_id, opened_package_id, transaction_group_id,
    movement_type, quantity, unit_of_measure, package_capacity_snapshot, actor_id, idempotency_key)
  values
    (p_community_id, p_product_id, v_batch.id, v_package, v_group, 'PACKAGE_OPENED', 1, 'packages', v_batch.package_capacity_snapshot, v_actor, p_idempotency_key),
    (p_community_id, p_product_id, v_batch.id, v_package, v_group, 'PARTIAL_CONSUMPTION',
      v_batch.package_capacity_snapshot - v_remaining, v_batch.unit_of_measure_snapshot, v_batch.package_capacity_snapshot, v_actor, gen_random_uuid());
  v_result := jsonb_build_object('ok', true, 'package_id', v_package, 'package_code', v_code, 'remaining', v_remaining, 'transaction_group_id', v_group);
  update public.mutation_requests set response = v_result where community_id = p_community_id and actor_id = v_actor and idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;

create or replace function public.consume_package(
  p_community_id uuid, p_package_id uuid, p_quantity numeric, p_expected_version bigint, p_idempotency_key uuid
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_package public.opened_packages%rowtype;
  v_consumed numeric;
  v_result jsonb;
begin
  if v_actor is null then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  select * into v_package from public.opened_packages where id = p_package_id and community_id = p_community_id for update;
  if not found or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  v_result := public.claim_mutation(p_community_id, p_idempotency_key, 'consume_package',
    jsonb_build_object('package', p_package_id, 'quantity', p_quantity, 'version', p_expected_version));
  if v_result is not null then return v_result; end if;
  if v_package.status <> 'OPENED' then raise exception using errcode = '22023', message = 'PACKAGE_NOT_OPEN'; end if;
  if v_package.version <> p_expected_version then raise exception using errcode = '40001', message = 'STALE_PACKAGE_VERSION'; end if;
  if v_package.tracking_method_snapshot = 'PERCENTAGE_BASED' then
    if p_quantity < 0 or p_quantity >= v_package.remaining_quantity or p_quantity <> trunc(p_quantity) then
      raise exception using errcode = '22023', message = 'INVALID_REMAINING_PERCENTAGE';
    end if;
    v_consumed := v_package.remaining_quantity - p_quantity;
  else
    if p_quantity <= 0 or p_quantity > v_package.remaining_quantity then raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK'; end if;
    if v_package.tracking_method_snapshot = 'PIECE_BASED' and p_quantity <> trunc(p_quantity) then raise exception using errcode = '22023', message = 'INVALID_QUANTITY'; end if;
    v_consumed := p_quantity;
  end if;
  update public.opened_packages set remaining_quantity = remaining_quantity - v_consumed,
    status = case when remaining_quantity - v_consumed = 0 then 'CONSUMED'::public.package_status else 'OPENED'::public.package_status end,
    closed_at = case when remaining_quantity - v_consumed = 0 then now() else null end,
    version = version + 1
  where id = p_package_id;
  insert into public.stock_movements (community_id, product_id, opened_package_id, movement_type, quantity,
    unit_of_measure, package_capacity_snapshot, quantity_before, quantity_after, actor_id, idempotency_key)
  values (p_community_id, v_package.product_id, p_package_id, 'PARTIAL_CONSUMPTION', v_consumed,
    v_package.unit_of_measure_snapshot, v_package.initial_quantity, v_package.remaining_quantity,
    v_package.remaining_quantity - v_consumed, v_actor, p_idempotency_key);
  v_result := jsonb_build_object('ok', true, 'package_id', p_package_id, 'consumed', v_consumed, 'remaining', v_package.remaining_quantity - v_consumed, 'version', v_package.version + 1);
  update public.mutation_requests set response = v_result where community_id = p_community_id and actor_id = v_actor and idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;

create or replace function public.consume_whole_units(
  p_community_id uuid, p_product_id uuid, p_quantity integer, p_idempotency_key uuid
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_product public.products%rowtype;
  v_batch public.stock_batches%rowtype;
  v_take integer;
  v_left integer := p_quantity;
  v_result jsonb;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  v_result := public.claim_mutation(p_community_id, p_idempotency_key, 'consume_whole_units', jsonb_build_object('product', p_product_id, 'quantity', p_quantity));
  if v_result is not null then return v_result; end if;
  if p_quantity < 1 then raise exception using errcode = '22023', message = 'INVALID_QUANTITY'; end if;
  select * into v_product from public.products where id = p_product_id and community_id = p_community_id and is_active for update;
  if not found or v_product.tracking_method <> 'WHOLE_UNIT' then raise exception using errcode = '22023', message = 'INVALID_PRODUCT'; end if;
  if (select coalesce(sum(remaining_sealed_quantity), 0) from public.stock_batches where community_id = p_community_id and product_id = p_product_id) < p_quantity then
    raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK';
  end if;
  for v_batch in select * from public.stock_batches where community_id = p_community_id and product_id = p_product_id and remaining_sealed_quantity > 0
    order by best_before_date nulls last, received_at, id for update
  loop
    exit when v_left = 0;
    v_take := least(v_batch.remaining_sealed_quantity, v_left);
    update public.stock_batches set remaining_sealed_quantity = remaining_sealed_quantity - v_take where id = v_batch.id;
    insert into public.stock_movements (community_id, product_id, stock_batch_id, movement_type, quantity,
      unit_of_measure, package_capacity_snapshot, actor_id, idempotency_key)
    values (p_community_id, p_product_id, v_batch.id, 'WHOLE_PACKAGE_CONSUMPTION', v_take,
      'unit', v_batch.package_capacity_snapshot, v_actor, case when v_left = p_quantity then p_idempotency_key else gen_random_uuid() end);
    v_left := v_left - v_take;
  end loop;
  v_result := jsonb_build_object('ok', true, 'product_id', p_product_id, 'quantity', p_quantity);
  update public.mutation_requests set response = v_result where community_id = p_community_id and actor_id = v_actor and idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;

create or replace function public.consume_whole_packages(
  p_community_id uuid, p_product_id uuid, p_quantity integer, p_idempotency_key uuid
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_product public.products%rowtype;
  v_batch public.stock_batches%rowtype;
  v_take integer;
  v_left integer := p_quantity;
  v_result jsonb;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  v_result := public.claim_mutation(p_community_id, p_idempotency_key, 'consume_whole_packages', jsonb_build_object('product', p_product_id, 'quantity', p_quantity));
  if v_result is not null then return v_result; end if;
  if p_quantity < 1 then raise exception using errcode = '22023', message = 'INVALID_QUANTITY'; end if;
  select * into v_product from public.products where id = p_product_id and community_id = p_community_id and is_active for update;
  if not found or v_product.tracking_method = 'WHOLE_UNIT' then raise exception using errcode = '22023', message = 'INVALID_PRODUCT'; end if;
  if (select coalesce(sum(remaining_sealed_quantity), 0) from public.stock_batches where community_id = p_community_id and product_id = p_product_id) < p_quantity then
    raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK';
  end if;
  for v_batch in select * from public.stock_batches where community_id = p_community_id and product_id = p_product_id and remaining_sealed_quantity > 0
    order by best_before_date nulls last, received_at, id for update
  loop
    exit when v_left = 0;
    v_take := least(v_batch.remaining_sealed_quantity, v_left);
    update public.stock_batches set remaining_sealed_quantity = remaining_sealed_quantity - v_take where id = v_batch.id;
    insert into public.stock_movements (community_id, product_id, stock_batch_id, movement_type, quantity,
      unit_of_measure, package_capacity_snapshot, actor_id, idempotency_key)
    values (p_community_id, p_product_id, v_batch.id, 'WHOLE_PACKAGE_CONSUMPTION',
      v_take * v_batch.package_capacity_snapshot, v_batch.unit_of_measure_snapshot,
      v_batch.package_capacity_snapshot, v_actor, case when v_left = p_quantity then p_idempotency_key else gen_random_uuid() end);
    v_left := v_left - v_take;
  end loop;
  v_result := jsonb_build_object('ok', true, 'product_id', p_product_id, 'packages', p_quantity);
  update public.mutation_requests set response = v_result where community_id = p_community_id and actor_id = v_actor and idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;

create or replace function public.discard_opened_package(
  p_community_id uuid, p_package_id uuid, p_reason text, p_idempotency_key uuid
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_package public.opened_packages%rowtype;
  v_result jsonb;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  if p_reason not in ('SPOILED', 'EXPIRED', 'DAMAGED', 'CONTAMINATED', 'OTHER') then raise exception using errcode = '22023', message = 'INVALID_DISPOSAL_REASON'; end if;
  select * into v_package from public.opened_packages where id = p_package_id and community_id = p_community_id for update;
  if not found or v_package.status <> 'OPENED' then raise exception using errcode = '22023', message = 'PACKAGE_NOT_OPEN'; end if;
  v_result := public.claim_mutation(p_community_id, p_idempotency_key, 'discard_opened_package',
    jsonb_build_object('package', p_package_id, 'reason', p_reason));
  if v_result is not null then return v_result; end if;
  update public.opened_packages set status = 'DISCARDED', closed_at = now(), disposal_reason = p_reason, version = version + 1 where id = p_package_id;
  insert into public.stock_movements (community_id, product_id, opened_package_id, movement_type, quantity,
    unit_of_measure, package_capacity_snapshot, quantity_before, quantity_after, actor_id, reason, idempotency_key)
  values (p_community_id, v_package.product_id, p_package_id, 'PACKAGE_DISCARDED', v_package.remaining_quantity,
    v_package.unit_of_measure_snapshot, v_package.initial_quantity, v_package.remaining_quantity, 0,
    v_actor, p_reason, p_idempotency_key);
  v_result := jsonb_build_object('ok', true, 'package_id', p_package_id, 'wasted', v_package.remaining_quantity, 'unit', v_package.unit_of_measure_snapshot);
  update public.mutation_requests set response = v_result where community_id = p_community_id and actor_id = v_actor and idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;

create or replace function public.toggle_request_vote(p_community_id uuid, p_request_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_vote uuid;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  if not exists (select 1 from public.snack_requests where id = p_request_id and community_id = p_community_id and status = 'OPEN') then
    raise exception using errcode = '22023', message = 'REQUEST_NOT_OPEN';
  end if;
  select id into v_vote from public.snack_request_votes where request_id = p_request_id and voter_id = v_actor for update;
  if v_vote is null then
    insert into public.snack_request_votes (community_id, request_id, voter_id) values (p_community_id, p_request_id, v_actor);
    return jsonb_build_object('ok', true, 'voted', true);
  end if;
  delete from public.snack_request_votes where id = v_vote;
  return jsonb_build_object('ok', true, 'voted', false);
end;
$$;

create unique index snack_requests_open_name_idx
  on public.snack_requests (community_id, lower(requested_name)) where status = 'OPEN';

create or replace function public.create_snack_request(p_community_id uuid, p_requested_name text, p_description text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_request uuid;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  if length(trim(coalesce(p_requested_name, ''))) < 2 or length(p_requested_name) > 120 then
    raise exception using errcode = '22023', message = 'INVALID_REQUEST_NAME';
  end if;
  insert into public.snack_requests (community_id, requested_name, description, requested_by)
  values (p_community_id, trim(p_requested_name), nullif(trim(p_description), ''), v_actor)
  on conflict do nothing returning id into v_request;
  if v_request is null then return jsonb_build_object('ok', false, 'code', 'DUPLICATE_REQUEST'); end if;
  insert into public.snack_request_votes (community_id, request_id, voter_id) values (p_community_id, v_request, v_actor);
  return jsonb_build_object('ok', true, 'request_id', v_request);
end;
$$;

create or replace function public.submit_product_proposal(
  p_community_id uuid, p_name text, p_barcode text, p_category_id uuid,
  p_tracking_method public.tracking_method, p_package_capacity numeric, p_quantity integer
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_proposal uuid;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then raise exception using errcode = '42501', message = 'UNAUTHORIZED'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 120 or p_quantity < 1 then raise exception using errcode = '22023', message = 'INVALID_PROPOSAL'; end if;
  if (p_tracking_method = 'WHOLE_UNIT' and p_package_capacity <> 1)
    or (p_tracking_method = 'PIECE_BASED' and (p_package_capacity <= 0 or p_package_capacity <> trunc(p_package_capacity)))
    or (p_tracking_method = 'PERCENTAGE_BASED' and p_package_capacity <> 100)
    or (p_tracking_method = 'WEIGHT_BASED' and p_package_capacity <= 0) then
    raise exception using errcode = '22023', message = 'INVALID_PACKAGE_CAPACITY';
  end if;
  insert into public.product_proposals (community_id, proposed_name, proposed_barcode, proposed_category_id,
    proposed_tracking_method, proposed_package_capacity, proposed_quantity, proposed_by)
  values (p_community_id, trim(p_name), nullif(trim(p_barcode), ''), p_category_id,
    p_tracking_method, p_package_capacity, p_quantity, v_actor)
  returning id into v_proposal;
  return jsonb_build_object('ok', true, 'proposal_id', v_proposal, 'status', 'PENDING');
end;
$$;

create or replace function public.admin_create_product(
  p_community_id uuid, p_name text, p_brand text, p_category_name text,
  p_tracking_method public.tracking_method, p_package_capacity numeric, p_unit_of_measure text,
  p_quantity integer, p_minimum_sealed_stock integer default 0
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_category uuid;
  v_product uuid;
  v_batch uuid;
  v_sku text;
begin
  if v_actor is null or not public.is_community_admin(p_community_id) then raise exception using errcode = '42501', message = 'ADMIN_REQUIRED'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 or p_quantity < 0 or p_minimum_sealed_stock < 0 then raise exception using errcode = '22023', message = 'INVALID_PRODUCT'; end if;
  insert into public.categories (community_id, name, slug)
  values (p_community_id, trim(coalesce(p_category_name, 'Other')), lower(regexp_replace(trim(coalesce(p_category_name, 'other')), '[^a-zA-Z0-9]+', '-', 'g')))
  on conflict (community_id, slug) do update set name = excluded.name
  returning id into v_category;
  v_sku := 'VD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.products (community_id, category_id, sku, name, brand, tracking_method,
    package_capacity, unit_of_measure, minimum_sealed_stock, created_by)
  values (p_community_id, v_category, v_sku, trim(p_name), nullif(trim(p_brand), ''),
    p_tracking_method, p_package_capacity, p_unit_of_measure, p_minimum_sealed_stock, v_actor)
  returning id into v_product;
  if p_quantity > 0 then
    insert into public.stock_batches (community_id, product_id, original_quantity, remaining_sealed_quantity,
      package_capacity_snapshot, unit_of_measure_snapshot, tracking_method_snapshot, received_by)
    values (p_community_id, v_product, p_quantity, p_quantity, p_package_capacity, p_unit_of_measure, p_tracking_method, v_actor)
    returning id into v_batch;
    insert into public.stock_movements (community_id, product_id, stock_batch_id, movement_type, quantity,
      unit_of_measure, package_capacity_snapshot, actor_id, reason, idempotency_key)
    values (p_community_id, v_product, v_batch, 'GOODS_RECEIPT', p_quantity, 'packages', p_package_capacity,
      v_actor, 'Initial inventory', gen_random_uuid());
  end if;
  return jsonb_build_object('ok', true, 'product_id', v_product, 'sku', v_sku);
end;
$$;

alter table public.communities enable row level security;
alter table public.memberships enable row level security;
alter table public.invitation_codes enable row level security;
alter table public.invitation_attempts enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.contributions enable row level security;
alter table public.stock_batches enable row level security;
alter table public.opened_packages enable row level security;
alter table public.stock_movements enable row level security;
alter table public.mutation_requests enable row level security;
alter table public.snack_requests enable row level security;
alter table public.snack_request_votes enable row level security;
alter table public.product_proposals enable row level security;
alter table public.stocktakes enable row level security;
alter table public.stocktake_items enable row level security;
alter table public.community_settings enable row level security;

create policy community_members_read on public.communities for select to authenticated using (public.is_community_member(id));
create policy membership_self_or_admin_read on public.memberships for select to authenticated using (user_id = auth.uid() or public.is_community_admin(community_id));
create policy categories_member_read on public.categories for select to authenticated using (public.is_community_member(community_id));
create policy products_member_read on public.products for select to authenticated using (public.is_community_member(community_id));
create policy batches_member_read on public.stock_batches for select to authenticated using (public.is_community_member(community_id));
create policy opened_member_read on public.opened_packages for select to authenticated using (public.is_community_member(community_id));
create policy movements_actor_or_admin_read on public.stock_movements for select to authenticated
  using (public.is_community_member(community_id) and (actor_id = auth.uid() or public.is_community_admin(community_id)));
create policy contributions_admin_or_self_read on public.contributions for select to authenticated
  using (public.is_community_member(community_id) and (contributor_id = auth.uid() or public.is_community_admin(community_id)));
create policy requests_member_read on public.snack_requests for select to authenticated using (public.is_community_member(community_id));
create policy votes_member_read on public.snack_request_votes for select to authenticated using (public.is_community_member(community_id));
create policy proposals_admin_read on public.product_proposals for select to authenticated
  using (public.is_community_member(community_id) and (public.is_community_admin(community_id) or proposed_by = auth.uid()));
create policy stocktakes_admin_read on public.stocktakes for select to authenticated using (public.is_community_admin(community_id));
create policy stocktake_items_admin_read on public.stocktake_items for select to authenticated using (
  exists (select 1 from public.stocktakes st where st.id = stocktake_id and public.is_community_admin(st.community_id))
);
create policy settings_admin_read on public.community_settings for select to authenticated using (public.is_community_admin(community_id));

revoke all on all tables in schema public from anon, authenticated;
grant select on public.communities, public.memberships, public.categories, public.product_proposals,
  public.stocktakes, public.stocktake_items, public.community_settings to authenticated;
grant select (id, community_id, category_id, sku, name, description, barcode, image_path, brand, tracking_method,
  package_capacity, unit_of_measure, minimum_sealed_stock, storage_instructions, allergen_information,
  default_open_shelf_life_days, is_active, created_at, updated_at) on public.products to authenticated;
grant select (id, community_id, product_id, original_quantity, remaining_sealed_quantity, best_before_date,
  package_capacity_snapshot, unit_of_measure_snapshot, tracking_method_snapshot, received_at, created_at, updated_at)
  on public.stock_batches to authenticated;
grant select (id, community_id, product_id, source_batch_id, package_code, initial_quantity, remaining_quantity,
  tracking_method_snapshot, unit_of_measure_snapshot, status, best_before_date, opened_at, recommended_use_by,
  closed_at, updated_at, version) on public.opened_packages to authenticated;
grant select (id, community_id, product_id, stock_batch_id, opened_package_id, transaction_group_id, movement_type,
  quantity, unit_of_measure, package_capacity_snapshot, quantity_before, quantity_after, reason, notes,
  reverses_movement_id, created_at) on public.stock_movements to authenticated;
grant select (id, community_id, contribution_type, estimated_value_cents, currency, is_anonymous, contributed_at, created_at)
  on public.contributions to authenticated;
grant select (id, community_id, product_id, requested_name, description, status, created_at, updated_at)
  on public.snack_requests to authenticated;
grant select (request_id) on public.snack_request_votes to authenticated;
revoke all on public.invitation_codes, public.invitation_attempts, public.mutation_requests from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on function public.touch_updated_at() from public, anon, authenticated;
revoke execute on function public.reject_movement_change() from public, anon, authenticated;
revoke execute on function public.prevent_tracking_change_with_stock() from public, anon, authenticated;
revoke execute on function public.claim_mutation(uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.is_community_member(uuid) from public, anon;
revoke execute on function public.is_community_admin(uuid) from public, anon;
revoke execute on function public.redeem_invitation_code(text, text) from public, anon;
revoke execute on function public.receive_stock(uuid, uuid, integer, date, uuid, text, boolean, text) from public, anon;
revoke execute on function public.open_package(uuid, uuid, uuid, uuid) from public, anon;
revoke execute on function public.open_and_consume_package(uuid, uuid, numeric, uuid, uuid) from public, anon;
revoke execute on function public.consume_package(uuid, uuid, numeric, bigint, uuid) from public, anon;
revoke execute on function public.consume_whole_units(uuid, uuid, integer, uuid) from public, anon;
revoke execute on function public.consume_whole_packages(uuid, uuid, integer, uuid) from public, anon;
revoke execute on function public.discard_opened_package(uuid, uuid, text, uuid) from public, anon;
revoke execute on function public.toggle_request_vote(uuid, uuid) from public, anon;
revoke execute on function public.create_snack_request(uuid, text, text) from public, anon;
revoke execute on function public.submit_product_proposal(uuid, text, text, uuid, public.tracking_method, numeric, integer) from public, anon;
revoke execute on function public.admin_create_product(uuid, text, text, text, public.tracking_method, numeric, text, integer, integer) from public, anon;
grant execute on function public.is_community_member(uuid) to authenticated;
grant execute on function public.is_community_admin(uuid) to authenticated;
grant execute on function public.redeem_invitation_code(text, text) to authenticated;
grant execute on function public.receive_stock(uuid, uuid, integer, date, uuid, text, boolean, text) to authenticated;
grant execute on function public.open_package(uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.open_and_consume_package(uuid, uuid, numeric, uuid, uuid) to authenticated;
grant execute on function public.consume_package(uuid, uuid, numeric, bigint, uuid) to authenticated;
grant execute on function public.consume_whole_units(uuid, uuid, integer, uuid) to authenticated;
grant execute on function public.consume_whole_packages(uuid, uuid, integer, uuid) to authenticated;
grant execute on function public.discard_opened_package(uuid, uuid, text, uuid) to authenticated;
grant execute on function public.toggle_request_vote(uuid, uuid) to authenticated;
grant execute on function public.create_snack_request(uuid, text, text) to authenticated;
grant execute on function public.submit_product_proposal(uuid, text, text, uuid, public.tracking_method, numeric, integer) to authenticated;
grant execute on function public.admin_create_product(uuid, text, text, text, public.tracking_method, numeric, text, integer, integer) to authenticated;
