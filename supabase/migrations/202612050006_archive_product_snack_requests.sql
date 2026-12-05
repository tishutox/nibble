create or replace function public.member_delete_empty_product(
  p_community_id uuid, p_product_id uuid
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_product_name text;
begin
  if auth.uid() is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  select name into v_product_name
    from public.products
    where id = p_product_id and community_id = p_community_id and is_active
    for update;
  if not found then
    raise exception using errcode = 'P0002', message = 'PRODUCT_NOT_FOUND';
  end if;
  if exists (
    select 1 from public.stock_batches
    where product_id = p_product_id and community_id = p_community_id and remaining_sealed_quantity > 0
  ) or exists (
    select 1 from public.opened_packages
    where product_id = p_product_id and community_id = p_community_id and status = 'OPENED'
  ) then
    raise exception using errcode = 'P0001', message = 'PRODUCT_NOT_EMPTY';
  end if;
  update public.snack_requests
    set status = 'ARCHIVED'
    where community_id = p_community_id
      and status <> 'ARCHIVED'
      and (
        product_id = p_product_id
        or lower(trim(requested_name)) = lower(trim(v_product_name))
      );
  update public.products set is_active = false
    where id = p_product_id and community_id = p_community_id and is_active;
end;
$$;
