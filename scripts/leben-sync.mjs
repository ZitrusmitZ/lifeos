#!/usr/bin/env node
// Holt Fakten aus LifeOS und schreibt sie in die markierten Bereiche von ~/Leben/PLAN.md.
//
//   node scripts/leben-sync.mjs [--dry-run] [--file ~/Leben/PLAN.md] [--url https://<host>]
//
// Ersetzt NUR Text zwischen `<!-- lifeos:<block>:start -->` und `<!-- lifeos:<block>:end -->`; alles andere bleibt unberührt.
// Neue Bereiche legt es nicht an – die Marker setzt man selbst an die gewünschte Stelle.
// Sicherheit: Datei jünger als 60 s (gerade in Bearbeitung) → überspringen; vorher PLAN.md.bak; atomar schreiben;
// schreibt nichts, wenn sich nichts ändert.
import { readFileSync, renameSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const MARKER = /<!-- lifeos:([a-z]+):start -->[\s\S]*?<!-- lifeos:\1:end -->/g;

/** Ersetzt die Inhalte bekannter Marker. Gibt den neuen Text und die geänderten Blöcke zurück. */
export function applyBlocks(text, blocks) {
  const changed = [];
  const out = text.replace(MARKER, (whole, name) => {
    if (!(name in blocks)) return whole;
    const next = `<!-- lifeos:${name}:start -->\n${blocks[name].trim()}\n<!-- lifeos:${name}:end -->`;
    if (next !== whole) changed.push(name);
    return next;
  });
  return { text: out, changed };
}

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function main() {
  const dry = process.argv.includes("--dry-run");
  const file = arg("--file", process.env.LEBEN_PLAN ?? path.join(homedir(), "Leben", "PLAN.md")).replace(/^~(?=\/)/, homedir());
  const base = arg("--url", process.env.LIFEOS_URL ?? "https://home.taila65db2.ts.net").replace(/\/$/, "");

  const age = Date.now() - statSync(file).mtimeMs;
  if (age < 60_000 && !dry) {
    console.log(`[leben-sync] ${file} wurde vor ${Math.round(age / 1000)} s geändert – diesmal übersprungen.`);
    return;
  }
  const res = await fetch(`${base}/api/leben/export`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`LifeOS antwortet mit ${res.status}`);
  const { blocks, day } = await res.json();

  const before = readFileSync(file, "utf8");
  const { text, changed } = applyBlocks(before, blocks);
  if (!changed.length) {
    console.log(`[leben-sync] nichts zu tun (Stand ${day}).`);
    return;
  }
  if (dry) {
    console.log(`[leben-sync] würde ändern: ${changed.join(", ")}`);
    for (const name of changed) console.log(`\n--- ${name} ---\n${blocks[name]}`);
    return;
  }
  copyFileSync(file, `${file}.bak`);
  const tmp = `${file}.lifeos-tmp`;
  writeFileSync(tmp, text);
  renameSync(tmp, file);
  console.log(`[leben-sync] aktualisiert: ${changed.join(", ")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`[leben-sync] ${err.message}`);
    process.exit(1);
  });
}
