-- Run after both migrations on an isolated database. All fixtures roll back.
begin;
insert into auth.users(id) values
    ('10000000-0000-4000-8000-000000000001'),
    ('10000000-0000-4000-8000-000000000002');

set local role service_role;
do $$
declare
    contact uuid := '20000000-0000-4000-8000-000000000001';
    consultation uuid := '20000000-0000-4000-8000-000000000002';
    transfer uuid := '20000000-0000-4000-8000-000000000003';
    a uuid := '10000000-0000-4000-8000-000000000001';
    b uuid := '10000000-0000-4000-8000-000000000002';
    contact_payload jsonb := '{"name":"SIRAX fixture","email":"hello@example.invalid","subject":"subject","message":"message"}';
    transfer_payload jsonb := '{"from":"SN","to":"IN","send":"XOF","receive":"INR","amount":"100","purpose":"studies"}';
    job jsonb;
    request_status jsonb;
begin
    if public.sirax_submit_request('contact', contact, 'fr', contact_payload, null) is distinct from contact or
       public.sirax_submit_request('contact', contact, 'fr', contact_payload, null) is distinct from contact then
        raise exception 'contact insert or idempotent replay failed';
    end if;
    begin
        perform public.sirax_submit_request('contact', contact, 'fr', contact_payload || '{"message":"different"}', null);
        raise exception 'an idempotency conflict was accepted';
    exception when unique_violation then null;
    end;
    if public.sirax_submit_request('consultation', consultation, 'en', contact_payload - 'subject', null) is distinct from consultation then
        raise exception 'consultation insert failed';
    end if;
    begin
        perform public.sirax_submit_request('transfer', transfer, 'fr', transfer_payload, null);
        raise exception 'unauthenticated transfer was accepted';
    exception when insufficient_privilege then null;
    end;
    if public.sirax_submit_request('transfer', transfer, 'fr', transfer_payload, a) is distinct from transfer then
        raise exception 'authenticated transfer insert failed';
    end if;
    if public.sirax_read_transfer(transfer, b) is not null then raise exception 'cross-user access'; end if;
    request_status := public.sirax_read_transfer(transfer, a);
    if request_status->>'status' is distinct from 'pending_review' or request_status->>'notification' is distinct from 'pending' then
        raise exception 'unexpected initial request status';
    end if;
    for i in 1..3 loop
        job := public.sirax_claim_notification();
        if job is null then raise exception 'missing notification'; end if;
        if public.sirax_finish_notification((job->>'id')::uuid, '00000000-0000-0000-0000-000000000000', 'sent') then
            raise exception 'wrong lease was accepted';
        end if;
        if not public.sirax_finish_notification((job->>'id')::uuid, (job->>'lease_id')::uuid, 'sent') then
            raise exception 'valid lease rejected';
        end if;
    end loop;
    if public.sirax_claim_notification() is not null then raise exception 'duplicate notification'; end if;
    if public.sirax_read_transfer(transfer, a)->>'notification' is distinct from 'sent' then
        raise exception 'notification status not persisted';
    end if;
end;
$$;
reset role;

do $$
begin
    if has_function_privilege('anon', 'public.sirax_submit_request(text,uuid,text,jsonb,uuid)', 'EXECUTE')
      or has_function_privilege('authenticated', 'public.sirax_read_transfer(uuid,uuid)', 'EXECUTE')
      or has_schema_privilege('authenticated', 'sirax_private', 'USAGE') then
        raise exception 'browser roles can bypass the Edge Functions';
    end if;
    if (select amount from sirax_private.transfer_requests where id = '20000000-0000-4000-8000-000000000003') is distinct from 100 then
        raise exception 'requested amount not stored accurately';
    end if;
end;
$$;
rollback;
