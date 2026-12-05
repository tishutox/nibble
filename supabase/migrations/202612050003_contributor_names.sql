alter table public.stock_batches
  add column public_contributor_name text check (char_length(public_contributor_name) <= 80);

grant select (public_contributor_name) on public.stock_batches to authenticated;

create function public.receive_stock_with_contributor(
  p_community_id uuid, p_product_id uuid, p_quantity integer, p_best_before date,
  p_idempotency_key uuid, p_package_capacity numeric, p_contributor_name text default null,
  p_notes text default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_name text := nullif(btrim(p_contributor_name), '');
  v_result jsonb;
begin
  if char_length(v_name) > 80 then
    raise exception using errcode = '22023', message = 'CONTRIBUTOR_NAME_TOO_LONG';
  end if;
  v_result := public.receive_stock_with_capacity(
    p_community_id, p_product_id, p_quantity, p_best_before, p_idempotency_key,
    p_package_capacity, v_name, v_name is null, p_notes
  );
  update public.stock_batches set public_contributor_name = v_name
    where id = (v_result->>'batch_id')::uuid and community_id = p_community_id;
  return v_result;
end;
$$;
revoke execute on function public.receive_stock_with_contributor(uuid, uuid, integer, date, uuid, numeric, text, text) from public, anon;
grant execute on function public.receive_stock_with_contributor(uuid, uuid, integer, date, uuid, numeric, text, text) to authenticated;

create function public.member_create_product_with_contributor(
  p_community_id uuid, p_name text, p_brand text, p_category_name text,
  p_tracking_method public.tracking_method, p_package_capacity numeric, p_unit_of_measure text,
  p_quantity integer, p_minimum_sealed_stock integer default 0, p_contributor_name text default null
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_name text := nullif(btrim(p_contributor_name), '');
  v_result jsonb;
  v_contribution uuid;
begin
  if char_length(v_name) > 80 then
    raise exception using errcode = '22023', message = 'CONTRIBUTOR_NAME_TOO_LONG';
  end if;
  v_result := public.member_create_product(
    p_community_id, p_name, p_brand, p_category_name, p_tracking_method,
    p_package_capacity, p_unit_of_measure, p_quantity, p_minimum_sealed_stock
  );
  if v_name is not null then
    insert into public.contributions (community_id, contributor_id, contributor_display_name, contribution_type, is_anonymous)
      values (p_community_id, auth.uid(), v_name, 'GOODS', false)
      returning id into v_contribution;
    update public.stock_batches set public_contributor_name = v_name, contribution_id = v_contribution
      where community_id = p_community_id and product_id = (v_result->>'product_id')::uuid;
  end if;
  return v_result;
end;
$$;
revoke execute on function public.member_create_product_with_contributor(uuid, text, text, text, public.tracking_method, numeric, text, integer, integer, text) from public, anon;
grant execute on function public.member_create_product_with_contributor(uuid, text, text, text, public.tracking_method, numeric, text, integer, integer, text) to authenticated;
