# Topics

## LANS, WANs and VLANs

- LANs, WANs and VLANs
  - What a LAN and a WAN are (e.g. the Fritz!Box's LAN side vs its WAN uplink)
  - What a VLAN is: several logical LANs on one physical switch
  - How VLANs differ from LANs and WANs
  - 802.1Q tagging, trunk vs access ports
  - What VLANs are used for in a homelab (IoT, guest, management networks)
-
## OSI Network model 

 The OSI model
  - The seven layers, and how they map onto the TCP/IP model I already know
  - Why layers 5 and 6 (session, presentation) have no clear TCP/IP counterpart
  - The shorthand it survives in: L2 switch, L3 switch, L4 vs L7 load balancing
  - Where awkward protocols sit (ARP, VLAN tags, TLS, VPN tunnels)
  - Why it's taught everywhere but TCP/IP won

## DNS fundamentals

- Recursive vs authoritative DNS
  - What each one does
  - How a query walks root → TLD → authoritative
- Forwarders (what the Fritz!Box does)
  - Caching
  - How it picks between preferred and alternative servers
- How clients choose among several DNS servers
  - Android, iOS, Linux (systemd-resolved)
  - Why the listed order isn't guaranteed
- DNS rebind protection
  - What it guards against
  - Why `home.arpa` names need an exception
- Local domain names
  - `home.arpa` (RFC 8375)
  - `.local` (mDNS)
  - `fritz.box`
- Reverse DNS
  - PTR records
  - Pi-hole conditional forwarding

## DNS privacy and security

- DNSSEC
  - How validation works
  - What it does and doesn't protect
- Unbound privacy and hardening
  - QNAME minimisation
  - The other `harden-*` settings
- Encrypted DNS
  - DNS-over-TLS (port 853)
  - DNS-over-HTTPS
  - DNSCrypt
- Who sees your queries
  - Recursive resolution: no single provider, but the ISP sees plaintext
  - Forwarding to Quad9: the ISP sees nothing, Quad9 sees everything
- Ways round Pi-hole
  - Browser DNS-over-HTTPS: Firefox's canary domain, Chrome's auto-upgrade
  - Devices with hardcoded DNS (IoT, Chromecast)
- Quad9
  - Governance and logging policy
  - The Sony Music case
  - The France withdrawal

## IPv6

- My line
  - Native IPv4 from Zen, IPv6 not connected (checked 2026-12-04)
  - DS-Lite and CGNAT: what they are and why they'd matter
- Addressing
  - ULAs (`fd00::/8`)
  - SLAAC
  - Router advertisements
  - DHCPv6
- IPv6 DNS
  - How clients get IPv6 DNS servers: RDNSS in router advertisements vs DHCPv6
  - How that bypasses IPv4-only DNS setups
- The "disable it vs configure it properly" debate

## High availability

- VRRP and keepalived
  - Virtual IPs
  - Priorities
  - Health-check scripts
- nebula-sync (formerly gravity-sync)
  - What it syncs
  - What it doesn't
- Failure domains
  - Why a second Pi-hole on the same Proxmox host doesn't count as redundancy

## VPN

- WireGuard basics
  - Keys
  - `AllowedIPs`
  - Split vs full tunnel
- The Fritz!Box's WireGuard
  - How it implements it
  - Which DNS its client configs push

## Storage health (Linux)

- How drives wear out
  - HDDs
    - Bad and reallocated sectors
    - Mechanical wear (bearings, heads)
    - Bit rot
  - SSDs
    - NAND write endurance (TBW)
    - Wear levelling and spare blocks
    - Charge loss when left unpowered
- SMART
  - Key attributes: reallocated, pending and uncorrectable sectors, wear level, percentage used
  - How far to trust it
- Inspecting drives
  - `smartctl` (smartmontools)
  - `nvme-cli` (`nvme smart-log`)
  - Short and long self-tests
  - `badblocks` surface scans (read-only vs destructive modes)
- Monitoring
  - The `smartd` daemon: scheduled tests and alerts
  - Proxmox's disk health view
- Filesystem checks and repair
  - `fsck` / `e2fsck`
  - Checksumming filesystems (ZFS, Btrfs) and scrubs
- SSD maintenance
  - TRIM (`fstrim.timer`)
  - Secure erase: `hdparm`, `nvme format`
- Repair vs replace
  - What can actually be repaired: remapped sectors, filesystem repair
  - When to replace the drive and restore from backup
