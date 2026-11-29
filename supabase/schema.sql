-- ════════════════════════════════════════════════════════════════════════════
-- Alphapine & Aromatics — CMS schema for Supabase
-- Run once in Supabase → SQL Editor (then run seed.sql to load current content).
-- Safe to re-run: every statement is idempotent.
--
--   products      catalogue + product pages      public reads published rows
--   faqs          FAQ section                    public reads published rows
--   site_content  section copy & form settings   public read
--   leads         every form submission          public can only INSERT; admins manage
--   admins        who may use /admin, and as what: role 'admin' (full access) or 'employee'
--                 (view everything + reorder products/FAQs; no edits, no publishing)
--   admin_settings deploy hook, last publish     admins only
-- Email notifications for new submissions are in notifications.sql (run after this file).
-- ════════════════════════════════════════════════════════════════════════════

-- ── admins (CMS accounts) ──────────────────────────────────────────────────────
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
-- role: 'admin' = full access; 'employee' = view + reorder only. Existing accounts stay admins.
alter table public.admins add column if not exists role text not null default 'admin';
do $$ begin
  alter table public.admins add constraint admins_role_check check (role in ('admin', 'employee'));
exception when duplicate_object then null; end $$;

-- true when the signed-in user is a CMS admin (full access)
create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid() and role = 'admin');
$$;
-- true for any CMS account (admin or employee)
create or replace function public.is_staff()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
-- the signed-in user's CMS role ('admin' / 'employee'), or null
create or replace function public.my_role()
returns text
language sql stable security definer
set search_path = public
as $$
  select role from public.admins where user_id = auth.uid();
$$;
revoke all on function public.is_admin(), public.is_staff(), public.my_role() from public;
grant execute on function public.is_admin(), public.is_staff(), public.my_role() to anon, authenticated;

-- ── updated_at helper ───────────────────────────────────────────────────────
create or replace function public.touch_updated_at()
returns trigger language plpgsql
set search_path = public
as $$ begin new.updated_at := now(); return new; end $$;

-- ── products ────────────────────────────────────────────────────────────────
-- `data` holds one product object with exactly the shape of src/data/products.mjs.
create table if not exists public.products (
  slug       text primary key check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  sort_order integer not null default 0,
  published  boolean not null default true,
  data       jsonb   not null check (jsonb_typeof(data) = 'object' and data->>'slug' = slug),
  updated_at timestamptz not null default now()
);
create index if not exists products_order_idx on public.products (sort_order);

-- ── faqs ────────────────────────────────────────────────────────────────────
create table if not exists public.faqs (
  id         bigint generated always as identity primary key,
  question   text not null check (char_length(question) between 1 and 500),
  answer     text not null check (char_length(answer) between 1 and 5000),
  sort_order integer not null default 0,
  published  boolean not null default true,
  updated_at timestamptz not null default now()
);
create index if not exists faqs_order_idx on public.faqs (sort_order);

-- ── site_content ────────────────────────────────────────────────────────────
-- keys: catalogue, faq_section, quote_form, contact_form, tds_form, forms_common
create table if not exists public.site_content (
  key        text primary key check (key ~ '^[a-z_]+$'),
  value      jsonb not null check (jsonb_typeof(value) = 'object'),
  updated_at timestamptz not null default now()
);

-- ── leads (form submissions) ────────────────────────────────────────────────
create table if not exists public.leads (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  form         text not null check (form in ('quote', 'contact', 'tds-msds')),
  name         text not null check (char_length(name) between 1 and 200),
  email        text not null check (char_length(email) between 3 and 320 and email like '%_@_%'),
  company      text check (char_length(company) <= 200),
  phone        text check (char_length(phone) <= 60),
  country      text check (char_length(country) <= 100),
  inquiry_type text check (char_length(inquiry_type) <= 100),
  product      text check (char_length(product) <= 200),
  grade        text check (char_length(grade) <= 200),
  qty          text check (char_length(qty) <= 100),
  document     text check (char_length(document) <= 40),
  message      text check (char_length(message) <= 5000),
  page         text check (char_length(page) <= 300),
  consent      boolean,
  -- admin-only fields (the public cannot set these: see column grants below)
  status       text not null default 'new' check (status in ('new', 'in_progress', 'responded', 'closed', 'spam')),
  notes        text check (char_length(notes) <= 10000),
  updated_at   timestamptz not null default now()
);
create index if not exists leads_created_idx on public.leads (created_at desc);
create index if not exists leads_status_idx  on public.leads (status);
create index if not exists leads_form_idx    on public.leads (form);

-- ── admin_settings ──────────────────────────────────────────────────────────
-- keys: deploy_hook_url (Vercel Deploy Hook), last_published_at
create table if not exists public.admin_settings (
  key        text primary key,
  value      text,
  updated_at timestamptz not null default now()
);

-- ── employees: reorder only ─────────────────────────────────────────────────
-- An update by a signed-in non-admin may change nothing but sort_order. Updates run from the
-- SQL Editor / service role (no signed-in user) are not affected.
create or replace function public.staff_reorder_only()
returns trigger language plpgsql
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then return new; end if;
  if (to_jsonb(new) - 'sort_order' - 'updated_at') is distinct from (to_jsonb(old) - 'sort_order' - 'updated_at') then
    raise exception 'Employees have view-only access: only the order can be changed' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_reorder_only on public.products;
