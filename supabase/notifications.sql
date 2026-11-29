-- Alphapine & Aromatics — email notifications for website form submissions
--
-- Every new row in public.leads (Request a Quote, contact / brochure form, TDS / MSDS form)
-- sends an email to the team through Resend (resend.com), straight from the database:
--   leads insert → trigger → pg_net HTTP request → Resend → company inboxes
--
-- • Runs after the submission is saved and never blocks or loses it: if email fails, the
--   response is still in the CMS and the failure is shown in CMS → Settings.
-- • The Resend API key is stored in Supabase Vault (encrypted). It is never sent to browsers;
--   the CMS can set it but not read it back.
-- • Recipients, sender and on/off live in admin_settings and are edited in CMS → Settings.
-- • Run this after schema.sql in Supabase → SQL Editor. Safe to run again.

create extension if not exists pg_net with schema extensions;

-- ── log of notification attempts (read through notification_status()) ─────────
create table if not exists public.notification_log (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  lead_id     bigint references public.leads (id) on delete set null,
  is_test     boolean not null default false,
  recipients  text,
  request_id  bigint,                 -- pg_net request id
  outcome     text not null,          -- queued | sent | error | skipped: <reason>
  http_status int,
  detail      text
);
create index if not exists notification_log_created_idx on public.notification_log (created_at desc);
alter table public.notification_log enable row level security;   -- no policies: no direct access
revoke all on public.notification_log from anon, authenticated;

-- defaults (kept if already set)
insert into public.admin_settings (key, value) values
  ('notify_enabled', 'true'),
  ('notify_to', 'reachus@alphapineandaromatics.com')
on conflict (key) do nothing;

