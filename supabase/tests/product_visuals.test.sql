begin;
select plan(17);

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.communities (id, name, slug) values
  ('cccccccc-0000-4000-8000-000000000001', 'Visual test', 'visual-test'),
  ('cccccccc-0000-4000-8000-000000000002', 'Other community', 'visual-test-other');
insert into public.memberships (community_id, user_id, role) values
  ('cccccccc-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'MEMBER');
insert into public.categories (id, community_id, name, slug) values
  ('cccccccc-0000-4000-8000-000000000003', 'cccccccc-0000-4000-8000-000000000001', 'Snacks', 'snacks');
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);

create temporary table visual_test_ids (product uuid);
insert into visual_test_ids
select (public.member_create_product_with_visuals(
  'cccccccc-0000-4000-8000-000000000001', 'Test drink', '', 'Snacks',
  'WHOLE_UNIT', 1, 'unit', 2, 1, 'Anna', 'can-soda', array['vegan', 'nuts']
)->>'product_id')::uuid;
select is((select icon_key from public.products where id = (select product from visual_test_ids)), 'can-soda', 'creation stores icon');
select is((select labels from public.products where id = (select product from visual_test_ids)), array['vegan', 'nuts'], 'creation stores labels');
select is((select public_contributor_name from public.stock_batches where product_id = (select product from visual_test_ids)), 'Anna', 'creation retains contributor');
select lives_ok(
  $$select public.member_update_product_visuals('cccccccc-0000-4000-8000-000000000001', product, 'bottle-plastic', array['pork']) from visual_test_ids$$,
  'member can edit an existing product');
select is((select labels from public.products where id = (select product from visual_test_ids)), array['pork'], 'edit replaces labels');
select lives_ok(
  $$select public.member_update_product_visuals('cccccccc-0000-4000-8000-000000000001', product, null, array['honey']) from visual_test_ids$$,
  'member can select the honey label');
select is((select labels from public.products where id = (select product from visual_test_ids)), array['honey'], 'honey label is stored');
select lives_ok(
  $$select public.member_update_product_visuals('cccccccc-0000-4000-8000-000000000001', product, null, array[]::text[]) from visual_test_ids$$,
  'member can clear icon and labels');
select is((select labels from public.products where id = (select product from visual_test_ids)), array[]::text[], 'empty labels remain empty');
select throws_ok(
  $$select public.member_update_product_visuals('cccccccc-0000-4000-8000-000000000001', product, 'missing-icon', array['vegan']) from visual_test_ids$$,
  '23514', null, 'invalid icons are rejected');
select throws_ok(
  $$select public.member_update_product_visuals('cccccccc-0000-4000-8000-000000000001', product, null, array['unknown']) from visual_test_ids$$,
  '23514', null, 'unknown labels are rejected');
select throws_ok(
  $$select public.member_create_product_with_visuals('cccccccc-0000-4000-8000-000000000001', 'Invalid snack', '', 'Snacks',
    'WHOLE_UNIT', 1, 'unit', 1, 0, 'Anna', null, array['unknown'])$$,
  '23514', null, 'invalid creation is rejected');
select is((select count(*) from public.products where name = 'Invalid snack'), 0::bigint, 'invalid creation rolls back product and stock');
select ok(has_column_privilege('authenticated', 'public.products', 'labels', 'SELECT'), 'authenticated has label select privilege');
select ok(not has_table_privilege('authenticated', 'public.products', 'UPDATE'), 'direct product updates remain denied');
select throws_ok(
  $$select public.member_update_product_visuals('cccccccc-0000-4000-8000-000000000002', product, null, array[]::text[]) from visual_test_ids$$,
  '42501', 'UNAUTHORIZED', 'cannot edit through another community');
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
select throws_ok(
  $$select public.member_update_product_visuals('cccccccc-0000-4000-8000-000000000001', product, null, array[]::text[]) from visual_test_ids$$,
  '42501', 'UNAUTHORIZED', 'non-members cannot edit products');

select * from finish();
rollback;
