import { DurableObject } from "cloudflare:workers";
import { mergeDailyRecords } from "../docs/app-wrapper/abc-sync-data.mjs";
import { parseDate } from "../lib/boatrace";
import { loadOfficialSchedule, scheduleCacheHeaders } from "../app/api/schedule/route";

const pages = "https://boatrace-abc-app.pages.dev";
const prefix = "/api/abc-sync/";
const raceKey = /^(0[1-9]|1\d|2[0-4]):(1[0-2]|[1-9])$/;
const limitBytes = 1_500_000;
const headers = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": pages, "Vary": "Origin", "X-Content-Type-Options": "nosniff" };
const reply = (data: unknown, status = 200) => Response.json(data, { headers, status });
const fail = (message: string, status: number) => reply({ error: message }, status);
const newKey = () => Array.from(crypto.getRandomValues(new Uint8Array(32)), n => n.toString(16).padStart(2, "0")).join("");
const randomCode = () => [...crypto.getRandomValues(new Uint32Array(2))].map(n => (n % 1_000_000).toString().padStart(6, "0")).join("");

type Entry = { venue: string; race: number; retrievedAt: string; selection?: unknown; deadline?: string; source?: string };
type Result = { venue?: string; race?: number; retrievedAt: string; status: string };
type Day = { entries: Record<string, Entry>; results: Record<string, Result>; savedAt?: number };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validDay(value: unknown, date: string): value is Day {
  if (!isRecord(value) || !isRecord(value.entries) || !isRecord(value.results)) return false;
  const entries = Object.entries(value.entries);
  const results = Object.entries(value.results);
  if (entries.length > 288 || results.length > 288) return false;
  const verified = ([key, row]: [string, unknown]) => raceKey.test(key) && isRecord(row) &&
    typeof row.retrievedAt === "string" && Number.isFinite(Date.parse(row.retrievedAt));
  return entries.every(pair => {
    if (!verified(pair)) return false;
    const [key, raw] = pair;
    const entry = raw as Entry;
    const selection = entry.selection;
    const source = `https://www.boatrace.jp/owpc/pc/race/racelist?rno=${entry.race}&jcd=${entry.venue}&hd=${date.replaceAll("-", "")}`;
    return key === entry.venue + ":" + entry.race && entry.source === source && (selection == null ||
      (isRecord(selection) && ["A", "B", "C"].includes(String(selection.group)) &&
        typeof selection.pattern === "string" && Array.isArray(selection.forms) && Array.isArray(selection.tickets) &&
        selection.forms.every(form => typeof form === "string") &&
        selection.tickets.every(ticket => typeof ticket === "string")));
  }) && results.every(pair => {
    if (!verified(pair)) return false;
    const row = pair[1] as Record<string, unknown>;
    if (row.status !== "confirmed") return row.status === "cancelled" || row.status === "unconfirmed";
    return Array.isArray(row.order) && row.order.length === 3 &&
      row.order.every(boat => Number.isInteger(boat) && boat >= 1 && boat <= 6) &&
      typeof row.payout === "number" && Number.isFinite(row.payout) &&
      Array.isArray(row.refunds) && row.refunds.every(boat => Number.isInteger(boat) && boat >= 1 && boat <= 6);
  });
}

