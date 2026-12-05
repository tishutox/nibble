alter table public.products
  add column icon_key text,
  add column labels text[] not null default '{}',
  add constraint products_icon_key_valid check (icon_key is null or icon_key = any (array[
    'package', 'paper-bag', 'meal-box', 'can', 'can-soda', 'bottle-plastic', 'bottle-wine',
    'carton', 'jar', 'barrel', 'cup-soda', 'cup-to-go', 'mug-teabag', 'coffee-bean',
    'bowl-chopsticks', 'banana', 'chocolate-bar', 'cookie', 'croissant', 'candy-cane',
    'cake', 'cupcake', 'dessert', 'donut', 'egg', 'fruit', 'grape', 'lemon', 'lollipop',
    'pancakes', 'pepper-chilli', 'popcorn', 'pretzel', 'soup', 'waffle', 'nut', 'wheat',
    'fish-symbol', 'drumstick'
  ])),
  add constraint products_labels_valid check (
    cardinality(labels) <= 11 and coalesce(array_ndims(labels), 1) = 1
    and labels <@ array['pork', 'beef', 'poultry', 'fish', 'egg', 'milk', 'nuts', 'wheat', 'nut-free', 'gluten-free', 'vegan']::text[]
  );

grant select (icon_key, labels) on public.products to authenticated;

create function public.member_update_product_visuals(
  p_community_id uuid, p_product_id uuid, p_icon_key text, p_labels text[]
)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or not public.is_community_member(p_community_id) then
    raise exception using errcode = '42501', message = 'UNAUTHORIZED';
  end if;
  update public.products set icon_key = p_icon_key, labels = p_labels
    where id = p_product_id and community_id = p_community_id and is_active;
  if not found then
    raise exception using errcode = 'P0002', message = 'PRODUCT_NOT_FOUND';
  end if;
end;
$$;
revoke execute on function public.member_update_product_visuals(uuid, uuid, text, text[]) from public, anon;
grant execute on function public.member_update_product_visuals(uuid, uuid, text, text[]) to authenticated;

create function public.member_create_product_with_visuals(
  p_community_id uuid, p_name text, p_brand text, p_category_name text,
  p_tracking_method public.tracking_method, p_package_capacity numeric, p_unit_of_measure text,
  p_quantity integer, p_minimum_sealed_stock integer, p_contributor_name text,
  p_icon_key text, p_labels text[]
)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_result jsonb;
begin
  v_result := public.member_create_product_with_contributor(
    p_community_id, p_name, p_brand, p_category_name, p_tracking_method,
    p_package_capacity, p_unit_of_measure, p_quantity, p_minimum_sealed_stock, p_contributor_name
  );
  perform public.member_update_product_visuals(p_community_id, (v_result->>'product_id')::uuid, p_icon_key, p_labels);
  return v_result;
end;
$$;
revoke execute on function public.member_create_product_with_visuals(uuid, text, text, text, public.tracking_method, numeric, text, integer, integer, text, text, text[]) from public, anon;
grant execute on function public.member_create_product_with_visuals(uuid, text, text, text, public.tracking_method, numeric, text, integer, integer, text, text, text[]) to authenticated;
