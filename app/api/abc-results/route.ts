import { fetchOfficialHtml, parseDate, parsePayoutDay, payoutListUrl } from "../../../lib/boatrace";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    const { iso, stamp } = parseDate(new URL(request.url).searchParams.get("date"));
    const html = await fetchOfficialHtml(payoutListUrl(stamp));
    const { regular, details } = parsePayoutDay(html, stamp);
    const retrievedAt = new Date().toISOString();
    return Response.json({ date: iso, retrievedAt, regular, details }, { headers });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "公式払戻一覧を取得できません。" }, { status: 502, headers });
  }
}
