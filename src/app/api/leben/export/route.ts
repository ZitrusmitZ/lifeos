import { connection } from "next/server";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { renderBlocks } from "@/lib/leben-export";
import { today } from "@/lib/time";

/** Markdown-Blöcke für ~/Leben/PLAN.md (abgeholt von scripts/leben-sync.mjs). Nur im Tailnet, wie alle Seiten. */
export async function GET() {
  await connection();
  const day = today(env().APP_TZ);
  return Response.json({ day, generatedAt: new Date().toISOString(), blocks: renderBlocks(db(), day) }, { headers: { "Cache-Control": "no-store" } });
}