create or replace function public.notify_esc(t text) returns text
language sql immutable
as $$
  select replace(replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;')
$$;

-- ── build and queue one email ─────────────────────────────────────────────────
create or replace function public.send_lead_email(l public.leads, is_test boolean default false)
returns text
language plpgsql security definer
set search_path = public
as $$
declare
  s       jsonb;
  api_key text;
  rcpts   text[];
  label   text;
  subj    text;
  rows    text := '';
  plain   text := '';
  f       record;
  site    text;
  reply   text;
  sender  text;
  req     bigint;
  lid     bigint := case when is_test then null else l.id end;
  email_re constant text := '^[^@[:space:]<>,;"]+@[^@[:space:]<>,;"]+\.[^@[:space:]<>,;"]+$';
begin
  delete from public.notification_log where created_at < now() - interval '180 days';
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into s
    from public.admin_settings where key in ('notify_enabled', 'notify_to', 'notify_from', 'site_url');

  if coalesce(s ->> 'notify_enabled', 'true') <> 'true' and not is_test then
    insert into public.notification_log (lead_id, outcome) values (lid, 'skipped: notifications are turned off');
    return 'skipped: notifications are turned off';
  end if;

  select decrypted_secret into api_key from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if coalesce(api_key, '') = '' then
    insert into public.notification_log (lead_id, is_test, outcome) values (lid, is_test, 'skipped: no Resend API key saved');
    return 'skipped: no Resend API key saved';
  end if;

  select array_agg(distinct lower(x)) into rcpts
    from regexp_split_to_table(coalesce(s ->> 'notify_to', ''), '[[:space:],;]+') x
   where x ~ email_re;
  if rcpts is null then
    insert into public.notification_log (lead_id, is_test, outcome) values (lid, is_test, 'skipped: no recipient addresses');
    return 'skipped: no recipient addresses';
  end if;
  rcpts := rcpts[1:50];

  -- protects the Resend quota if a bot floods the form API (responses are still saved)
  if not is_test and (select count(*) from public.notification_log
                       where created_at > now() - interval '1 hour' and request_id is not null) >= 60 then
    insert into public.notification_log (lead_id, outcome) values (lid, 'skipped: more than 60 emails in the last hour');
    return 'skipped: more than 60 emails in the last hour';
  end if;

  label := case l.form when 'quote' then 'Quote request' when 'tds-msds' then 'TDS / MSDS request' else 'Website enquiry' end;

  for f in
    select v.k, v.val from (values
      (1, 'Name', l.name), (2, 'Company', l.company), (3, 'Email', l.email), (4, 'Phone', l.phone),
      (5, 'Country', l.country), (6, 'Inquiry type', l.inquiry_type), (7, 'Product', l.product),
      (8, 'Grade', l.grade), (9, 'Quantity', l.qty), (10, 'Document', l.document),
      (11, 'Message', l.message), (12, 'Page', l.page)) v(n, k, val)
    where nullif(btrim(v.val), '') is not null
    order by v.n
  loop
    rows := rows || format(
      '<tr><td style="padding:8px 14px 8px 0;color:#66736d;font-size:13px;vertical-align:top;white-space:nowrap">%s</td>'
      '<td style="padding:8px 0;color:#1f3a34;font-size:14px;vertical-align:top">%s</td></tr>',
      f.k, replace(public.notify_esc(f.val), E'\n', '<br>'));
    plain := plain || f.k || ': ' || f.val || E'\n';
  end loop;

  subj := left(regexp_replace(
            case when is_test then '[Test] ' else '' end || label || ' – ' || l.name
            || coalesce(', ' || nullif(btrim(l.company), ''), '')
            || coalesce(' – ' || nullif(btrim(coalesce(l.product, l.inquiry_type)), ''), ''),
          '[[:cntrl:]]+', ' ', 'g'), 180);

  site := case when s ->> 'site_url' ~ '^https?://[^[:space:]"<>]+$' then rtrim(s ->> 'site_url', '/') end;
  reply := case when l.email ~ email_re then l.email end;
  sender := coalesce(nullif(btrim(s ->> 'notify_from'), ''), 'Alphapine Website <notifications@alphapineandaromatics.com>');

  req := net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || api_key)
               || case when is_test then '{}'::jsonb else jsonb_build_object('Idempotency-Key', 'lead-' || l.id) end,
    body := jsonb_build_object(
      'from', sender,
      'to', to_jsonb(rcpts),
      'subject', subj,
      'text', label || E'\n\n' || plain || E'\nReceived: '
              || to_char(coalesce(l.created_at, now()) at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH24:MI') || ' IST'
              || coalesce(E'\nAll responses: ' || site || '/admin/#responses', '')
              || case when reply is not null then E'\n\nReply to this email to answer the customer directly.' else '' end,
      'html',
        '<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#fbf8f2">'
        || '<p style="margin:0 0 4px;font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#c9742f">Alphapine &amp; Aromatics · website</p>'
        || '<h1 style="margin:0 0 18px;font-size:20px;color:#1f3a34">' || public.notify_esc(label) || '</h1>'
        || '<table style="border-collapse:collapse;width:100%;background:#fff;border:1px solid #e7e1d4;border-radius:8px;padding:6px 16px">' || rows || '</table>'
        || '<p style="margin:16px 0 0;font-size:13px;color:#66736d">Received '
        || to_char(coalesce(l.created_at, now()) at time zone 'Asia/Kolkata', 'DD Mon YYYY, HH24:MI') || ' IST'
        || case when reply is not null then ' · Reply to this email to answer the customer directly.' else '' end || '</p>'
        || coalesce('<p style="margin:18px 0 0"><a href="' || public.notify_esc(site) || '/admin/#responses" style="display:inline-block;background:#0e9f90;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px">Open in the CMS</a></p>', '')
        || '</div>')
      || case when reply is not null then jsonb_build_object('reply_to', reply) else '{}'::jsonb end,
    timeout_milliseconds := 10000);

  insert into public.notification_log (lead_id, is_test, recipients, request_id, outcome)
  values (lid, is_test, array_to_string(rcpts, ', '), req, 'queued');
  return 'queued';
end $$;

