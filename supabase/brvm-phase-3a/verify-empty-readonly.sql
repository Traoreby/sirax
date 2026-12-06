select
    not exists (select from sirax_brvm_admin.memberships) as empty_memberships,
    not exists (select from sirax_brvm_admin.audit_events) as empty_audit;
