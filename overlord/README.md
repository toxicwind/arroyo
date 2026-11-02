# arroyo/overlord

Telegram-as-a-Service (TaaS) overlord on yote. Owns the estate's MTProto user
session: rig/agent bots are created via @BotFather under the estate account.

## Surfaces
- HTTP API on `:25243` (loopback): `/telegram/status`, `/telegram/login`,
  `/telegram/newbot`, `/health`.
- MCP tools `taas-telegram:telegram_status` / `telegram_newbot` federated via
  the thresher gateway.
- Keyring: `YOTE_TELEGRAM_API_ID/HASH/PHONE`, `TELEGRAM_USER_SESSION` (session),
  `TELEGRAM_BOT_TOKEN_<agent>` (per-bot).

## Session re-auth (when `/telegram/status` → `ok:false`)
The login code does NOT arrive as SMS or notification — it lands inside the
Nagram fork (`nu.gpu.nagram`) on the estate Pixel, in the Telegram
service-notifications chat (peer **777000**, username `telegram`). The account
that receives codes is **@puppertrix / "Pup Trix"** (13036673831).

One-shot helper: `src/taas-reauth.sh` (status → send code → deep-link
`tg://resolve?domain=telegram` → read newest code → POST → verify). Requires
the Pixel unlocked (architect's hardware auth gate). Headless lanes:
`CopyCodeReceiver` (intent `org.telegram.messenger.ACTION_COPY_CODE`) +
`ExternalActionActivity` (tg:// deep-links).

## Files
- `src/taas.ts` — TaaS HTTP+MCP server (BotFather driver, session mgmt)
- `src/taas-reauth.sh` — re-auth helper (2026-11-02, proven live)
- `src/probe-botfather.ts` — inbound probe/seeding
