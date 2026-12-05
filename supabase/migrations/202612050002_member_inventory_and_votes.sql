alter table public.snack_request_votes add column direction smallint not null default 1 check (direction in (-1, 1));

create function public.request_vote_summary(p_community_id uuid)
returns table(request_id uuid, upvotes bigint, downvotes bigint, my_vote smallint)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  return query
    select v.request_id, count(*) filter (where v.direction = 1),
      count(*) filter (where v.direction = -1),
      max(v.direction) filter (where v.voter_id = auth.uid())
    from public.snack_request_votes v
    where v.community_id = p_community_id
    group by v.request_id;
end;
$$;

create function public.set_request_vote(p_community_id uuid, p_request_id uuid, p_direction smallint)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_actor uuid := auth.uid();
  v_direction smallint;
begin
  if v_actor is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if p_direction is null or p_direction not in (-1, 1) then
    raise exception using errcode = '22023', message = 'INVALID_VOTE';
  end if;
  perform 1 from public.snack_requests
    where id = p_request_id and community_id = p_community_id and status = 'OPEN' for update;
  if not found then raise exception using errcode = '22023', message = 'REQUEST_NOT_OPEN'; end if;
  select direction into v_direction from public.snack_request_votes
    where request_id = p_request_id and voter_id = v_actor;
  if v_direction = p_direction then
    delete from public.snack_request_votes where request_id = p_request_id and voter_id = v_actor;
    return jsonb_build_object('ok', true, 'direction', null);
  end if;
  insert into public.snack_request_votes (community_id, request_id, voter_id, direction)
    values (p_community_id, p_request_id, v_actor, p_direction)
    on conflict (request_id, voter_id) do update set direction = excluded.direction;
  return jsonb_build_object('ok', true, 'direction', p_direction);
end;
$$;

revoke execute on function public.toggle_request_vote(uuid, uuid) from authenticated;
revoke execute on function public.request_vote_summary(uuid) from public, anon;
revoke execute on function public.set_request_vote(uuid, uuid, smallint) from public, anon;
grant execute on function public.request_vote_summary(uuid) to authenticated;
grant execute on function public.set_request_vote(uuid, uuid, smallint) to authenticated;

create function public.member_create_product(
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
  if v_actor is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 or length(p_name) > 120
    or p_quantity is null or p_quantity < 1 or p_minimum_sealed_stock is null or p_minimum_sealed_stock < 0 then
    raise exception using errcode = '22023', message = 'INVALID_PRODUCT';
  end if;
  select id into v_category from public.categories
    where community_id = p_community_id and name = p_category_name and is_active limit 1;
  if v_category is null then raise exception using errcode = '22023', message = 'CATEGORY_NOT_FOUND'; end if;
  v_sku := 'VD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.products (community_id, category_id, sku, name, brand, tracking_method,
    package_capacity, unit_of_measure, minimum_sealed_stock, created_by)
  values (p_community_id, v_category, v_sku, trim(p_name), nullif(trim(p_brand), ''),
    p_tracking_method, p_package_capacity, p_unit_of_measure, p_minimum_sealed_stock, v_actor)
  returning id into v_product;
  insert into public.stock_batches (community_id, product_id, original_quantity, remaining_sealed_quantity,
    package_capacity_snapshot, unit_of_measure_snapshot, tracking_method_snapshot, received_by)
  values (p_community_id, v_product, p_quantity, p_quantity, p_package_capacity, p_unit_of_measure, p_tracking_method, v_actor)
  returning id into v_batch;
  insert into public.stock_movements (community_id, product_id, stock_batch_id, movement_type, quantity,
    unit_of_measure, package_capacity_snapshot, actor_id, reason, idempotency_key)
  values (p_community_id, v_product, v_batch, 'GOODS_RECEIPT', p_quantity, 'packages', p_package_capacity,
    v_actor, 'Initial inventory', gen_random_uuid());
  return jsonb_build_object('ok', true, 'product_id', v_product);
end;
$$;
revoke execute on function public.member_create_product(uuid, text, text, text, public.tracking_method, numeric, text, integer, integer) from public, anon;
grant execute on function public.member_create_product(uuid, text, text, text, public.tracking_method, numeric, text, integer, integer) to authenticated;

