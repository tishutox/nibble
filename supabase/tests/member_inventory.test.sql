begin;
select plan(14);

insert into auth.users (id) values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');
insert into public.communities (id, name, slug)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'Feature test', 'feature-test');
insert into public.memberships (community_id, user_id, role)
values ('aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'MEMBER');
insert into public.categories (id, community_id, name, slug)
values ('aaaaaaaa-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Snacks', 'snacks');
select set_config('request.jwt.claim.sub', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', true);

select ok((public.member_create_product(
  'aaaaaaaa-0000-4000-8000-000000000001', 'Test snack', '', 'Snacks', 'PIECE_BASED', 15, 'pieces', 1, 1
)->>'ok')::boolean, 'member can create a product without approval');
select is((select count(*) from public.products where name = 'Test snack'), 1::bigint, 'product is immediately present');

create temporary table feature_test_ids (product uuid, batch uuid, request uuid);
insert into feature_test_ids (product) select id from public.products where name = 'Test snack';
update feature_test_ids set batch = (
  public.receive_stock_with_capacity('aaaaaaaa-0000-4000-8000-000000000001', product, 2, null,
    'aaaaaaaa-0000-4000-8000-000000000003', 18, null, true, null)->>'batch_id'
)::uuid;
select is((select package_capacity_snapshot from public.stock_batches where id = (select batch from feature_test_ids)), 18::numeric, 'receipt keeps its own package capacity');
select is((select remaining_sealed_quantity from public.stock_batches where id = (select batch from feature_test_ids)), 2, 'receipt records the package count');
select is(
  (select (public.receive_stock_with_capacity('aaaaaaaa-0000-4000-8000-000000000001', product, 2, null,
    'aaaaaaaa-0000-4000-8000-000000000003', 18, null, true, null)->>'batch_id')::uuid from feature_test_ids),
  (select batch from feature_test_ids), 'retry returns the same batch');
select throws_ok(
  $$select public.receive_stock_with_capacity('aaaaaaaa-0000-4000-8000-000000000001', product, 2, null,
    'aaaaaaaa-0000-4000-8000-000000000003', 15, null, true, null) from feature_test_ids$$,
  '22023', 'IDEMPOTENCY_KEY_REUSED', 'retry with another capacity is rejected');
select is(
  (select (public.open_and_consume_package('aaaaaaaa-0000-4000-8000-000000000001', product, 16,
    'aaaaaaaa-0000-4000-8000-000000000004', batch)->>'remaining')::numeric from feature_test_ids),
  2::numeric, 'opening and consuming uses the selected 18-piece batch');
select is(
  (select (public.open_package('aaaaaaaa-0000-4000-8000-000000000001', product,
    'aaaaaaaa-0000-4000-8000-000000000005', batch)->>'remaining')::numeric from feature_test_ids),
  18::numeric, 'opening without consuming uses the selected batch');

update feature_test_ids set request = (public.create_snack_request('aaaaaaaa-0000-4000-8000-000000000001', 'Test wish', null)->>'request_id')::uuid;
select is((select upvotes from public.request_vote_summary('aaaaaaaa-0000-4000-8000-000000000001') where request_id = (select request from feature_test_ids)), 1::bigint, 'new wish starts with creator upvote');
select ok((select (public.set_request_vote('aaaaaaaa-0000-4000-8000-000000000001', request, -1::smallint)->>'ok')::boolean from feature_test_ids), 'member changes their vote');
select is((select downvotes from public.request_vote_summary('aaaaaaaa-0000-4000-8000-000000000001') where request_id = (select request from feature_test_ids)), 1::bigint, 'changed vote is a downvote');
select ok((select (public.set_request_vote('aaaaaaaa-0000-4000-8000-000000000001', request, -1::smallint)->>'ok')::boolean from feature_test_ids), 'member removes their vote');
select is((select count(*) from public.request_vote_summary('aaaaaaaa-0000-4000-8000-000000000001') where request_id = (select request from feature_test_ids)), 0::bigint, 'removed vote is no longer counted');
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', true);
select throws_ok(
  $$select public.request_vote_summary('aaaaaaaa-0000-4000-8000-000000000001')$$,
  '42501', 'UNAUTHORIZED', 'non-members cannot read vote summaries');

select * from finish();
rollback;
