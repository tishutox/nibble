begin;
select plan(8);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.products'::regclass),
  'product master data has row-level security enabled'
);
select ok(
  has_column_privilege('authenticated', 'public.products', 'name', 'SELECT'),
  'authenticated clients may read product names'
);
select ok(
  not has_table_privilege('authenticated', 'public.stock_batches', 'INSERT'),
  'members cannot insert sealed stock directly'
);
select ok(
  not has_table_privilege('authenticated', 'public.opened_packages', 'UPDATE'),
  'members cannot directly change opened packages'
);
select ok(
  not has_table_privilege('authenticated', 'public.stock_movements', 'UPDATE'),
  'members cannot update movement history'
);
select ok(
  not has_function_privilege('anon', 'public.consume_whole_units(uuid,uuid,integer,uuid)', 'EXECUTE'),
  'unauthenticated clients cannot execute inventory mutation RPCs'
);
select ok(
  has_function_privilege('authenticated', 'public.consume_whole_units(uuid,uuid,integer,uuid)', 'EXECUTE'),
  'authenticated members can invoke the guarded whole-unit RPC'
);
select ok(
  not has_table_privilege('authenticated', 'public.invitation_codes', 'SELECT'),
  'invitation hashes are not queryable by application clients'
);

select * from finish();
rollback;
