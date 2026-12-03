# Radicale

<!-- generated:start: rewritten from homelab.json on every run; edit that file, not this block -->

| | |
|---|---|
| **Runs in** | LXC `radicale` |
| **IP** | `192.168.178.66` |
| **Hostname** | `radicale.home.arpa` |
| **Network** | LAN · `192.168.178.0/24` |
| **Host** | pve1 (ThinkPad X220, Proxmox VE, `192.168.178.68`) |
| **Path** | Internet → Fritz!Box → Switch → pve1 → Radicale (LXC) |
| **Ports** | `5232` frontend |

<!-- generated:end -->

## What it does

Lightweight CalDAV/CardDAV server that syncs calendars, contacts and tasks to phones and desktop apps.

## Crib

Installed by hand. Radicale can come from Debian's package (`apt install radicale`) or from pip, and the two put files in different places. Paths below are for the Debian package unless noted *(verify which you used)*. `<IP>` means the IP in the table above.

- **Web UI / client URL:** `http://<IP>:5232/`. Log in here to create calendars and address books; clients use the same URL.
- **Config:** `/etc/radicale/config` (a pip install for one user uses `~/.config/radicale/config`). The key settings:
  - `[server] hosts = 0.0.0.0:5232`: the default listens on localhost only, so this must be set for LAN access
  - `[auth] type = htpasswd` and `htpasswd_filename = …`
  - `[storage] filesystem_folder = …`
- **Users:** the htpasswd file named in `htpasswd_filename`, often `/etc/radicale/users`. Add a user with `htpasswd -B /etc/radicale/users <name>` (needs `apache2-utils`).
- **Data:** `/var/lib/radicale/collections/` holds plain `.ics`/`.vcf` files. This is the folder to back up.
- **Service:** `radicale` (Debian package): `systemctl restart radicale`. A pip install needs its own unit; find it with `systemctl list-units | grep -i radicale`.
- **Port:** 5232 tcp
- **Logs:** `journalctl -u radicale`
- **Update:** `apt update && apt upgrade` (Debian package) or `python3 -m pip install --upgrade radicale` (pip)
