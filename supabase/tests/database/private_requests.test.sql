begin;

create extension if not exists pgtap with schema extensions;
grant usage on schema extensions to sirax_transfer;
set local search_path = extensions, public, pg_catalog;
select plan(19);

insert into auth.users (id, email) values
    ('00000000-0000-4000-8000-000000000001', 'a@example.invalid'),
    ('00000000-0000-4000-8000-000000000002', 'b@example.invalid');

insert into sirax_private.transfer_requests (id, user_id, locale, purpose) values
    ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'fr', 'personal'),
    ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002', 'en', 'studies');

insert into sirax_private.contact_requests (id, locale, name, email, subject, message)
values ('20000000-0000-4000-8000-000000000001', 'fr', 'Test', 'contact@example.invalid', 'Test', 'Test');

select ok(
    (select count(*) = 4 and bool_and(relrowsecurity and relforcerowsecurity)
     from pg_class where relnamespace = 'sirax_private'::regnamespace and relkind = 'r'),
    'RLS is enabled and forced on all four tables'
);
select ok(
    (select not rolcanlogin and not rolbypassrls and not rolsuper from pg_roles where rolname = 'sirax_transfer'),
    'The transfer role is provisioned without login or RLS bypass'
);
select ok(not has_schema_privilege('anon', 'sirax_private', 'USAGE'), 'anon has no schema access');
select ok(not has_schema_privilege('authenticated', 'sirax_private', 'USAGE'), 'authenticated has no schema access');
select ok(not has_schema_privilege('service_role', 'sirax_private', 'USAGE'), 'service_role has no schema grant');

set local role sirax_transfer;
select is(current_user::text, 'sirax_transfer', 'Row checks run as the technical role');
select is((select count(*) from sirax_private.transfer_requests), 0::bigint, 'No identity gives no rows');
select throws_ok(
    $$insert into sirax_private.transfer_requests (user_id, locale, purpose) values
      ('00000000-0000-4000-8000-000000000001', 'fr', 'personal')$$,
    '42501', null, 'No identity prevents insertion'
);

do $$ begin
    perform set_config('sirax.user_id', '00000000-0000-4000-8000-000000000001', true);
end $$;
select is((select count(*) from sirax_private.transfer_requests), 1::bigint, 'A sees only one record');
select is((select id from sirax_private.transfer_requests),
    '10000000-0000-4000-8000-000000000001'::uuid, 'A sees the request owned by A');
select is(
    (select count(*) from sirax_private.transfer_requests where id = '10000000-0000-4000-8000-000000000002'),
    0::bigint, 'A cannot read the request owned by B even with its identifier'
);
select throws_ok(
    $$insert into sirax_private.transfer_requests (user_id, locale, purpose) values
      ('00000000-0000-4000-8000-000000000002', 'fr', 'personal')$$,
    '42501', null, 'A cannot insert a request on behalf of B'
);
select lives_ok(
    $$insert into sirax_private.transfer_requests (user_id, locale, purpose) values
      ('00000000-0000-4000-8000-000000000001', 'fr', 'personal')$$,
    'A can insert their own request'
);
select throws_ok($$update sirax_private.transfer_requests set locale = 'en'$$,
    '42501', null, 'The transfer role cannot update requests');
select throws_ok($$delete from sirax_private.transfer_requests$$,
    '42501', null, 'The transfer role cannot delete requests');

reset role;
select throws_ok($$insert into sirax_private.notification_logs default values$$,
    '23514', null, 'A notification cannot have zero requests');
select throws_ok(
    $$insert into sirax_private.notification_logs (contact_request_id, transfer_request_id)
      values ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001')$$,
    '23514', null, 'A notification cannot have two requests'
);
select throws_ok(
    $$insert into sirax_private.notification_logs (contact_request_id)
      values ('20000000-0000-4000-8000-000000000002')$$,
    '23503', null, 'The single request must exist'
);
select lives_ok(
    $$insert into sirax_private.notification_logs (transfer_request_id)
      values ('10000000-0000-4000-8000-000000000001')$$,
    'One existing request is accepted'
);

select * from finish();
rollback;
