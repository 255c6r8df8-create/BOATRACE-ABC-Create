import {
  cancelledRacesFromResultList, fetchOfficialHtml, parseDate, parsePayoutDay,
  parseVenue, payoutListUrl, venueResultListUrl,
} from "../../../lib/boatrace";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const params = new URL(request.url).searchParams;
    const { iso, stamp } = parseDate(params.get("date"));
    const list = params.get("venues");
    const venues = list === null ? [] : [...new Set(list.split(",").map(parseVenue))];
    if (venues.length > 24) throw Error("開催場の指定が不正です。");

    const payoutTask = fetchOfficialHtml(payoutListUrl(stamp))
      .then(html => parsePayoutDay(html, stamp)).catch(() => null);
    const cancelled: Record<string, { venue: string; race: number; source: string }> = {};
    const unavailableVenues: string[] = [];
    let next = 0;
    async function checkVenues() {
      while (next < venues.length) {
        const venue = venues[next++];
        const source = venueResultListUrl(stamp, venue);
        try {
          const races = cancelledRacesFromResultList(await fetchOfficialHtml(source), stamp, venue);
          for (const race of races) cancelled[venue + ":" + race] = { venue, race, source };
        } catch {
          unavailableVenues.push(venue);
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(5, venues.length) }, checkVenues));
    const payout = await payoutTask;
    if (!payout && (!venues.length || unavailableVenues.length === venues.length)) {
      throw Error("公式の結果一覧と払戻を取得できません。");
    }
    return Response.json({
      date: iso,
      retrievedAt: new Date().toISOString(),
      regular: payout?.regular ?? {},
      details: payout?.details ?? {},
      cancelled,
      unavailableVenues: unavailableVenues.sort(),
      payoutUnavailable: !payout,
    }, { headers });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "公式結果を取得できません。" }, { status: 502, headers });
  }
}
