## Uptime Kuma (core1)

- **URL:** http://core1.home.arpa:3001
- **Runs as:** `uptime-kuma` (system user, no login shell)
- **App code:** `/opt/uptime-kuma`
- **Data (database, uploads):** `/var/lib/uptime-kuma/data`
- **systemd unit:** `/etc/systemd/system/uptime-kuma.service`
- **Runtime:** Node.js 20.4+ from apt, no Docker

### Commands

    systemctl status uptime-kuma
    systemctl restart uptime-kuma
    journalctl -u uptime-kuma -f

After editing the unit file, run `systemctl daemon-reload`, then restart.

### Update

Releases: https://github.com/louislam/uptime-kuma/releases

As root, stop and back up:

    systemctl stop uptime-kuma
    cp -a /var/lib/uptime-kuma/data /var/lib/uptime-kuma/data.bak-$(date +%F)
    su -s /bin/bash - uptime-kuma

As uptime-kuma (replace <version> with the release tag):

    cd /opt/uptime-kuma
    git fetch --all --tags
    git checkout <version> --force
    npm install --omit=dev --no-audit
    npm run download-dist
    exit

As root again:

    systemctl start uptime-kuma
    journalctl -u uptime-kuma -f

### Backup

Stop the service, copy `/var/lib/uptime-kuma/data`, then start it again.