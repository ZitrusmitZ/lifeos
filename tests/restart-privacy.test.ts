import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { checkAccess } from "@/lib/access";
import { MILESTONES, milestoneLabel, restartPushMessage } from "@/lib/restart";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

/**
 * Der Neustart-Zähler ist persönlich. Diese Tests halten fest, dass er neutral formuliert bleibt, nur im Tailnet
 * erreichbar ist und nicht in Überblick, Briefing-Push oder KI-Texte rutscht.
 */

// Wortanfang, damit „versucht“, „gebrauchen“ usw. nicht anschlagen
const DENY = /\b(konsum|sucht|droge|entzug|rückfall|substanz|nikotin|alkohol|cannabis|thc|vape|vapen|rauchen|kiffen|joint)/i;

const ROOT = path.resolve(__dirname, "..");
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const RESTART_FILES = [
  "src/lib/restart.ts",
  "src/app/leben/page.tsx",
  "src/app/leben/neustart/page.tsx",
  "src/components/widgets/restart-widget.tsx",
  ...readdirSync(path.join(ROOT, "src/components/restart")).map((f) => `src/components/restart/${f}`),
];

beforeAll(() => {
  process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "lifeos-restart-privacy-"));
  process.env.DEMO_MODE = "true";
});

async function rpc(body: unknown) {
  const { POST } = await import("@/app/api/mcp/lifeos/route");
  const res = await POST(new Request("http://localhost/api/mcp/lifeos", { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json" } }));
  return res.json();
}

describe("Neustart – Privatsphäre", () => {
  it("Mitteilungen sind neutral: Titel „LifeOS“, keine Begriffe von der Sperrliste", () => {
    for (let day = 1; day <= 800; day++) {
      for (const kind of ["milestone", "checkin"] as const) {
        const m = restartPushMessage(kind, day);
        expect(m.title).toBe("LifeOS");
        expect(`${m.title} ${m.body}`).not.toMatch(DENY);
      }
    }
    for (const m of MILESTONES) expect(milestoneLabel(m)).not.toMatch(DENY);
  });

  it("Quelltexte der Neustart-Seiten enthalten keine Begriffe von der Sperrliste", () => {
    for (const f of RESTART_FILES) expect(read(f), f).not.toMatch(DENY);
  });

  it("die Seiten sind nur im Tailnet erreichbar und nicht über den Funnel geteilt", () => {
    const strict = { demo: false, requireTailscale: true, allowedUsers: [] };
    for (const p of ["/leben", "/leben/neustart", "/api/mcp/lifeos"]) expect(checkAccess(p, null, strict)).toMatchObject({ allowed: false, status: 401 });
    const serve = JSON.parse(read("deploy/share/serve.json")) as { Web: Record<string, { Handlers: Record<string, unknown> }> };
    for (const site of Object.values(serve.Web)) expect(Object.keys(site.Handlers)).toEqual(["/d/"]);
  });

  it("Briefing-Push und Wochenrückblick (geht an die KI) kennen den Zähler nicht", () => {
    for (const f of ["src/lib/briefing.ts", "src/lib/weekly-review.ts", "src/lib/openai.ts"]) expect(read(f), f).not.toMatch(/restart|neustart/i);
  });

  it("MCP: nicht im Überblick, Tool-Texte neutral, kein Zurücksetzen", async () => {
    const overview = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_overview", arguments: {} } });
    expect(overview.result.content[0].text).not.toMatch(/restart|neustart/i);

    const list = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    const tools = list.result.tools as { name: string; description: string; annotations: { destructiveHint: boolean } }[];
    const mine = tools.filter((t) => t.name.includes("restart"));
    expect(mine.map((t) => t.name).sort()).toEqual(["get_restart", "log_restart_event"]);
    for (const t of mine) {
      expect(JSON.stringify(t)).not.toMatch(DENY);
      expect(t.annotations.destructiveHint).toBe(false);
    }
    const init = await rpc({ jsonrpc: "2.0", id: 3, method: "initialize", params: { protocolVersion: "2025-06-18" } });
    expect(init.result.instructions).not.toMatch(DENY);
  });

  it("MCP liest den Demo-Stand und trägt ein, ohne den Zähler zu verändern", async () => {
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const json = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } });
      return JSON.parse(json.result.content[0].text);
    };
    const before = await call("get_restart");
    expect(before).toMatchObject({ set_up: true, day: 23, longest_days: 23, attempts: 2 });
    expect(await call("log_restart_event", { kind: "craving", intensity: 4 })).toMatchObject({ kind: "craving" });
    expect((await call("get_restart")).day).toBe(23);
  });
});
