// Statistik situs (fungsi site_stats, supabase/migrations/006). Hanya admin; dijaga di database.

import { getClient, unwrap, AppError } from "./client.js";

export const PERIODS = [[1, "Hari ini"], [7, "7 hari"], [30, "30 hari"], [90, "90 hari"]];
export const SITES = [["all", "Semua situs"], ["main", "Website utama"], ["jasa", "Halaman jasa"]];

/** Melempar AppError kind "schema" bila migrasi 006 belum dijalankan. */
export async function load({ site = "all", days = 30 } = {}) {
  const data = await unwrap(getClient().rpc("site_stats", { p_site: site, p_days: days }));
  if (!data || !data.cur) throw new AppError("Statistik belum aktif: migrasi 006 belum dijalankan.", { kind: "schema" });
  return data;
}
