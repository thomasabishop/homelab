# prometheus

Runs as a systemd service on `prometheus.home.arpa` (.64).

## Configuration

On server:

```sh
/etc/prometheus/prometheus.yml
```

Locally, and transferred:

`.prometheus.yml` and `transfer.sh`.

## Proxmox user and service

On LXC, user `prometheus@pve` exists for accessing Proxmox exporter. See on
server `/etc/prometheus/pve.yml`.

A systemd service runs the PVE exported, see on server
`/etc/systemd/system/pve-exporter.service`.

See job `pve` in `prometheus.yml`.

## Targets

- core1.home.arpa
- pve1.home.arpa
- pve2.home.arpa
- pve3.home.arpa

View targets at
[prometheus.home.arpa/targets](https://prometheus.home.arpa/targets)
