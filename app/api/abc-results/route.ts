import {
  cancelledRacesFromResultList, fetchOfficialHtml, parseDate, parsePayoutDay, parseRace,
  parseVenue, payoutListUrl, venueResultListUrl,
} from "../../../lib/boatrace";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const params = new URL(request.url).searchParams;
    const { iso, stamp } = parseDate(params.get("date"));
    const races = params.get("races");
    const requested = (races?.split(",") ?? []).map(key => {
      const [code, number, extra] = key.split(":");
      if (!number || extra !== undefined) throw Error("対象レースの指定が不正です。");
      return { venue: parseVenue(code), race: parseRace(number), key };
    });
    const payoutSource = payoutListUrl(stamp);
    const payout = await fetchOfficialHtml(payoutSource)
      .then(html => parsePayoutDay(html, stamp)).catch(() => null);
    const cancelled: Record<string, { venue: string; race: number; source: string }> = {};
    for (const [key, race] of Object.entries(payout?.cancelled ?? {})) cancelled[key] = { ...race, source: payoutSource };
    const venues = [...new Set(races === null ? (params.get("venues")?.split(",").map(parseVenue) ?? []) :
      requested.filter(({ key }) => !payout?.regular[key] && !cancelled[key]).map(({ venue }) => venue))];
    const unavailableVenues: string[] = [];
    const deadline = AbortSignal.timeout(30_000);
    let next = 0;
    async function checkVenues() {
      while (next < venues.length) {
        const venue = venues[next++];
        const source = venueResultListUrl(stamp, venue);
        try {
          for (const race of cancelledRacesFromResultList(await fetchOfficialHtml(source, deadline), stamp, venue)) {
            const key = venue + ":" + race;
            cancelled[key] ??= { venue, race, source };
          }
        } catch {
          unavailableVenues.push(venue);
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(5, venues.length) }, checkVenues));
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
