#!/usr/bin/env bash
set -euo pipefail

umask 077
exec 9>/run/lock/hexmap-backup.lock
flock -n 9 || exit 0

export PATH=/opt/node-v24.21.0/bin:/usr/bin:/bin
database=/var/lib/hexmap/production/hexmap.sqlite
backup_dir=/var/lib/hexmap/backups/production
stamp=$(date -u +%Y-%m-%dT%H-%M-%SZ)
hour=$(date -u +%H)
weekday=$(date -u +%u)
backup="$backup_dir/hexmap-$stamp.sqlite"

install -d -o hexmap -g hexmap -m 0700 "$backup_dir"
cd /opt/hexmap/current
/usr/sbin/runuser -u hexmap -- env HEXMAP_DATABASE="$database" /opt/node-v24.21.0/bin/npm run --silent server:backup -- "$backup"
sha256sum "$backup" > "$backup.sha256"

rclone --config /etc/hexmap/rclone.conf copyto "$backup" "hexmap-crypt:hourly/$(basename "$backup")" --size-only
rclone --config /etc/hexmap/rclone.conf copyto "$backup.manifest.json" "hexmap-crypt:hourly/$(basename "$backup.manifest.json")" --size-only
rclone --config /etc/hexmap/rclone.conf copyto "$backup.sha256" "hexmap-crypt:hourly/$(basename "$backup.sha256")" --size-only

if [[ "$hour" == "00" ]]; then
  rclone --config /etc/hexmap/rclone.conf copy "$backup_dir" "hexmap-crypt:daily/$stamp" --include "$(basename "$backup")*" --size-only
fi
if [[ "$weekday" == "7" && "$hour" == "00" ]]; then
  rclone --config /etc/hexmap/rclone.conf copy "$backup_dir" "hexmap-crypt:weekly/$stamp" --include "$(basename "$backup")*" --size-only
fi

rclone --config /etc/hexmap/rclone.conf delete hexmap-crypt:hourly --min-age 25h --rmdirs
rclone --config /etc/hexmap/rclone.conf delete hexmap-crypt:daily --min-age 8d --rmdirs
rclone --config /etc/hexmap/rclone.conf delete hexmap-crypt:weekly --min-age 29d --rmdirs
find "$backup_dir" -maxdepth 1 -type f -name 'hexmap-*.sqlite*' -mtime +2 -delete

printf '{"ok":true,"createdAt":"%s","offHost":"r2","encrypted":true}\n' "$stamp"
