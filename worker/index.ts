import handler from "vinext/server/fetch-handler";
import { syncRequest } from "./abc-sync";
import { rosterResponse } from "../app/api/sns-entry/route";
import { scheduleResponse } from "../app/api/schedule/route";
export { AbcSync } from "./abc-sync";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const japanDate = (time: number, days = 0) =>
  new Date(time + 9 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

function sharedSchedule(env: Cloudflare.Env, date: string) {
  const namespace = env.ABC_SYNC;
  const target = namespace.get(namespace.idFromName("public-schedule"));
  return target.fetch("https://abc-sync.internal/official-schedule?date=" + date);
}

const worker = {
  scheduled(controller: ScheduledController, env: Cloudflare.Env, ctx: ExecutionContext) {
    if (!env.ABC_SYNC) return;
    const time = controller.scheduledTime;
    const dates = [japanDate(time)];
    if (new Date(time).getUTCMinutes() % 10 === 0) dates.push(japanDate(time, 1));
    ctx.waitUntil(Promise.allSettled(dates.map(date => sharedSchedule(env, date))));
  },
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const url = new URL(request.url);
    const path = url.pathname;
    if (path.startsWith("/api/abc-sync/")) return syncRequest(request, env);
    if (path === "/api/schedule" && request.method === "GET") {
      const date = url.searchParams.get("date");
      const now = Date.now();
      if (env.ABC_SYNC && !url.searchParams.has("venue") &&
          (date === japanDate(now) || date === japanDate(now, 1))) {
        return sharedSchedule(env, date).catch(() => scheduleResponse(request, task => ctx.waitUntil(task)));
      }
      return scheduleResponse(request, task => ctx.waitUntil(task));
    }
    if (path === "/api/sns-entry" && request.method === "GET" && env.ABC_SYNC) {
      const namespace = env.ABC_SYNC;
      const roster = (venue: string) => namespace.get(namespace.idFromName("public-roster:" + venue));
      const url = (date: string) => "https://abc-sync.internal/official-roster?date=" + date;
      return rosterResponse(request, {
        async read(date, venue) {
          return (await roster(venue).fetch(url(date))).json();
        },
        async write(date, venue, entries) {
          await roster(venue).fetch(url(date), { method: "PUT", body: JSON.stringify(entries) });
        },
      }, task => ctx.waitUntil(task));
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    return runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
  },
};

export default worker;
