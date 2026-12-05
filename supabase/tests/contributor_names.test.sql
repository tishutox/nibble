begin;
select plan(10);

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.communities (id, name, slug)
values ('bbbbbbbb-0000-4000-8000-000000000001', 'Contributor test', 'contributor-test');
insert into public.memberships (community_id, user_id, role)
values ('bbbbbbbb-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'MEMBER');
insert into public.categories (id, community_id, name, slug)
values ('bbbbbbbb-0000-4000-8000-000000000002', 'bbbbbbbb-0000-4000-8000-000000000001', 'Snacks', 'snacks');
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);

create temporary table contributor_test_ids (product uuid, batch uuid);
insert into contributor_test_ids (product)
select (public.member_create_product_with_contributor(
  'bbbbbbbb-0000-4000-8000-000000000001', 'Test snack', '', 'Snacks',
  'PIECE_BASED', 15, 'pieces', 1, 1, '  Anna  '
)->>'product_id')::uuid;
select is((select public_contributor_name from public.stock_batches where product_id = (select product from contributor_test_ids)), 'Anna', 'product creation stores the trimmed name on the initial batch');
select is((select contributor_display_name from public.contributions where id =
  (select contribution_id from public.stock_batches where product_id = (select product from contributor_test_ids))),
  'Anna', 'product creation records the contribution');
update contributor_test_ids set batch = (
  public.receive_stock_with_contributor('bbbbbbbb-0000-4000-8000-000000000001', product, 2, null,
    'bbbbbbbb-0000-4000-8000-000000000003', 18, '  Ben  ', null)->>'batch_id'
)::uuid;
select is((select public_contributor_name from public.stock_batches where id = (select batch from contributor_test_ids)), 'Ben', 'receipt stores its own contributor');
select is((select (public.receive_stock_with_contributor('bbbbbbbb-0000-4000-8000-000000000001', product, 2, null,
  'bbbbbbbb-0000-4000-8000-000000000003', 18, 'Ben', null)->>'batch_id')::uuid from contributor_test_ids),
  (select batch from contributor_test_ids), 'same receipt retry is idempotent');
select throws_ok(
  $$select public.receive_stock_with_contributor('bbbbbbbb-0000-4000-8000-000000000001', product, 2, null,
    'bbbbbbbb-0000-4000-8000-000000000003', 18, 'Other', null) from contributor_test_ids$$,
  '22023', 'IDEMPOTENCY_KEY_REUSED', 'receipt cannot be replayed with a different name');
select ok((select (public.receive_stock_with_contributor('bbbbbbbb-0000-4000-8000-000000000001', product, 1, null,
  'bbbbbbbb-0000-4000-8000-000000000004', 15, '   ', null)->>'ok')::boolean from contributor_test_ids), 'blank contributor is accepted');
select is((select count(*) from public.stock_batches where product_id = (select product from contributor_test_ids) and public_contributor_name is null), 1::bigint, 'blank contributor remains anonymous');
select throws_ok(
  $$select public.member_create_product_with_contributor('bbbbbbbb-0000-4000-8000-000000000001', 'Too long', '', 'Snacks',
    'PIECE_BASED', 15, 'pieces', 1, 1, repeat('x', 81))$$,
  '22023', 'CONTRIBUTOR_NAME_TOO_LONG', 'overlong contributor names are rejected');
select ok(has_column_privilege('authenticated', 'public.stock_batches', 'public_contributor_name', 'SELECT'), 'authenticated members can read public batch names');
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
select throws_ok(
  $$select public.member_create_product_with_contributor('bbbbbbbb-0000-4000-8000-000000000001', 'Forbidden', '', 'Snacks',
    'PIECE_BASED', 15, 'pieces', 1, 1, 'Person')$$,
  '42501', 'UNAUTHORIZED', 'non-members cannot create named products');

select * from finish();
rollback;
