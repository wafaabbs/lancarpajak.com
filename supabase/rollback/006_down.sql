-- Rollback 006 — menghapus fitur statistik pengunjung BESERTA SEMUA DATANYA.
-- Situs tetap berjalan normal; panel Statistik menampilkan petunjuk migrasi.
-- Ekspor dulu bila datanya ingin disimpan:  select * from public.site_events;

begin;
drop function if exists public.site_stats(text, integer);
drop function if exists public.log_event(jsonb);
drop table if exists public.site_events;
commit;
