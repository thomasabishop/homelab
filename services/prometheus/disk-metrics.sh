#!/bin/bash
# Adds the size of each physical drive, and the space used on it, to node_exporter.
# Run as root on each metal host. Safe to run more than once.
set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this as root" >&2
  exit 1
fi

mkdir -p /var/lib/prometheus/node-exporter

cat >/usr/local/bin/disk-metrics.sh <<'EOF'
#!/bin/bash
# Writes metrics for node_exporter's textfile collector.
set -euo pipefail
export LC_ALL=C

DIR="${1:-/var/lib/prometheus/node-exporter}"
TMP="$(mktemp "$DIR/disk-metrics.XXXXXX")"
trap 'rm -f "$TMP"' EXIT

# Physical drives
lsblk -bdnr -o NAME,TYPE,SIZE,ROTA,MODEL | while read -r name type size rota model; do
  [ "$type" = "disk" ] || continue
  [ "$size" -gt 0 ] || continue
  case "$name" in zram*|zd*|rbd*|nbd*|loop*|ram*) continue ;; esac
  model="$(printf '%b' "${model:-unknown}" | tr -d '"\\' | sed 's/ *$//')"
  if [ "$rota" = "1" ]; then kind="HDD"; else kind="SSD"; fi
  case "$name" in nvme*) kind="NVMe" ;; esac
  printf 'metal_disk_size_bytes{device="%s",model="%s",type="%s"} %s\n' "$name" "$model" "$kind" "$size"
done >> "$TMP"

# Space used per drive = mounted filesystems + LVM-thin pools (LXC/VM disks)
drive_of() { lsblk -nrso NAME,TYPE "$1" 2>/dev/null | awk '$2 == "disk" { print $1; exit }' || true; }

{
  df -B1 --output=source,used -x tmpfs -x devtmpfs -x overlay 2>/dev/null |
    awk '$1 ~ "^/dev/" && !seen[$1]++ { print $1, $2 }' || true
  if command -v lvs >/dev/null 2>&1; then
    # A volume group spanning several drives is counted against its first one
    lvs --noheadings --units b --nosuffix --separator '|' \
      -o vg_name,lv_size,data_percent -S 'segtype=thin-pool' | tr -d ' ' |
      while IFS='|' read -r vg size pct; do
        [ -n "$vg" ] || continue
        pv="$(vgs --noheadings -o pv_name "$vg" | awk 'NR == 1 { print $1 }')"
        awk -v p="$pv" -v s="$size" -v c="$pct" 'BEGIN { printf "%s %.0f\n", p, s * c / 100 }'
      done
  fi
} | while read -r src used; do
  drive="$(drive_of "$src")"
  if [ -n "$drive" ]; then echo "$drive $used"; fi
done | awk '{ sum[$1] += $2 }
  END { for (d in sum) printf "metal_disk_used_bytes{device=\"%s\"} %.0f\n", d, sum[d] }' >> "$TMP"

chmod 644 "$TMP"
mv "$TMP" "$DIR/disk-metrics.prom"
EOF
chmod 755 /usr/local/bin/disk-metrics.sh

cat >/etc/systemd/system/disk-metrics.service <<'EOF'
[Unit]
Description=Write disk metrics for node_exporter

[Service]
Type=oneshot
ExecStart=/usr/local/bin/disk-metrics.sh
EOF

cat >/etc/systemd/system/disk-metrics.timer <<'EOF'
[Unit]
Description=Update disk metrics every 5 minutes

[Timer]
OnBootSec=1min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now disk-metrics.timer
systemctl start disk-metrics.service

echo "== $(hostname) =="
cat /var/lib/prometheus/node-exporter/disk-metrics.prom