async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw Error("送信するデータがありません。");
  const decoder = new TextDecoder();
  let length = 0;
  let data = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limitBytes) {
        await reader.cancel();
        throw Error("保存データが大きすぎます。");
      }
      data += decoder.decode(value, { stream: true });
    }
    return JSON.parse(data + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

export class AbcSync extends DurableObject {
  private readonly schedulePending = new Map<string, Promise<{ body: string; status: number }>>();

  private async officialSchedule(iso: string, stamp: string) {
    const key = "official-schedule:" + iso;
    const previous = await this.ctx.storage.get<{ retrievedAt: string }>(key);
    if (previous) {
      const headers = scheduleCacheHeaders(previous.retrievedAt);
      if (headers["Cache-Control"] !== "no-store") return Response.json(previous, { headers });
    }

    let pending = this.schedulePending.get(iso);
    if (!pending) {
      pending = (async () => {
        const response = await loadOfficialSchedule(iso, stamp);
        const body = await response.text();
        if (response.ok) {
          await this.ctx.storage.put(key, JSON.parse(body)).catch(() => {});
          if (!previous) {
            const dates = await this.ctx.storage.list({ prefix: "official-schedule:" }).catch(() => null);
            const cutoff = "official-schedule:" + new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
            const expired = dates && [...dates.keys()].filter(date => date < cutoff);
            if (expired?.length) await this.ctx.storage.delete(expired).catch(() => {});
          }
        }
        return { body, status: response.status };
      })().finally(() => { this.schedulePending.delete(iso); });
      this.schedulePending.set(iso, pending);
    }
    const { body, status } = await pending;
    const headers = status === 200 ? scheduleCacheHeaders(JSON.parse(body).retrievedAt) : { "Cache-Control": "no-store" };
    return new Response(body, { status, headers: { ...headers, "Content-Type": "application/json" } });
  }

  private pairing(action: string, client: string, supplied: string) {
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      sql.exec("CREATE TABLE IF NOT EXISTS invites (code TEXT PRIMARY KEY, token TEXT NOT NULL, expires INTEGER NOT NULL)");
      sql.exec("CREATE TABLE IF NOT EXISTS limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, ends INTEGER NOT NULL)");
      const now = Date.now();
      sql.exec("DELETE FROM invites WHERE expires <= ?", now);
      sql.exec("DELETE FROM limits WHERE ends <= ?", now);
      const id = action + ":" + client;
      const attempts = [...sql.exec<{ count: number }>("SELECT count FROM limits WHERE id = ?", id)][0]?.count ?? 0;
      if (attempts >= 10) return fail("試行回数が多すぎます。5分後にお試しください。", 429);
      sql.exec("INSERT INTO limits VALUES (?,1,?) ON CONFLICT(id) DO UPDATE SET count=count+1", id, now + 300_000);
      if (action === "redeem") {
        const invite = [...sql.exec<{ token: string }>("DELETE FROM invites WHERE code = ? RETURNING token", supplied)][0];
        return invite ? reply({ token: invite.token }) : fail("このコードは使えません。新しいコードを表示してください。", 404);
      }
      const token = supplied;
      sql.exec("DELETE FROM invites WHERE token = ?", token);
      let code = randomCode();
      while ([...sql.exec("SELECT code FROM invites WHERE code = ?", code)].length) code = randomCode();
      sql.exec("INSERT INTO invites VALUES (?,?,?)", code, token, now + 300_000);
      return reply({ code, token });
    });
  }

  private async officialRoster(request: Request, date: string) {
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS official_rosters (date TEXT NOT NULL, race INTEGER NOT NULL, fetched TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY (date, race))");
    if (request.method === "PUT") {
      const entries = await readBody(request) as { race: number; date: string; retrievedAt: string }[];
      if (!Array.isArray(entries) || entries.length > 12) return fail("出走表を保存できません。", 400);
      this.ctx.storage.transactionSync(() => {
        const cutoff = new Date(Date.now() - 4 * 86_400_000).toISOString();
        sql.exec("DELETE FROM official_rosters WHERE fetched < ?", cutoff);
        for (const entry of entries) {
          if (entry.date !== date || !Number.isInteger(entry.race) || entry.race < 1 || entry.race > 12 ||
              !Number.isFinite(Date.parse(entry.retrievedAt))) continue;
          sql.exec("INSERT INTO official_rosters VALUES (?,?,?,?) ON CONFLICT(date,race) DO UPDATE SET fetched=excluded.fetched,payload=excluded.payload WHERE excluded.fetched>=official_rosters.fetched",
            date, entry.race, entry.retrievedAt, JSON.stringify(entry));
        }
      });
      return new Response(null, { status: 204 });
    }
    const rows = [...sql.exec<{ payload: string }>("SELECT payload FROM official_rosters WHERE date = ?", date)];
    return Response.json(rows.map(row => JSON.parse(row.payload)));
  }

  async fetch(request: Request) {
    const url = new URL(request.url);
    if (url.pathname === "/official-schedule") {
      const { iso, stamp } = parseDate(url.searchParams.get("date"));
      return this.officialSchedule(iso, stamp);
    }
    if (url.pathname === "/official-roster") return this.officialRoster(request, parseDate(url.searchParams.get("date")).iso);
    if (url.pathname === "/invite" || url.pathname === "/redeem") {
      return this.pairing(url.pathname.slice(1), request.headers.get("X-Abc-Client") || "unknown",
        request.headers.get("X-Abc-Value") || "");
    }
    if (url.pathname === "/exists") {
      return new Response(null, { status: await this.ctx.storage.get("workspace") ? 204 : 404 });
    }
    if (url.pathname === "/init") {
      await this.ctx.storage.put("workspace", true);
      return new Response(null, { status: 204 });
    }
    if (url.pathname !== "/day" && url.pathname !== "/dates") return fail("操作を確認できません。", 404);
    if (!await this.ctx.storage.get("workspace")) return fail("端末を連動してください。", 401);
    if (url.pathname === "/dates") {
      const sql = this.ctx.storage.sql;
      sql.exec("CREATE TABLE IF NOT EXISTS days (date TEXT PRIMARY KEY, payload TEXT NOT NULL)");
      const dates = [...sql.exec<{ date: string; version: number }>(
        "SELECT date, json_extract(payload, '$.savedAt') AS version FROM days WHERE date >= ? ORDER BY date DESC",
        url.searchParams.get("since")!,
      )];
      return reply({ dates });
    }
    const date = url.searchParams.get("date")!;
    let incoming;
    try {
      incoming = request.method === "PUT" ? await readBody(request) : null;
    } catch {
      return fail("同期する記録の形式を確認できません。", 400);
    }
    if (request.method === "PUT" && !validDay(incoming, date)) return fail("同期する記録の形式を確認できません。", 400);
    return this.ctx.storage.transactionSync(() => {
      const sql = this.ctx.storage.sql;
      sql.exec("CREATE TABLE IF NOT EXISTS days (date TEXT PRIMARY KEY, payload TEXT NOT NULL)");
      const row = [...sql.exec<{ payload: string }>("SELECT payload FROM days WHERE date = ?", date)][0];
      const current = row ? JSON.parse(row.payload) as Day : null;
      if (!incoming) return reply({ day: current });
      const { changed, entries, results } = mergeDailyRecords(current, incoming);
      const day = changed ? { entries, results, savedAt: Math.max(Date.now(), (current?.savedAt ?? 0) + 1) } : current;
      if (changed) {
        const data = JSON.stringify(day);
        if (new TextEncoder().encode(data).byteLength > limitBytes) return fail("この日の同期データが大きすぎます。", 413);
        sql.exec("INSERT INTO days VALUES (?,?) ON CONFLICT(date) DO UPDATE SET payload=excluded.payload", date, data);
      }
      return reply({ day });
    });
  }
}

