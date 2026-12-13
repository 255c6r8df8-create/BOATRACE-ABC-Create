import { dailyUrl, deadlinesFromVenueListing, fetchOfficialHtml, listingUrl, parseDate, parseVenue, statusesFromDaily, venuesFromDaily } from "../../../lib/boatrace";

export const dynamic = "force-dynamic";

const scheduleCacheSeconds = 45;

export function scheduleCacheHeaders(retrievedAt: string) {
  const age = Math.ceil((Date.now() - Date.parse(retrievedAt)) / 1000);
  const remaining = Number.isFinite(age) ? Math.max(0, scheduleCacheSeconds - Math.max(0, age)) : 0;
  return { "Cache-Control": remaining ? `public, max-age=${remaining}` : "no-store" };
}

export async function loadOfficialSchedule(iso: string, stamp: string) {
  try {
    const url = dailyUrl(stamp);
    const html = await fetchOfficialHtml(url);
    const venues = venuesFromDaily(html, stamp);
    if (!venues.length) return Response.json({ error: "公式開催一覧から開催場を確認できません。開催がない日や公開前の可能性があります。", source: url }, { status: 422 });
    const result = { date: iso, venues, statuses: statusesFromDaily(html, stamp, venues), source: url, retrievedAt: new Date().toISOString() };
    return Response.json(result, { headers: scheduleCacheHeaders(result.retrievedAt) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "開催一覧を取得できません。" }, { status: 502 });
  }
}

export async function GET(request: Request) {
  return scheduleResponse(request);
}

export async function scheduleResponse(request: Request, background?: (task: Promise<void>) => void) {
  try {
    const params = new URL(request.url).searchParams;
    const { iso, stamp } = parseDate(params.get("date"));
    if (params.has("venue")) {
      const venue = parseVenue(params.get("venue"));
      const source = listingUrl(stamp, venue);
      const deadlines = deadlinesFromVenueListing(await fetchOfficialHtml(source), stamp, venue);
      return Response.json({ date: iso, venue, deadlines, source }, { headers: { "Cache-Control": "no-store" } });
    }
    const cache = (globalThis.caches as (CacheStorage & { default?: Cache }) | undefined)?.default;
    const key = new URL("/api/schedule", request.url);
    key.search = new URLSearchParams({ date: iso, cache: "venues-v2" }).toString();
    const cached = await cache?.match(key.href).catch(() => undefined);
    if (cached) {
      const result = await cached.json().catch(() => null) as { retrievedAt: string } | null;
      if (result) return Response.json(result, { headers: scheduleCacheHeaders(result.retrievedAt) });
    }
    const response = await loadOfficialSchedule(iso, stamp);
    if (!response.ok) return response;
    if (cache) {
      const saving = cache.put(key.href, response.clone()).catch(() => {});
      if (background) background(saving);
      else await saving;
    }
    return response;
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "開催一覧を取得できません。" }, { status: 502 });
  }
}
