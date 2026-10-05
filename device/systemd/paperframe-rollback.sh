#!/bin/sh
# Paperframe: run by paperframe-rollback.service when paperframe-netd keeps failing to start.
# Plain sh (+ python3 stdlib for one JSON read), so it works whatever state the package is in.
#  * An update is pending → put the previous software (and unit files) back, report it, restart.
#  * No update pending → wait, clear the failure and start netd again: the Wi-Fi keeper never stays dead.
P=/var/lib/paperframe-net/update-pending.json
A=/opt/paperframe
U=/var/lib/paperframe-net/units.prev
R=/var/lib/paperframe-net/command-results

if [ -f "$P" ] && [ -d "$A/paperframe.prev" ]; then
  ID=$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("id",""))' "$P" 2>/dev/null)
  FROM=$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("from",""))' "$P" 2>/dev/null)
  TO=$(/usr/bin/python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get("to",""))' "$P" 2>/dev/null)
  rm -rf "$A/paperframe.broken"
  [ -d "$A/paperframe" ] && mv "$A/paperframe" "$A/paperframe.broken"
  mv "$A/paperframe.prev" "$A/paperframe"
  if [ -d "$U" ]; then cp "$U"/*.service /etc/systemd/system/ 2>/dev/null; fi
  if [ -n "$ID" ]; then
    mkdir -p "$R"
    printf '{"id": "%s", "ok": false, "result": "%s could not start; went back to %s"}\n' "$ID" "$TO" "$FROM" > "$R/$ID.json"
  fi
  rm -f "$P"
  systemctl daemon-reload
  systemctl reset-failed paperframe-netd.service
  systemctl restart paperframe.service paperframe-netd.service
  exit 0
fi

sleep 60
systemctl reset-failed paperframe-netd.service
systemctl start paperframe-netd.service
exit 0
