-- Velvet & Blade booking database for Supabase
-- Run this entire file in Supabase Dashboard > SQL Editor > New query.
-- Prices are stored in KES. Times use the database timezone (configure your salon timezone consistently).

create extension if not exists pgcrypto;

create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null check (char_length(customer_name) between 1 and 80),
  phone text not null check (char_length(phone) between 5 and 25),
  email text,
  service_id text not null,
  service_name text not null,
  stylist text not null default 'No preference',
  appointment_date date not null,
  start_time time not null,
  price_kes integer not null check (price_kes >= 0),
  duration_minutes integer not null check (duration_minutes > 0),
  notes text,
  status text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.booking_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists bookings_date_time_idx
  on public.bookings (appointment_date, start_time);

-- Do not allow two active bookings to start at the same date/time.
create unique index if not exists bookings_no_duplicate_start
  on public.bookings (appointment_date, start_time)
  where status = 'confirmed';

alter table public.bookings enable row level security;
alter table public.booking_admins enable row level security;

-- Helper function: only allow logged-in users explicitly added to booking_admins.
create or replace function public.is_booking_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.booking_admins
    where user_id = (select auth.uid())
  );
$$;

revoke all on function public.is_booking_admin() from public;
grant execute on function public.is_booking_admin() to authenticated;

-- Visitors can create bookings but cannot read customer data.
drop policy if exists "Anyone can create a booking" on public.bookings;
create policy "Anyone can create a booking"
on public.bookings for insert
to anon, authenticated
with check (
  char_length(customer_name) between 1 and 80
  and char_length(phone) between 5 and 25
  and status = 'confirmed'
  and appointment_date >= current_date
);

-- Only approved admins can view, update, or delete booking records.
drop policy if exists "Admins can read bookings" on public.bookings;
create policy "Admins can read bookings"
on public.bookings for select
to authenticated
using (public.is_booking_admin());

drop policy if exists "Admins can update bookings" on public.bookings;
create policy "Admins can update bookings"
on public.bookings for update
to authenticated
using (public.is_booking_admin())
with check (public.is_booking_admin());

drop policy if exists "Admins can delete bookings" on public.bookings;
create policy "Admins can delete bookings"
on public.bookings for delete
to authenticated
using (public.is_booking_admin());

-- Admin allowlist itself is not publicly readable or writable.
drop policy if exists "Admins can read admin list" on public.booking_admins;
create policy "Admins can read admin list"
on public.booking_admins for select
to authenticated
using (user_id = (select auth.uid()));

-- A public RPC exposes only the booked start times for a requested date,
-- not names, phone numbers, email addresses, or notes.
create or replace function public.get_booked_slots(p_date date)
returns table(start_time time)
language sql
stable
security definer
set search_path = ''
as $$
  select b.start_time
  from public.bookings b
  where b.appointment_date = p_date
    and b.status = 'confirmed';
$$;

revoke all on function public.get_booked_slots(date) from public;
grant execute on function public.get_booked_slots(date) to anon, authenticated;

-- After you create an admin account in Supabase Authentication > Users,
-- copy its user UUID and run this in SQL Editor:
-- insert into public.booking_admins (user_id) values ('PASTE-ADMIN-USER-UUID-HERE');
