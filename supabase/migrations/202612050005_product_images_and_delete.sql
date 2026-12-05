alter table public.products
  add constraint products_image_path_valid check (
    image_path is null or (
      length(image_path) <= 400000
      and image_path ~ '^data:image/(png|jpeg|webp);base64,'
    )
  );

create function public.member_update_product_image(
  p_community_id uuid, p_product_id uuid, p_image_path text
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  update public.products set image_path = p_image_path
    where id = p_product_id and community_id = p_community_id and is_active;
  if not found then
    raise exception using errcode = 'P0002', message = 'PRODUCT_NOT_FOUND';
  end if;
end;
$$;
revoke execute on function public.member_update_product_image(uuid, uuid, text) from public, anon;
grant execute on function public.member_update_product_image(uuid, uuid, text) to authenticated;

create function public.member_delete_empty_product(
  p_community_id uuid, p_product_id uuid
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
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
  update public.products set is_active = false
    where id = p_product_id and community_id = p_community_id and is_active;
  if not found then
    raise exception using errcode = 'P0002', message = 'PRODUCT_NOT_FOUND';
  end if;
end;
$$;
revoke execute on function public.member_delete_empty_product(uuid, uuid) from public, anon;
grant execute on function public.member_delete_empty_product(uuid, uuid) to authenticated;