create trigger guard_reorder_only before update on public.products for each row execute function public.staff_reorder_only();
drop trigger if exists guard_reorder_only on public.faqs;
create trigger guard_reorder_only before update on public.faqs for each row execute function public.staff_reorder_only();

-- ── updated_at triggers ─────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['products', 'faqs', 'site_content', 'leads', 'admin_settings'] loop
    execute format('drop trigger if exists touch_%1$s on public.%1$I', t);
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ════════════════════════════ access rules (RLS) ════════════════════════════
alter table public.admins         enable row level security;
alter table public.products       enable row level security;
alter table public.faqs           enable row level security;
alter table public.site_content   enable row level security;
alter table public.leads          enable row level security;
alter table public.admin_settings enable row level security;

-- table privileges: RLS below decides which rows
revoke all on public.admins, public.products, public.faqs, public.site_content, public.leads, public.admin_settings from anon, authenticated;
grant select on public.products, public.faqs, public.site_content to anon, authenticated;
grant insert, update, delete on public.products, public.faqs, public.site_content to authenticated;
grant select, update, delete on public.leads to authenticated;
grant select, insert, update, delete on public.admin_settings to authenticated;
grant select on public.admins to authenticated;
-- the public may insert leads, and only into these columns (never status / notes / id)
grant insert (form, name, email, company, phone, country, inquiry_type, product, grade, qty, document, message, page, consent)
  on public.leads to anon, authenticated;

-- products / faqs: everyone reads published rows; staff read all; admins create / delete;
-- staff may update, but the guard_reorder_only trigger limits employees to sort_order
drop policy if exists products_admin_write on public.products;   -- replaced (pre-roles schema)
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products for select using (published or public.is_staff());
drop policy if exists products_admin_insert on public.products;
create policy products_admin_insert on public.products for insert to authenticated with check (public.is_admin());
drop policy if exists products_staff_update on public.products;
create policy products_staff_update on public.products for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists products_admin_delete on public.products;
create policy products_admin_delete on public.products for delete to authenticated using (public.is_admin());

drop policy if exists faqs_admin_write on public.faqs;            -- replaced (pre-roles schema)
drop policy if exists faqs_public_read on public.faqs;
create policy faqs_public_read on public.faqs for select using (published or public.is_staff());
drop policy if exists faqs_admin_insert on public.faqs;
create policy faqs_admin_insert on public.faqs for insert to authenticated with check (public.is_admin());
drop policy if exists faqs_staff_update on public.faqs;
create policy faqs_staff_update on public.faqs for update to authenticated using (public.is_staff()) with check (public.is_staff());
drop policy if exists faqs_admin_delete on public.faqs;
create policy faqs_admin_delete on public.faqs for delete to authenticated using (public.is_admin());

drop policy if exists content_public_read on public.site_content;
create policy content_public_read on public.site_content for select using (true);
drop policy if exists content_admin_write on public.site_content;
create policy content_admin_write on public.site_content for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- leads: anyone can submit; staff can read; only admins can update or delete
drop policy if exists leads_public_insert on public.leads;
create policy leads_public_insert on public.leads for insert to anon, authenticated with check (status = 'new' and notes is null);
drop policy if exists leads_admin_read on public.leads;
create policy leads_admin_read on public.leads for select to authenticated using (public.is_staff());
drop policy if exists leads_admin_update on public.leads;
create policy leads_admin_update on public.leads for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists leads_admin_delete on public.leads;
create policy leads_admin_delete on public.leads for delete to authenticated using (public.is_admin());

-- admins: admins see every account; an employee sees only their own row
drop policy if exists admins_admin_read on public.admins;
create policy admins_admin_read on public.admins for select to authenticated using (public.is_admin() or user_id = auth.uid());

-- admin_settings: admins have full access; employees can read everything except the deploy hook
-- and may record the time of an edit (last_edit_at) after reordering
drop policy if exists settings_admin_all on public.admin_settings;   -- replaced (pre-roles schema)
drop policy if exists settings_staff_read on public.admin_settings;
create policy settings_staff_read on public.admin_settings for select to authenticated using (public.is_admin() or (public.is_staff() and key <> 'deploy_hook_url'));
drop policy if exists settings_staff_insert on public.admin_settings;
create policy settings_staff_insert on public.admin_settings for insert to authenticated with check (public.is_admin() or (public.is_staff() and key = 'last_edit_at'));
drop policy if exists settings_staff_update on public.admin_settings;
create policy settings_staff_update on public.admin_settings for update to authenticated using (public.is_admin() or (public.is_staff() and key = 'last_edit_at')) with check (public.is_admin() or (public.is_staff() and key = 'last_edit_at'));
drop policy if exists settings_admin_delete on public.admin_settings;
create policy settings_admin_delete on public.admin_settings for delete to authenticated using (public.is_admin());
