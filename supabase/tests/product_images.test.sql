begin;
select plan(16);

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.communities (id, name, slug) values
  ('cccccccc-0000-4000-8000-000000000001', 'Image test', 'image-test'),
  ('cccccccc-0000-4000-8000-000000000002', 'Other community', 'image-test-other');
insert into public.memberships (community_id, user_id, role) values
  ('cccccccc-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'MEMBER');
insert into public.categories (id, community_id, name, slug) values
  ('cccccccc-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000001', 'Snacks', 'snacks');
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);

create temporary table image_test_ids (product uuid);
insert into image_test_ids
select (public.member_create_product_with_visuals(
  'cccccccc-0000-4000-8000-000000000001', 'Test snack', '', 'Snacks',
  'WHOLE_UNIT', 1, 'unit', 1, 1, null, null, array[]::text[]
)->>'product_id')::uuid;
insert into public.snack_requests (community_id, product_id, requested_name, status)
values
  ('cccccccc-0000-4000-8000-000000000001', null, 'Test snack', 'OPEN'),
  ('cccccccc-0000-4000-8000-000000000001', (select product from image_test_ids), 'Linked wish', 'PLANNED'),
  ('cccccccc-0000-4000-8000-000000000001', null, 'Other snack', 'OPEN');

select lives_ok(
  $$select public.member_update_product_image('cccccccc-0000-4000-8000-000000000001', product, 'data:image/jpeg;base64,AAAA') from image_test_ids$$,
  'member can attach a custom image');
select is((select image_path from public.products where id = (select product from image_test_ids)), 'data:image/jpeg;base64,AAAA', 'image is stored');
select lives_ok(
  $$select public.member_update_product_image('cccccccc-0000-4000-8000-000000000001', product, null) from image_test_ids$$,
  'member can remove the image');
select throws_ok(
  $$select public.member_update_product_image('cccccccc-0000-4000-8000-000000000001', product, 'https://example.com/tracking-pixel.png') from image_test_ids$$,
  '23514', null, 'external image URLs are rejected');
select throws_ok(
  $$select public.member_update_product_image('cccccccc-0000-4000-8000-000000000001', product, 'data:image/png;base64,' || repeat('a', 400001)) from image_test_ids$$,
  '23514', null, 'oversized images are rejected');
select throws_ok(
  $$select public.member_delete_empty_product('cccccccc-0000-4000-8000-000000000001', product) from image_test_ids$$,
  'P0001', 'PRODUCT_NOT_EMPTY', 'products with sealed stock cannot be deleted');
select lives_ok(
  $$select public.consume_whole_units('cccccccc-0000-4000-8000-000000000001', product, 1, 'dddddddd-0000-4000-8000-000000000001') from image_test_ids$$,
  'stock can be emptied');
select lives_ok(
  $$select public.member_delete_empty_product('cccccccc-0000-4000-8000-000000000001', product) from image_test_ids$$,
  'empty product can be deleted');
select is((select is_active from public.products where id = (select product from image_test_ids)), false, 'deletion soft-deletes the product');
select is((select count(*) from public.snack_requests where community_id = 'cccccccc-0000-4000-8000-000000000001' and status = 'ARCHIVED'), 2::bigint, 'matching and linked snack wishes are archived');
select is((select status::text from public.snack_requests where community_id = 'cccccccc-0000-4000-8000-000000000001' and requested_name = 'Other snack'), 'OPEN', 'unrelated snack wishes remain visible');
select throws_ok(
  $$select public.member_delete_empty_product('cccccccc-0000-4000-8000-000000000001', product) from image_test_ids$$,
  'P0002', 'PRODUCT_NOT_FOUND', 'deleted products cannot be deleted again');
select throws_ok(
  $$select public.member_update_product_image('cccccccc-0000-4000-8000-000000000002', product, null) from image_test_ids$$,
  '42501', 'UNAUTHORIZED', 'cannot edit through another community');
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
select throws_ok(
  $$select public.member_update_product_image('cccccccc-0000-4000-8000-000000000001', product, null) from image_test_ids$$,
  '42501', 'UNAUTHORIZED', 'non-members cannot attach images');
select throws_ok(
  $$select public.member_delete_empty_product('cccccccc-0000-4000-8000-000000000001', product) from image_test_ids$$,
  '42501', 'UNAUTHORIZED', 'non-members cannot delete products');
select ok(has_function_privilege('authenticated', 'public.member_delete_empty_product(uuid, uuid)', 'EXECUTE'), 'authenticated can execute product deletion RPC');

select * from finish();
rollback;
