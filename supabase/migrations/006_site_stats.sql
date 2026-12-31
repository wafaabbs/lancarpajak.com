-- =====================================================================
-- 006 — Statistik pengunjung & klik (situs utama + halaman jasa)
-- ---------------------------------------------------------------------
-- TUJUAN  : mencatat kunjungan, klik WhatsApp, minat layanan, dan asal pengunjung; dibaca di /admin/statistik.html.
-- SYARAT  : 002_rls_admin_hardening.sql sudah dijalankan.
-- PRIVASI : tidak menyimpan IP, nama, email, atau isi pesan. `visitor` = kode acak yang dibuat browser.
--           Data mentah yang lebih tua dari 13 bulan dibersihkan otomatis oleh log_event().
-- DAMPAK  : - tabel baru site_events (pengunjung TIDAK punya hak langsung apa pun; admin hanya membaca)
--           - log_event(jsonb)       : satu-satunya jalan masuk data (anon), dengan daftar putih & pembatas kiriman
--           - site_stats(text, int)  : ringkasan untuk panel admin (ditolak bila bukan admin)
-- CATATAN : pencatatan dari browser publik selalu bisa dipalsukan; pembatas hanya mengurangi spam.
-- ROLLBACK: supabase/rollback/006_down.sql (menghapus semua data statistik)
-- Aditif & idempoten.
-- =====================================================================

begin;

do $$
begin
  if to_regprocedure('public.wafa_is_admin()') is null then
    raise exception 'Fungsi public.wafa_is_admin() belum ada. Jalankan 002 lebih dulu.';
  end if;
end $$;

create table if not exists public.site_events (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  site       text not null check (site in ('main', 'jasa')),
  kind       text not null check (kind in ('view', 'wa', 'detail', 'tier', 'social', 'banner', 'tool')),
  path       text not null,
  label      text,              -- posisi tombol
  item       text,              -- layanan / paket / banner / alat
  amount     integer,           -- harga acuan layanan (rupiah)
  source     text not null default 'langsung',
  medium     text,
  campaign   text,
  content    text,
  device     text not null default 'desktop' check (device in ('mobile', 'tablet', 'desktop')),
  visitor    uuid not null,
  session    uuid not null
);

create index if not exists site_events_time_idx    on public.site_events (created_at);
create index if not exists site_events_visitor_idx on public.site_events (visitor, created_at);

alter table public.site_events enable row level security;
drop policy if exists site_events_admin_read on public.site_events;
create policy site_events_admin_read on public.site_events for select to authenticated
  using ((select public.wafa_is_admin()));

revoke all on public.site_events from anon, authenticated;
grant select on public.site_events to authenticated;      -- dibatasi policy: hanya admin

