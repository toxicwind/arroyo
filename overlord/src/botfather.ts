#!/usr/bin/env bun
/**
 * botfather.ts — autonomous bun botfather lane (max-plan Phase 3.10).
 *
 * Manages MULTIPLE Telegram bots from the secretsmith keyring via the Bot
 * API (HTTP, no MTProto session needed for bot-account operations). Pure Bun,
 * zero new npm deps. Reads every `*_TELEGRAM_BOT_TOKEN` key that matches the
 * Telegram bot-token shape (`<digits>:<token-characters>`), de-duplicates,
 * and reports health + identity per bot.
 *
 * Commands:
 *   status            probe each bot: getMe identity + webhook status
 *   say "<token>" "<chat_id|username>" "text"   quick broadcast (uses YOTE token by default)
 *   list              list token labels + first 6 chars (no secrets)
 *
 * Env:  BOTFATHER_TOKEN_REGEX  override the token-labels regex
 *       (default .*TELEGRAM_BOT_TOKEN)
 * Run:  bun overlord/src/botfather.ts status
 */
import { execSync } from "node:child_process";

const TOKEN_RE = new RegExp(process.env.BOTFATHER_TOKEN_REGEX ?? ".*TELEGRAM_BOT_TOKEN");

function keyring(): Record<string, string> {
  const out = execSync("secretsmith env", { encoding: "utf8", timeout: 30000 });
  const k: Record<string, string> = {};
  for (const m of out.matchAll(/^([A-Z_0-9]+)='(.*)'$/gm)) k[m[1]!] = m[2]!;
  return k;
}

function botTokens(): { label: string; token: string }[] {
  const k = keyring();
  const seen = new Set<string>();
  const out: { label: string; token: string }[] = [];
  for (const [label, value] of Object.entries(k)) {
    if (!TOKEN_RE.test(label)) continue;
    const token = value.trim();
    if (!/^\d{6,12}:[A-Za-z0-9_-]{30,}$/.test(token)) continue; // bot-token shape
    if (seen.has(token)) continue;
    seen.add(token);
    out.push({ label, token });
  }
  return out;
}

async function botMe(token: string): Promise<Record<string, unknown>> {
  const res = await fetch(`https://api.telegram.org/bot${token}/getMe`);
  const json = (await res.json()) as { ok: boolean; result?: Record<string, unknown> };
  return json.ok ? (json.result ?? {}) : { error: json };
}

async function botWebhook(token: string): Promise<Record<string, unknown>> {
  const res = await fetch(`https://api.telegram.org/bot${token}/getWebhookInfo`);
  const json = (await res.json()) as { ok: boolean; result?: Record<string, unknown> };
  return json.ok ? (json.result ?? {}) : { error: json };
}

async function status(): Promise<number> {
  const bots = botTokens();
  if (bots.length === 0) {
    console.error("no matching bot tokens in keyring");
    return 1;
  }
  for (const { label, token } of bots) {
    const me = await botMe(token);
    const webhook = await botWebhook(token);
    if ("error" in me) {
      console.log(`${label.padEnd(28)} ERROR ${JSON.stringify(me.error)}`);
      continue;
    }
    const username = String(me.username ?? "?");
    const name = String(me.first_name ?? "");
    const pending = (webhook.pending_update_count as number) ?? 0;
    const hook = webhook.url ? `webhook=${webhook.url}` : "polling";
    console.log(`${label.padEnd(28)} @${username}  ${name}  pending=${pending}  ${hook}`);
  }
  return 0;
}

async function say(tokenStr: string, chat: string, text: string): Promise<number> {
  const bots = botTokens();
  const token = bots.find((b) => b.token === tokenStr)?.token ?? tokenStr;
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chat, text }),
  });
  const json = (await res.json()) as { ok: boolean; description?: string };
  console.log(json.ok ? `sent to ${chat}` : `FAILED: ${json.description ?? JSON.stringify(json)}`);
  return json.ok ? 0 : 1;
}

const [cmd, ...rest] = Bun.argv.slice(2);
if (cmd === "status" || !cmd) {
  process.exit(await status());
} else if (cmd === "list") {
  for (const { label, token } of botTokens())
    console.log(`${label}  ${token.slice(0, 6)}…`);
} else if (cmd === "say") {
  process.exit(await say(rest[0] ?? "", rest[1] ?? "", rest.slice(2).join(" ")));
} else {
  console.error(`usage: botfather.ts status|list|say "<token>" "<chat>" "text"`);
  process.exit(2);
}