export async function syncRequest(request: Request, env: Cloudflare.Env) {
  if (request.headers.get("Origin") !== pages) return fail("ボート研究のアプリで開いてください。", 403);
  if (request.method === "OPTIONS") return new Response(null, {
    status: 204, headers: { ...headers, "Access-Control-Allow-Methods": "GET, PUT, POST, OPTIONS", "Access-Control-Allow-Headers": "Authorization, Content-Type" },
  });
  const url = new URL(request.url);
  const action = url.pathname.slice(prefix.length);
  const token = request.headers.get("Authorization")?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  const namespace = env.ABC_SYNC;
  if (!namespace) return fail("同期の保存先に接続できません。", 503);
  const space = (key: string) => namespace.get(namespace.idFromName("space:" + key));
  try {
    if (action === "dates" && request.method === "GET") {
      if (!token) return fail("端末を連動してください。", 401);
      const { iso } = parseDate(url.searchParams.get("since"));
      return await space(token).fetch("https://abc-sync.internal/dates?since=" + iso);
    }
    if (action === "day" && ["GET", "PUT"].includes(request.method)) {
      if (!token) return fail("端末を連動してください。", 401);
      const { iso } = parseDate(url.searchParams.get("date"));
      const target = space(token);
      return await target.fetch("https://abc-sync.internal/day?date=" + iso, { method: request.method, body: request.body });
    }
    if (request.method === "POST" && (action === "invite" || action === "redeem")) {
      const client = request.headers.get("CF-Connecting-IP") || "unknown";
      const broker = namespace.get(namespace.idFromName("pairing"));
      const brokerCall = (value: string) => broker.fetch("https://abc-sync.internal/" + action, {
        headers: { "X-Abc-Client": client, "X-Abc-Value": value },
      });
      if (action === "redeem") {
        const data = await readBody(request);
        const code = isRecord(data) ? data.code : null;
        if (typeof code !== "string" || !/^\d{12}$/.test(code)) return fail("12桁のコードを入力してください。", 400);
        return await brokerCall(code);
      }
      if (request.headers.has("Authorization") && (!token || !(await space(token).fetch("https://abc-sync.internal/exists")).ok)) {
        return fail("端末を連動してください。", 401);
      }
      const workspace = token || newKey();
      const offer = await brokerCall(workspace);
      if (!token && offer.ok) await space(workspace).fetch("https://abc-sync.internal/init", { method: "POST" });
      return offer;
    }
    return fail("同期操作を確認できません。", 404);
  } catch {
    return fail("同期を完了できませんでした。接続を確認してお試しください。", 503);
  }
}
