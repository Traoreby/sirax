-- Candidate for explicit local installation only. No objects in public or sirax_private.
begin;
create schema if not exists sirax_brvm_simulation;
revoke all on schema sirax_brvm_simulation from public;
create table if not exists sirax_brvm_simulation.clock (
    id integer primary key check (id = 1),
    at timestamptz not null,
    state jsonb not null,
    config jsonb not null
);
create table if not exists sirax_brvm_simulation.ticks (
    at timestamptz primary key,
    session_date date not null,
    composite_cents integer not null check (composite_cents > 0),
    check ((at at time zone 'UTC')::date = session_date)
);
create table if not exists sirax_brvm_simulation.quotes (
    at timestamptz not null references sirax_brvm_simulation.ticks(at),
    symbol text not null,
    price integer not null check (price > 0),
    liquidity integer not null check (liquidity >= 0),
    primary key (at, symbol)
);
create index if not exists simulation_ticks_session on sirax_brvm_simulation.ticks (session_date desc, at);
alter table sirax_brvm_simulation.clock enable row level security;
alter table sirax_brvm_simulation.ticks enable row level security;
alter table sirax_brvm_simulation.quotes enable row level security;
revoke all on all tables in schema sirax_brvm_simulation from public;
commit;
