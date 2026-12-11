begin;

create extension if not exists pgtap with schema extensions;
set local search_path to public, extensions;

select plan(1);

select is(
  obj_description('public'::regnamespace, 'pg_namespace'),
  'HomeHQ application schema',
  'The Foundation migration has been applied'
);

select * from finish();

rollback;