-- ── trigger: never lets an email problem affect the submission ──────────────────
create or replace function public.leads_notify()
returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  begin
    perform public.send_lead_email(new, false);
  exception when others then
    begin
      insert into public.notification_log (lead_id, outcome, detail) values (new.id, 'error', left(sqlerrm, 500));
    exception when others then null;
    end;
  end;
  return null;
end $$;

drop trigger if exists leads_notify on public.leads;
create trigger leads_notify after insert on public.leads
  for each row execute function public.leads_notify();

-- ── CMS (admins only) ────────────────────────────────────────────────────────
-- Saves the Resend API key in Vault. It can be replaced, never read back.
create or replace function public.set_email_api_key(api_key text)
returns boolean
language plpgsql security definer
set search_path = public
as $$
declare sid uuid;
begin
  if not public.is_admin() then raise exception 'Only admins can change email settings' using errcode = '42501'; end if;
  api_key := btrim(coalesce(api_key, ''));
  if api_key !~ '^re_[A-Za-z0-9_-]{8,}$' then
    raise exception 'That does not look like a Resend API key (it starts with re_)' using errcode = '22023';
  end if;
  select id into sid from vault.secrets where name = 'resend_api_key';
  if sid is null then
    perform vault.create_secret(api_key, 'resend_api_key', 'Resend API key for website form notifications');
  else
    perform vault.update_secret(sid, api_key);
  end if;
  return true;
end $$;

-- Sends a sample notification to the saved recipients.
create or replace function public.send_test_email()
returns text
language plpgsql security definer
set search_path = public
as $$
declare t public.leads;
begin
  if not public.is_admin() then raise exception 'Only admins can send test emails' using errcode = '42501'; end if;
  t.created_at := now();
  t.form := 'quote';
  t.name := 'Test notification';
  t.company := 'Alphapine & Aromatics';
  t.email := (select email from auth.users where id = auth.uid());
  t.inquiry_type := 'Sample request';
  t.product := 'Terpineol';
  t.message := 'This is a test from CMS → Settings → Email notifications. If it reached you, new website form submissions will too.';
  t.page := '/admin';
  return public.send_lead_email(t, true);
end $$;

-- Recent attempts with their delivery result (pg_net keeps HTTP responses for about 6 hours,
-- so results are copied into the log whenever this runs; the CMS calls it on the Settings tab).
create or replace function public.notification_status(n int default 15)
returns jsonb
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'Only admins can view email settings' using errcode = '42501'; end if;
  update public.notification_log g
     set http_status = r.status_code,
         outcome = case when r.status_code between 200 and 299 then 'sent' else 'error' end,
         detail = left(coalesce(nullif(r.error_msg, ''), r.content::text), 500)
    from net._http_response r
   where g.request_id = r.id and g.outcome = 'queued' and (r.status_code is not null or r.error_msg is not null);
  return jsonb_build_object(
    'key_set', exists (select 1 from vault.decrypted_secrets where name = 'resend_api_key' and coalesce(decrypted_secret, '') <> ''),
    'recent', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
        select g.created_at, g.is_test, g.outcome, g.http_status, g.detail, g.recipients, l.name, l.form
          from public.notification_log g left join public.leads l on l.id = g.lead_id
         order by g.created_at desc limit least(greatest(n, 1), 50)) x), '[]'::jsonb));
end $$;

-- Supabase grants EXECUTE on new functions to anon and authenticated by default: take it back,
-- so the sending functions cannot be called from the website API, and the CMS ones only by
-- signed-in users (each checks is_admin() itself).
revoke execute on function public.send_lead_email(public.leads, boolean) from public, anon, authenticated;
revoke execute on function public.leads_notify() from public, anon, authenticated;
revoke execute on function public.notify_esc(text) from public, anon, authenticated;
revoke execute on function public.set_email_api_key(text) from public, anon;
revoke execute on function public.send_test_email() from public, anon;
revoke execute on function public.notification_status(int) from public, anon;
grant execute on function public.set_email_api_key(text), public.send_test_email(), public.notification_status(int) to authenticated;
