-- Non-destructive emergency shutdown for the BRVM Edge role only.
begin;
revoke execute on function sirax_brvm_admin.sirax_brvm_admin_command(uuid, uuid, text, uuid, text, integer, text)
    from sirax_brvm_admin_edge;
alter role sirax_brvm_admin_edge nologin password null;
commit;