create function public.receive_stock_with_capacity(
  p_community_id uuid, p_product_id uuid, p_quantity integer, p_best_before date,
  p_idempotency_key uuid, p_package_capacity numeric, p_contributor_name text default null,
  p_anonymous boolean default false, p_notes text default null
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
  v_result := public.claim_mutation(p_community_id, p_idempotency_key, 'receive_stock_with_capacity',
    jsonb_build_object('product', p_product_id, 'quantity', p_quantity, 'best_before', p_best_before,
      'capacity', p_package_capacity, 'name', p_contributor_name, 'anonymous', p_anonymous, 'notes', p_notes));
  if v_result is not null then return v_result; end if;
  select * into v_product from public.products where id = p_product_id and community_id = p_community_id and is_active for update;
  if not found then raise exception using errcode = '22023', message = 'PRODUCT_NOT_FOUND'; end if;
  if p_package_capacity is null or p_package_capacity <= 0 or p_package_capacity > 999999999.999
    or p_package_capacity <> trunc(p_package_capacity, 3)
    or (v_product.tracking_method = 'WHOLE_UNIT' and p_package_capacity <> 1)
    or (v_product.tracking_method = 'PERCENTAGE_BASED' and p_package_capacity <> 100)
    or (v_product.tracking_method = 'PIECE_BASED' and p_package_capacity <> trunc(p_package_capacity)) then
    raise exception using errcode = '22023', message = 'INVALID_PACKAGE_CAPACITY';
  end if;
  insert into public.contributions (community_id, contributor_id, contributor_display_name, contribution_type, is_anonymous, notes)
  values (p_community_id, v_actor, case when p_anonymous then null else nullif(trim(p_contributor_name), '') end, 'GOODS', p_anonymous, nullif(trim(p_notes), ''))
  returning id into v_batch;
  insert into public.stock_batches (community_id, product_id, original_quantity, remaining_sealed_quantity, best_before_date,
    package_capacity_snapshot, unit_of_measure_snapshot, tracking_method_snapshot, received_by, contribution_id)
  values (p_community_id, p_product_id, p_quantity, p_quantity, p_best_before, p_package_capacity,
    v_product.unit_of_measure, v_product.tracking_method, v_actor, v_batch)
  returning id into v_batch;
  insert into public.stock_movements (community_id, product_id, stock_batch_id, transaction_group_id, movement_type,
    quantity, unit_of_measure, package_capacity_snapshot, actor_id, idempotency_key, notes)
  values (p_community_id, p_product_id, v_batch, v_group, 'GOODS_RECEIPT', p_quantity,
    'packages', p_package_capacity, v_actor, p_idempotency_key, nullif(trim(p_notes), ''));
  v_result := jsonb_build_object('ok', true, 'batch_id', v_batch, 'quantity', p_quantity, 'transaction_group_id', v_group);
  update public.mutation_requests set response = v_result
    where community_id = p_community_id and actor_id = v_actor and idempotency_key = p_idempotency_key;
  return v_result;
end;
$$;
revoke execute on function public.receive_stock_with_capacity(uuid, uuid, integer, date, uuid, numeric, text, boolean, text) from public, anon;
grant execute on function public.receive_stock_with_capacity(uuid, uuid, integer, date, uuid, numeric, text, boolean, text) to authenticated;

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
    select * into v_batch from public.stock_batches where community_id = p_community_id and product_id = p_product_id and remaining_sealed_quantity > 0
      order by best_before_date nulls last, received_at, id for update skip locked limit 1;
  else
    select * into v_batch from public.stock_batches where id = p_batch_id and community_id = p_community_id and product_id = p_product_id and remaining_sealed_quantity > 0 for update;
  end if;
  if not found then raise exception using errcode = 'P0001', message = 'INSUFFICIENT_STOCK'; end if;
  if p_quantity is null or (v_product.tracking_method = 'PERCENTAGE_BASED' and (p_quantity < 0 or p_quantity >= v_batch.package_capacity_snapshot or p_quantity <> trunc(p_quantity)))
    or (v_product.tracking_method <> 'PERCENTAGE_BASED' and (p_quantity <= 0 or p_quantity > v_batch.package_capacity_snapshot or (v_product.tracking_method = 'PIECE_BASED' and p_quantity <> trunc(p_quantity)))) then
    raise exception using errcode = '22023', message = 'INVALID_QUANTITY';
  end if;
  v_remaining := case when v_product.tracking_method = 'PERCENTAGE_BASED' then p_quantity else v_batch.package_capacity_snapshot - p_quantity end;
  update public.stock_batches set remaining_sealed_quantity = remaining_sealed_quantity - 1 where id = v_batch.id;
  v_code := left(upper(regexp_replace(v_product.name, '[^A-Za-z]', '', 'g')), 3) || '-' || lpad(nextval('public.package_code_seq')::text, 3, '0');
  insert into public.opened_packages (community_id, product_id, source_batch_id, package_code, initial_quantity,
    remaining_quantity, tracking_method_snapshot, unit_of_measure_snapshot, status, best_before_date, opened_by, closed_at, recommended_use_by)
  values (p_community_id, p_product_id, v_batch.id, v_code, v_batch.package_capacity_snapshot, v_remaining,
    v_product.tracking_method, v_batch.unit_of_measure_snapshot, (case when v_remaining = 0 then 'CONSUMED' else 'OPENED' end)::public.package_status,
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
