# Reading list

Companion to `topics.md`: its `##` sections, with a `###` for each of its top-level bullets.

`*` = must read. Everything else is optional, for when something needs more depth.

## LANS, WANs and VLANs

- \* [What are VLANs? The simplest explanation](https://www.youtube.com/watch?v=MmwF1oHOvmg) (video, Practical Networking)
  - Access vs trunk ports, 802.1Q tagging, the native VLAN
- [Home lab networking 101: VLANs, subnets and segmentation](https://virtualizationhowto.com/2025/10/home-lab-networking-101-vlans-subnets-and-segmentation-for-beginners) (virtualizationhowto.com)
  - The homelab angle: trusted, servers, IoT and guest networks

## OSI Network model

- \* [What's the OSI model?](https://jvns.ca/blog/2021/05/11/what-s-the-osi-model-/) (blog, Julia Evans)
  - Starts from TCP/IP, which is where I'm coming from; what people actually mean by "layer 2" etc.
- \* [Understanding the OSI model](https://www.professormesser.com/network-plus/n10-009/n10-009-video/understanding-the-osi-model-n10-009/) (video, Professor Messer)
  - Layer by layer, as the exam-and-vendor world uses it
- [That OSI model refuses to die](https://blog.apnic.net/2023/12/12/that-osi-model-refuses-to-die/) (APNIC blog)
  - Where it fits and where it doesn't
- [The OSI Deprogrammer](https://docs.google.com/document/d/1iL0fYmMmariFoSvLd9U5nPVH1uFKC7bvVasUcYq78So/mobilebasic) (book draft, Robert Graham)
  - Book-length polemic against teaching it; dip in
- [OSI: The Internet that wasn't](https://spectrum.ieee.org/osi-the-internet-that-wasnt) (IEEE Spectrum)
  - The history: why TCP/IP won the protocol wars

## DNS fundamentals

Start here:

- \* [How DNS Works](https://wizardzines.com/zines/dns) (zine, Julia Evans): I own a copy
- [Mess With DNS](https://jvns.ca/blog/2021/12/15/mess-with-dns/) (Julia Evans)
  - Free playground for experimenting with real records

### Recursive vs authoritative DNS

- \* [DNS server types](https://www.cloudflare.com/learning/dns/dns-server-types/) (Cloudflare)
  - Recursive resolver vs root, TLD and authoritative servers
- [How DNS works under the hood (packet by packet)](https://www.youtube.com/watch?v=3FPaTvCJojQ) (video)

### Forwarders (what the Fritz!Box does)

- \* [DNS resolution process](https://docs.netgate.com/pfsense/en/latest/services/dns/resolution-process.html) (pfSense docs)
  - The clearest definition of resolver vs forwarder
- \* [Pi-hole as all-around DNS solution (Unbound)](https://docs.pi-hole.net/guides/dns/unbound/) (Pi-hole docs)
  - The practical option to weigh against forwarding to Quad9
- \* [Pi-hole with a Fritz!Box](https://docs.pi-hole.net/routers/fritzbox/) (Pi-hole docs)
  - The two ways to wire them together, conditional forwarding, and the DNS loop to avoid

### How clients choose among several DNS servers

- \* [DNS server priority and fallback for Pi-hole](https://forum.openwrt.org/t/dns-server-priority-fallback-for-pihole/178802) (OpenWrt forum)
  - Why a Pi-hole listed as "primary" gets bypassed
- `systemd-resolved` man page, for Linux
- Gap: nothing good found on Android's or iOS's behaviour.

### DNS rebind protection

- \* [Fritz!Box routers and DDEV](https://ddev.com/blog/fritzbox-routers-and-ddev/) (blog)
  - Rebind protection getting in the way, and the fix
- AVM knowledge base: "No DNS resolution of private IP addresses"
  - The links 404'd; search `en.fritz.com` for the title

### Local domain names

- \* [What domain name to use for your home network](https://www.ctrl.blog/entry/homenet-domain-name/) (Ctrl blog)
  - `home.arpa` vs `.local` (mDNS clash) vs `.lan`
- [RFC 8375: Special-use domain `home.arpa.`](https://www.rfc-editor.org/rfc/rfc8375)

### Reverse DNS

- \* [DNSSEC causes SERVFAIL for PTR lookups with conditional forwarding to Fritz!Box](https://discourse.pi-hole.net/t/possible-bug-dnssec-causes-servfail-for-reverse-ptr-lookups-with-conditional-forwarding-to-fritz-box/87018) (Pi-hole forum)
  - Directly relevant to my setup
- [Conditional forwarding and split horizon DNS](https://discourse.pi-hole.net/t/conditional-forwarding-and-split-horizon-dns/83304) (Pi-hole forum)

## DNS privacy and security

### DNSSEC

- \* [How DNSSEC works](https://www.cloudflare.com/learning/dns/dnssec/how-dnssec-works/) (Cloudflare)
  - The chain of trust; it proves answers are authentic, it doesn't hide them

### Unbound privacy and hardening

- The Pi-hole Unbound guide above is the starting config
- [RFC 9156: QNAME minimisation](https://www.rfc-editor.org/rfc/rfc9156)
  - Short; sections 1–2 are enough
- [`unbound.conf` reference](https://unbound.docs.nlnetlabs.nl/en/latest/manpages/unbound.conf.html) (NLnet Labs)
  - Look up the `harden-*` options here as you meet them

### Encrypted DNS

- \* [DNS over TLS vs DNS over HTTPS](https://www.cloudflare.com/learning/dns/dns-over-tls/) (Cloudflare)

### Who sees your queries

- Gap: no single good piece. The Pi-hole Unbound guide (under Forwarders) and the Quad9 privacy policy (below) cover the two sides.

### Ways round Pi-hole

- \* [Firefox's canary domain](https://support.mozilla.org/en-US/kb/canary-domain-use-application-dnsnet) (Mozilla)
  - How a network tells Firefox not to turn on DoH; Pi-hole blocks it by default
- [Chrome's DoH auto-upgrade](https://blog.chromium.org/2020/05/a-safer-and-more-private-browsing-DoH.html) (Chromium blog)
  - Chrome only upgrades if your configured DNS provider supports DoH
- Gap: nothing good found on devices with hardcoded DNS; the usual fix is a firewall rule redirecting port 53, which I doubt the Fritz!Box offers.

### Quad9

- \* [Quad9 privacy policy](https://quad9.net/privacy/policy/)
  - What they log (nearly nothing) and where
- \* [Quad9's withdrawal from France](https://blog.cloudflare.com/quad9-withdrawal-from-france/) (Cloudflare blog, Nov 2026)
  - Why a court order made them stop serving France
- [Sony's case against Quad9](https://www.internetsociety.org/resources/internet-fragmentation/sonys-case-against-quad9/) (Internet Society)
  - The background; [Quad9 won on appeal in Dresden](https://quad9.net/news/blog/quad9-turns-the-sony-case-around-in-dresden/) in 2023

## IPv6

### My line

- [DS-Lite](https://zap-hosting.com/en/advice/glossary/ds-lite) (Zap-Hosting glossary)
  - Short; DS-Lite vs CGNAT and why it breaks port forwarding. Not my case (native IPv4)

### Addressing

- \* [OpenWrt IPv6 configuration](https://openwrt.org/docs/guide-user/network/ipv6/configuration) (OpenWrt wiki)
  - The clearest practical tour of SLAAC, RAs, DHCPv6 and ULAs, even though I don't run OpenWrt
- [RFC 4193: Unique local addresses](https://www.rfc-editor.org/rfc/rfc4193)
  - Only for the detail on ULAs

### IPv6 DNS

- \* The Pi-hole Fritz!Box guide above: its IPv6 section is the fix (advertise Pi-hole's ULA via RDNSS)
- \* [Devices bypassing Pi-hole with IPv6](https://discourse.pi-hole.net/t/devices-bypassing-pihole-dns-filtering-with-ipv6/71803) (Pi-hole forum)
  - Why the router's RAs win, whatever Pi-hole does

### The "disable it vs configure it properly" debate

- Gap: nothing good found yet.

## High availability

### VRRP and keepalived

- \* [HA Pi-hole with keepalived and VRRP](https://mareox.github.io/homelab-journal/tutorials/ha-pihole-keepalived-vrrp) (homelab tutorial)
  - Virtual IP, priorities, a health-check script, and nebula-sync on top
- [keepalived check that fails over when Pi-hole stops blocking](https://discourse.pi-hole.net/t/keepalived-check-that-fails-over-when-pi-hole-stops-blocking-not-just-when-it-stops-answering/87803) (Pi-hole forum)
  - A better health check than "is FTL running"
- [keepalived docs](https://keepalived.readthedocs.io/en/latest/)
  - Reference only

### nebula-sync (formerly gravity-sync)

- \* [nebula-sync README](https://github.com/lovelaze/nebula-sync) (GitHub)
  - What it syncs, through Pi-hole v6's API; gravity-sync is dead
- [Ultimate Pi-hole setup: Unbound + nebula-sync + keepalived](https://www.wundertech.net/ultimate-pi-hole-setup/) (WunderTech)
  - The whole stack in one walkthrough

### Failure domains

- Gap: no good standalone piece. The point is short: two Pi-holes on the same Proxmox host fail together, so put the second on another host (or a Pi).

## VPN

- Nothing yet.

## Storage health (Linux)

- Nothing yet.
