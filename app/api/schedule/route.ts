import { dailyUrl, deadlinesFromVenueListing, fetchOfficialHtml, listingUrl, parseDate, parseVenue, statusesFromDaily, venuesFromDaily } from "../../../lib/boatrace";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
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
    const headers = { "Cache-Control": "no-store" };
    if (cached) return new Response(cached.body, { headers: { ...headers, "Content-Type": "application/json" } });
    const url = dailyUrl(stamp);
    const html = await fetchOfficialHtml(url);
    const venues = venuesFromDaily(html, stamp);
    if (!venues.length) return Response.json({ error: "公式開催一覧から開催場を確認できません。開催がない日や公開前の可能性があります。", source: url }, { status: 422 });
    const result = { date: iso, venues, statuses: statusesFromDaily(html, stamp, venues), source: url, retrievedAt: new Date().toISOString() };
    await cache?.put(key.href, Response.json(result, { headers: { "Cache-Control": "public, max-age=45" } })).catch(() => {});
    return Response.json(result, { headers });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "開催一覧を取得できません。" }, { status: 502 });
  }
}
