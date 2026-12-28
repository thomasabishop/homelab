# Future work

## DNS

- Second Pi-hole, primary on bare metal (separate failure domain from pve1)
- Keep the two Pi-holes in sync with nebula-sync
- Unbound alongside each Pi-hole: Pi-hole filters, Unbound resolves
  - Start in recursive mode to learn, then consider forwarding to Quad9 over DNS-over-TLS
  - DNSSEC validation, QNAME minimisation, hardening settings
- Move `home.arpa` records out of Pi-hole into Unbound `local-data`, kept in git
  - Maybe generate them from `homelab.json` hostnames
  - Maximalist: a separate NSD server, authoritative for `home.arpa`
- keepalived virtual IP shared by both DNS nodes; point the Fritz!Box and WireGuard at it
- Once there are two Pi-holes: Fritz!Box and WireGuard DNS list Pi-holes only, so Quad9 drops out as the fallback
- Pi-hole group for WireGuard clients (optional ad-blocking on the VPN)
- Check Pi-hole conditional forwarding covers only the reverse zone

## IPv6

- Native IPv4 from Zen; IPv6 support was enabled but not connecting (checked 2026-12-04). Untick "IPv6 support enabled" so it can't come up on its own with the ISP's DNSv6
- LAN still hands out ULAs (`fd26:…`); harmless
- If I turn it on to learn it, configure it properly:
  - ULAs on the Fritz!Box
  - a fixed ULA for each Pi-hole
  - Fritz!Box DNSv6 pointed at Pi-hole

## Network

- A proper firewall/router (e.g. OPNsense) to force all DNS through Pi-hole: block outbound port 53/853 and known DNS-over-HTTPS endpoints
- Diagram: add the planned DNS layout (`docs/`) once it's built, and update `homelab.json`

## Services

- Vaultwarden
- Garage S3 server

