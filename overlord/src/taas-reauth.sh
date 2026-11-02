#!/usr/bin/env bash
# taas-reauth.sh — re-auth the TaaS Telegram session WITHOUT the architect's screen.
#
# WHY THIS EXISTS (2026-11-02, learned the hard way):
#   The Telegram login code does NOT arrive as an SMS or a notification.
#   It lands INSIDE the Nagram app (package nu.gpu.nagram — a Telegram fork)
#   as a message in the TELEGRAM SERVICE-NOTIFICATIONS CHAT (id 777000,
#   username "telegram", verified avatar). Reading the code requires:
#     - Pixel unlocked (PIN gate = architect's hardware auth; A2A doctrine)
#     - Nagram foregrounded, service chat open
#     - uiautomator dump with the FRESHEST code at the BOTTOM of the chat
#
# CHAT ID FOR FUTURE USE: the login-code sender is Telegram's own service
#   account, peer id 777000 (username "telegram"; the "Verified / Service
#   notifications" chat). Deep-link to it: tg://resolve?domain=telegram
#
# ACCOUNT IDENTITY (verified from Nagram Settings, 2026-11-02): the estate
#   Nagram account that receives the codes is @puppertrix / "Pup Trix"
#   (phone 13036673831 = TaaS keyring YOTE_TELEGRAM_PHONE). Codes for THIS
#   phone land in the service chat of THIS account.
#
# FLOW:
#   1. GET  /telegram/login          → Telegram pushes a code to Nagram
#   2. Open Nagram service chat      → read "Login code: XXXXX"
#   3. POST /telegram/login {code}   → session saved to keyring
#   4. GET  /telegram/status         → expect {"ok":true}
#
# USAGE: ./taas-reauth.sh            (phone must be unlocked; ADB on :37397)
set -euo pipefail

TAAS=http://127.0.0.1:25243
ADB=(adb -s 10.0.0.77:37397)
SERIAL=10.0.0.77:37397
NAGRAM=nu.gpu.nagram/org.telegram.ui.LaunchActivity
DUMP_FILE=/sdcard/taas-reauth-ui.xml
LOCAL_DUMP=/tmp/taas-reauth-ui.xml

echo "== status before =="
curl -s -m 8 "$TAAS/telegram/status"; echo

ALIVE=$(curl -s -m 8 "$TAAS/telegram/status" | python3 -c "import sys,json; print(json.load(sys.stdin).get('ok'))")
if [ "$ALIVE" = "True" ]; then
  echo "session already alive — nothing to do"
  exit 0
fi

echo "== sending login code request =="
curl -s -m 15 "$TAAS/telegram/login"; echo

echo "== waking + opening Nagram service chat =="
"${ADB[@]}" shell input keyevent KEYCODE_WAKEUP 2>/dev/null || true
"${ADB[@]}" shell am start -a android.intent.action.VIEW -d 'tg://resolve?domain=telegram' 2>/dev/null || true

# Poll the UI dump until a fresh code appears (codes expire ~5 min; the newest
# is at the BOTTOM of the chat after the most recent "November 1" divider).
for attempt in 1 2 3 4 5 6; do
  "${ADB[@]}" shell uiautomator dump "$DUMP_FILE" >/dev/null 2>&1 || true
  "${ADB[@]}" shell cat "$DUMP_FILE" > "$LOCAL_DUMP" 2>/dev/null || true
  CODE=$(python3 - "$LOCAL_DUMP" <<'PY'
import re, sys
try:
    s = open(sys.argv[1]).read()
except Exception:
    sys.exit(0)
# All "Login code: XXXXX" occurrences; the LAST one is the freshest.
codes = re.findall(r'Login code: (\d{5,6})', s)
print(codes[-1] if codes else "")
PY
  )
  if [ -n "$CODE" ]; then
    echo "== code found: $CODE =="
    break
  fi
  sleep 2
done

if [ -z "${CODE:-}" ]; then
  echo "ERROR: no code visible in Nagram service chat. Is the phone unlocked?" >&2
  exit 1
fi

echo "== posting code =="
curl -s -m 25 -X POST "$TAAS/telegram/login" -H "Content-Type: application/json" -d "{\"code\": \"$CODE\"}"; echo

echo "== status after =="
curl -s -m 8 "$TAAS/telegram/status"; echo