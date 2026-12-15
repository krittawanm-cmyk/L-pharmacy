-- L Pharmacy Scheduler schema (Supabase / PostgreSQL)
create extension if not exists btree_gist;

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner')) -- extend later: 'manager','staff'
);

create table employees (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table branches (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) > 0),
  color text not null default '#64748b',
  open_time time not null default '09:00',
  close_time time not null default '22:00',
  is_active boolean not null default true,
  check (open_time < close_time)
);

-- Exactly 2 shifts per branch. Overlap at handover is ALLOWED (option A).
create table shifts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references branches(id),
  slot smallint not null check (slot in (1,2)),
  label text not null,
  start_time time not null,
  end_time time not null,
  check (start_time < end_time),
  unique (branch_id, slot)
);

-- One employee per shift per day. History kept (no cascade deletes).
create table assignments (
  id uuid primary key default gen_random_uuid(),
  work_date date not null,
  shift_id uuid not null references shifts(id),
  employee_id uuid not null references employees(id),
  created_at timestamptz not null default now(),
  unique (work_date, shift_id)
);
create index on assignments (work_date);
create index on assignments (employee_id, work_date);

create table leaves (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references employees(id),
  start_date date not null,
  end_date date not null,
  leave_type text not null check (leave_type in ('day_off','personal','sick','other')),
  note text,
  check (end_date >= start_date)
);

create table settings (key text primary key, value jsonb not null);
insert into settings values ('timezone', '"Asia/Bangkok"');

create table audit_log (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id),
  action text not null,
  details jsonb,
  override_reason text,
  created_at timestamptz not null default now()
);

-- Security: only signed-in owners can touch anything.
create or replace function is_owner() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'owner') $$;

do $$ declare t text; begin
  foreach t in array array['profiles','employees','branches','shifts','assignments','leaves','settings','audit_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy owner_all on %I for all using (is_owner()) with check (is_owner())', t);
  end loop;
end $$;

-- Seed data
insert into employees(name) values ('AumRx'),('BeamRx'),('JuggyRx'),('Joey'),('Tom'),('ANA'),('Pom'),('Ple'),('PP'),('Rosie');
insert into branches(name,color) values ('L','#2563eb'),('HC','#16a34a'),('KTB','#d97706'),('FP','#9333ea'),('SWD','#dc2626'),('Lucky','#0891b2');
insert into shifts(branch_id,slot,label,start_time,end_time)
  select id,1,'Morning','09:00'::time,'17:00'::time from branches
  union all select id,2,'Evening','16:00'::time,'22:00'::time from branches; -- 1h handover overlap, owner-configurable

-- Let signed-in users reach the tables through the API. RLS above still limits rows to owners.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