-- ---------------------------------------------------------------------
-- Pencatat. Data yang tidak sah diabaikan diam-diam (situs tidak boleh terganggu).
-- ---------------------------------------------------------------------
create or replace function public.log_event(e jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v uuid; s uuid;
  v_path text := coalesce(e ->> 'path', '/');
  v_src  text := lower(coalesce(e ->> 'source', 'langsung'));
  v_dev  text := coalesce(e ->> 'device', 'desktop');
begin
  if e is null or jsonb_typeof(e) <> 'object' or length(e::text) > 3000 then return; end if;
  if public.wafa_is_admin() then return; end if;
  if coalesce(e ->> 'site', '') not in ('main', 'jasa')
     or coalesce(e ->> 'kind', '') not in ('view', 'wa', 'detail', 'tier', 'social', 'banner', 'tool') then return; end if;
  begin
    v := (e ->> 'visitor')::uuid;
    s := (e ->> 'session')::uuid;
  exception when others then return;
  end;
  if v is null or s is null then return; end if;

  -- pembatas: 40 catatan/menit per pengunjung, 1.200/menit untuk seluruh situs
  if (select count(*) from public.site_events x where x.visitor = v and x.created_at > now() - interval '1 minute') >= 40 then return; end if;
  if (select count(*) from public.site_events x where x.created_at > now() - interval '1 minute') >= 1200 then return; end if;

  if v_path !~ '^/[A-Za-z0-9/_-]{0,180}$' then v_path := '/lainnya'; end if;
  if v_src  !~ '^[a-z0-9._-]{1,60}$'      then v_src  := 'lainnya';  end if;
  if v_dev not in ('mobile', 'tablet', 'desktop') then v_dev := 'desktop'; end if;

  insert into public.site_events (site, kind, path, label, item, amount, source, medium, campaign, content, device, visitor, session)
  values (e ->> 'site', e ->> 'kind', v_path,
    nullif(left(btrim(e ->> 'label'), 60), ''), nullif(left(btrim(e ->> 'item'), 120), ''),
    case when jsonb_typeof(e -> 'amount') = 'number' then least(greatest((e ->> 'amount')::numeric, 0), 1000000000)::integer end,
    v_src, nullif(left(btrim(e ->> 'medium'), 60), ''), nullif(left(btrim(e ->> 'campaign'), 80), ''), nullif(left(btrim(e ->> 'content'), 80), ''),
    v_dev, v, s);

  if random() < 0.005 then
    delete from public.site_events where created_at < now() - interval '13 months';
  end if;
end $$;

revoke all on function public.log_event(jsonb) from public;
grant execute on function public.log_event(jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Ringkasan. Hari dihitung menurut WIB. Pembanding = rentang yang sama, digeser p_days ke belakang
-- (hari ini sampai jam 10 dibandingkan dengan kemarin sampai jam 10).
-- ---------------------------------------------------------------------
create or replace function public.site_stats(p_site text default 'all', p_days integer default 30)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  tz     constant text := 'Asia/Jakarta';
  n_days integer := case when p_days in (1, 7, 30, 90) then p_days else 30 end;
  t_end  timestamptz := now();
  t0     timestamptz := (date_trunc('day', now() at time zone tz) - make_interval(days => n_days - 1)) at time zone tz;
  shift  interval := make_interval(days => n_days);
  out    jsonb;
begin
  if not public.wafa_is_admin() then
    raise exception 'Hanya admin yang boleh membaca statistik.' using errcode = '42501';
  end if;

  with
  cur as materialized (select * from public.site_events where created_at >= t0 and created_at <= t_end),
  prv as materialized (select * from public.site_events where created_at >= t0 - shift and created_at <= t_end - shift),
  c as (select * from cur where p_site not in ('main', 'jasa') or site = p_site),
  p as (select * from prv where p_site not in ('main', 'jasa') or site = p_site),
  j as (select * from cur where site = 'jasa'),
  m as (select * from cur where site = 'main'),
  slots as (
    select g as t from generate_series(date_trunc('day', t0 at time zone tz), t_end at time zone tz,
      case when n_days = 1 then interval '1 hour' else interval '1 day' end) g
  ),
  buckets as (
    select date_trunc(case when n_days = 1 then 'hour' else 'day' end, created_at at time zone tz) as t,
      count(distinct visitor) as visitors, count(*) filter (where kind = 'view') as views, count(*) filter (where kind = 'wa') as wa
    from c group by 1
  ),
  steps as (
    select visitor, bool_or(kind = 'detail') as detail, bool_or(kind = 'tier') as tier, bool_or(kind = 'wa') as wa from j group by visitor
  ),
  reads as (   -- kunjungan artikel/kalkulator, lalu apakah sesi yang sama berlanjut ke halaman jasa
    select path, visitor, session, min(created_at) as t from m
    where kind = 'view' and (path like '/article/%' or path like '/kalkulator-%') group by 1, 2, 3
  ),
  j_sess as (select session, max(created_at) filter (where kind = 'view') as seen, max(created_at) filter (where kind = 'wa') as wa from j group by 1)
  select jsonb_build_object(
    'days', n_days,
    'since', (select min(created_at) from public.site_events),
    'compare_from', t0 - shift,
    'cur', (select jsonb_build_object('visitors', count(distinct visitor), 'views', count(*) filter (where kind = 'view'),
              'wa', count(*) filter (where kind = 'wa'), 'wa_visitors', count(distinct visitor) filter (where kind = 'wa')) from c),
    'prev', (select jsonb_build_object('visitors', count(distinct visitor), 'views', count(*) filter (where kind = 'view'),
              'wa', count(*) filter (where kind = 'wa'), 'wa_visitors', count(distinct visitor) filter (where kind = 'wa')) from p),
    'returning', (select count(*) from (select distinct visitor from c) x
              where exists (select 1 from public.site_events o where o.visitor = x.visitor and o.created_at < t0)),
    'trend', (select jsonb_agg(jsonb_build_object('t', to_char(s.t, 'YYYY-MM-DD"T"HH24:MI'), 'visitors', coalesce(b.visitors, 0),
              'views', coalesce(b.views, 0), 'wa', coalesce(b.wa, 0)) order by s.t) from slots s left join buckets b on b.t = s.t),
    'sources', coalesce((select jsonb_agg(x order by x.visitors desc, x.source) from (
              select source, count(distinct visitor) as visitors, count(*) filter (where kind = 'wa') as wa,
                count(distinct visitor) filter (where kind = 'wa') as wa_visitors
              from c group by source order by 2 desc, 1 limit 10) x), '[]'),
    'campaigns', coalesce((select jsonb_agg(x order by x.visitors desc, x.campaign) from (
              select campaign, source, medium, count(distinct visitor) as visitors, count(*) filter (where kind = 'wa') as wa,
                count(distinct visitor) filter (where kind = 'wa') as wa_visitors
              from c where campaign is not null group by 1, 2, 3 order by 4 desc, 1 limit 15) x), '[]'),
    'devices', coalesce((select jsonb_agg(x order by x.n desc) from (
              select device as item, count(distinct visitor) as n from c group by 1) x), '[]'),
    'heat', coalesce((select jsonb_agg(jsonb_build_array(d, h, n)) from (
              select extract(isodow from created_at at time zone tz)::int as d, extract(hour from created_at at time zone tz)::int as h, count(*) as n
              from c where kind = 'view' group by 1, 2) x), '[]'),
    'funnel', (select jsonb_build_object('visit', count(*), 'detail', count(*) filter (where detail), 'tier', count(*) filter (where tier),
              'wa', count(*) filter (where wa), 'wa_direct', count(*) filter (where wa and not detail and not tier)) from steps),
    'wa_labels', coalesce((select jsonb_agg(x order by x.n desc, x.item) from (
              select coalesce(label, 'Lainnya') as item, count(*) as n from c where kind = 'wa' group by 1 order by 2 desc, 1 limit 12) x), '[]'),
    'wa_items', coalesce((select jsonb_agg(x order by x.n desc, x.item) from (
              select coalesce(item, 'Konsultasi') as item, count(*) as n from j where kind = 'wa' group by 1 order by 2 desc, 1 limit 12) x), '[]'),
    'details', coalesce((select jsonb_agg(x order by x.n desc, x.item) from (
              select item, count(distinct visitor) as n from j where kind = 'detail' and item is not null group by 1 order by 2 desc, 1 limit 10) x), '[]'),
    'tiers', coalesce((select jsonb_agg(x order by x.amount nulls last) from (
              select item, max(amount) as amount, count(distinct visitor) as n from j where kind = 'tier' and item is not null group by 1 order by 3 desc limit 12) x), '[]'),
    'pages', coalesce((select jsonb_agg(x order by x.views desc, x.path) from (
              select q.path, max(a.title) as title, max(q.views) as views, max(q.visitors) as visitors from (
                select path, count(*) as views, count(distinct visitor) as visitors from c where kind = 'view' group by 1 order by 2 desc, 1 limit 10) q
              left join public.articles a on q.path = '/article/' || a.slug group by q.path) x), '[]'),
    'content', coalesce((select jsonb_agg(x order by x.to_jasa desc, x.visitors desc, x.path) from (
              select r.path, max(a.title) as title, count(distinct r.visitor) as visitors,
                count(distinct r.visitor) filter (where js.seen > r.t) as to_jasa, count(distinct r.visitor) filter (where js.wa > r.t) as wa
              from reads r left join j_sess js on js.session = r.session left join public.articles a on r.path = '/article/' || a.slug
              group by r.path order by 4 desc, 3 desc, 1 limit 10) x), '[]'),
    'tools', coalesce((select jsonb_agg(x order by x.n desc, x.item) from (
              select path as item, count(distinct visitor) as n from m where kind = 'tool' group by 1) x), '[]'),
    'banners', coalesce((select jsonb_agg(x order by x.n desc, x.item) from (
              select coalesce(item, 'Tanpa judul') as item, count(*) as n from m where kind = 'banner' group by 1 order by 2 desc, 1 limit 8) x), '[]'),
    'social', coalesce((select jsonb_agg(x order by x.n desc, x.item) from (
              select coalesce(item, 'lainnya') as item, count(*) as n from c where kind = 'social' group by 1) x), '[]')
  ) into out;
  return out;
end $$;

revoke all on function public.site_stats(text, integer) from public, anon;
grant execute on function public.site_stats(text, integer) to authenticated;

commit;

-- Setelah commit: buka situs dari browser yang TIDAK login admin, klik tombol WhatsApp, lalu lihat /admin/statistik.html.
