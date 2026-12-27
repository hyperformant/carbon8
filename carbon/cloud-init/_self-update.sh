# Self-update. Installs /usr/local/lib/carbon8/self-update.sh,
# the public keys it accepts and a systemd timer, so a Docker Compose server
# moves its Traefik to the newest patch on carbon8's signed list (servers.txt on the channel branch) with no deploy, and goes back
# when the app stops answering. Never a new minor, never a lower version, never
# an image outside the repository the server already runs.
# The caller sets VC_SELF_UPDATE_DIR (the project directory) and
# VC_SELF_UPDATE_KEYS (PEM public keys); src/lib/self-update.js does.
# POSIX sh, no brace-style placeholders. Only root installs.
# Why: docs/decisions/2026-12-26-a-server-updates-itself-from-a-signed-list.md
if [ "$(id -u)" = 0 ] && [ -n "$VC_SELF_UPDATE_DIR" ] && [ -n "$VC_SELF_UPDATE_KEYS" ]; then
mkdir -p /usr/local/lib/carbon8 /var/lib/carbon8/self-update
rm -rf /usr/local/lib/carbon8/channel-keys
mkdir -p /usr/local/lib/carbon8/channel-keys
printf '%s\n' "$VC_SELF_UPDATE_KEYS" | awk '/BEGIN PUBLIC KEY/ { n++ } n { print > ("/usr/local/lib/carbon8/channel-keys/" n ".pem") }'
# A deploy is a fresh start: a version this server once went back from may be tried again.
rm -f /var/lib/carbon8/self-update/failed
cat > /usr/local/lib/carbon8/self-update.sh <<'VC_SELF_UPDATE_EOF'
#!/bin/sh
PATH=/usr/local/bin:/usr/local/sbin:/usr/sbin:/usr/bin:/sbin:/bin; export PATH
# Moves this server's Traefik to the newest patch on carbon8's signed list.
# See carbon/cloud-init/_self-update.sh.
DIR=${1:?usage: self-update.sh <project directory>}
SOURCE=${CARBON8_UPDATE_SOURCE:-https://raw.githubusercontent.com/hyperformant/carbon8/channel/servers.txt}
KEYS=${CARBON8_UPDATE_KEYS:-/usr/local/lib/carbon8/channel-keys}
STATE=${CARBON8_UPDATE_STATE:-/var/lib/carbon8/self-update}
PORT=${CARBON8_UPDATE_PORT:-443}
WAIT=${CARBON8_UPDATE_WAIT:-60}
SETTLE=${CARBON8_UPDATE_SETTLE:-10}

log() { echo "[self-update] $*"; }
value() { sed -n "s/^$1=//p" "$DIR/.env" | tail -n 1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"; }

[ -f "$DIR/.env" ] && [ -f "$DIR/vc-compose" ] || { log "no project in $DIR"; exit 0; }
for tool in curl openssl flock docker; do
  command -v "$tool" >/dev/null 2>&1 || { log "$tool is not installed, nothing changed"; exit 1; }
done
cd "$DIR" || exit 0
if [ "$(value CARBON8_SELF_UPDATE)" = off ]; then log "off (CARBON8_SELF_UPDATE in .env)"; exit 0; fi
# A deploy waits for this lock before it writes the project or starts the
# stack (setupServerFiles, reconcile.sh), and this run stays out of its way.
if pgrep -f "$DIR/reconcile.sh" >/dev/null 2>&1; then log "a deploy is running, nothing to do"; exit 0; fi
mkdir -p "$STATE"
exec 9>"$STATE/lock"
flock -n 9 || { log "already running"; exit 0; }
WORK=$(mktemp -d) || exit 0
trap 'rm -rf "$WORK"' EXIT

# The list, at most 64 KiB. Unreachable is not a fault: the next run reads it.
case "$SOURCE" in
  /*) cp "$SOURCE" "$WORK/list" 2>/dev/null ;;
  *) curl -fsS --proto '=https' --max-time 30 --max-filesize 65536 -o "$WORK/list" "$SOURCE" 2>/dev/null ;;
esac || { log "the list is not reachable"; exit 0; }
[ "$(wc -c < "$WORK/list")" -le 65536 ] || { log "the list is too large"; exit 1; }

# Each `sig` line signs every byte before the first of them. One signature
# by one accepted key is enough, which is how a key is replaced.
sed '/^sig /,$d' "$WORK/list" > "$WORK/body"
sed -n 's/^sig //p' "$WORK/list" > "$WORK/sigs"
SIGNED=
while read -r sig; do
  printf '%s' "$sig" | openssl base64 -d -A > "$WORK/sig" 2>/dev/null || continue
  for key in "$KEYS"/*.pem; do
    [ -f "$key" ] || continue
    if openssl pkeyutl -verify -pubin -inkey "$key" -rawin -in "$WORK/body" -sigfile "$WORK/sig" >/dev/null 2>&1; then
      SIGNED=1
      break 2
    fi
  done
done < "$WORK/sigs"
[ -n "$SIGNED" ] || { log "the list's signature does not verify, nothing changed"; exit 1; }
[ "$(sed -n 1p "$WORK/body")" = "carbon8-servers 1" ] || { log "not a list this version reads"; exit 0; }

# The newest listed patch of the image $1: the same repository, the same
# major.minor, a higher version. Prints nothing when there is none.
newer() {
  awk -v cur="$1" '
    function parse(ref, out,   a, b) {
      if (ref !~ /^ghcr\.io\/hyperformant\/[a-z0-9][a-z0-9-]*:v?[0-9]+(\.[0-9]+)+@sha256:[0-9a-f]+$/) return 0
      split(ref, a, "@")
      if (length(a[2]) != 71) return 0
      split(a[1], b, ":")
      out["repo"] = b[1]
      out["v"] = b[2]
      sub(/^v/, "", out["v"])
      return 1
    }
    function cmp(x, y,   p, q, n, m, i) {
      n = split(x, p, ".")
      m = split(y, q, ".")
      for (i = 1; i <= n || i <= m; i++) if (p[i] + 0 != q[i] + 0) return (p[i] + 0 > q[i] + 0) ? 1 : -1
      return 0
    }
    function minor(v,   p) { split(v, p, "."); return p[1] "." p[2] }
    BEGIN { ours = parse(cur, c); best = c["v"] }
    ours && NR > 1 && parse($0, r) && r["repo"] == c["repo"] && minor(r["v"]) == minor(c["v"]) && cmp(r["v"], best) > 0 { best = r["v"]; found = $0 }
    END { if (found != "") print found }
  ' "$WORK/body"
}

APEX=$(value DOMAIN)
[ -n "$APEX" ] || APEX=localhost
# The app answers through Traefik, on this server, whatever DNS says.
healthy() {
  [ "$(curl -ksS -o /dev/null -m 5 -w '%{http_code}' --resolve "$APEX:$PORT:127.0.0.1" "https://$APEX:$PORT/api/health" 2>/dev/null)" = 200 ]
}
started() {
  CID=$(sh vc-compose ps -q "$1" 2>/dev/null | head -n 1)
  [ -n "$CID" ] || return 1
  docker inspect -f '{{.State.Running}} {{.State.Restarting}} {{.State.StartedAt}}' "$CID" 2>/dev/null
}
# Up, answering, and still the same start a little later: a crash loop fails here.
settled() {
  END=$(( $(date +%s) + WAIT ))
  until FIRST=$(started "$1") && [ "${FIRST%% 20*}" = "true false" ] && healthy; do
    [ "$(date +%s)" -lt "$END" ] || return 1
    sleep 2
  done
  sleep "$SETTLE"
  [ "$(started "$1")" = "$FIRST" ] && healthy
}
record() {
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) $*" >> "$STATE/history"
  tail -n 50 "$STATE/history" > "$STATE/history.new" && mv -f "$STATE/history.new" "$STATE/history"
}

RESULT=0
# $1: the .env key that names the image, $2: its compose service.
update() {
  NOW=$(value "$1")
  NEXT=$(newer "$NOW")
  [ -n "$NEXT" ] || return 0
  if grep -qxF "$NEXT" "$STATE/failed" 2>/dev/null; then log "$2: $NEXT did not work here before, not trying it again"; return 0; fi
  started "$2" >/dev/null || { log "$2 is not running, nothing to do"; return 0; }
  healthy || { log "$2: the app is not answering now, so nothing changes"; return 0; }
  log "$2: $NOW to $NEXT"
  env "$1=$NEXT" sh vc-compose pull --quiet "$2" >/dev/null 2>&1 || { log "$2: could not pull $NEXT"; return 0; }
  # Compose reads the shell's value before .env, so .env still names the old
  # image until the new one has proved itself.
  if env "$1=$NEXT" sh vc-compose up -d --no-deps "$2" >/dev/null 2>&1 && settled "$2"; then
    # A deploy may have written .env meanwhile: then its choice stands.
    if [ "$(value "$1")" = "$NOW" ]; then
      cp -p .env .env.self-update && sed "s|^$1=.*|$1=$NEXT|" .env > .env.self-update && mv -f .env.self-update .env
    else
      log "$2: .env changed during the update, leaving it as it is"
    fi
    record "updated $2 $NEXT"
    log "$2: updated"
    return 0
  fi
  echo "$NEXT" >> "$STATE/failed"
  record "went-back $2 $NEXT"
  log "$2: the app stopped answering on $NEXT, going back to $NOW"
  RESULT=1
  sh vc-compose up -d --no-deps "$2" >/dev/null 2>&1
  settled "$2" || log "$2: still not answering on $NOW, run carbon8 deploy"
}
update TRAEFIK_IMAGE traefik
exit "$RESULT"
VC_SELF_UPDATE_EOF
chmod 755 /usr/local/lib/carbon8/self-update.sh
cat > /etc/systemd/system/carbon8-self-update.service <<VC_SELF_UPDATE_UNIT_EOF
[Unit]
Description=Move Traefik to the newest listed patch
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/lib/carbon8/self-update.sh $VC_SELF_UPDATE_DIR
TimeoutStartSec=900
VC_SELF_UPDATE_UNIT_EOF
# From when the timer starts, so never in the middle of the deploy that
# installed it, and spread over an hour so servers do not all move at once.
cat > /etc/systemd/system/carbon8-self-update.timer <<'VC_SELF_UPDATE_TIMER_EOF'
[Unit]
Description=Check for a listed patch every six hours

[Timer]
OnActiveSec=6h
OnUnitActiveSec=6h
RandomizedDelaySec=1h

[Install]
WantedBy=timers.target
VC_SELF_UPDATE_TIMER_EOF
systemctl daemon-reload
systemctl enable carbon8-self-update.timer
systemctl restart carbon8-self-update.timer
fi
