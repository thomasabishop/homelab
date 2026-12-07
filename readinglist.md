# Reading list

Companion to `Stuff_to_research.md`, same section headings.

## Networking basics

### LANs, WANs and VLANs

- [What are VLANs? The simplest explanation](https://www.youtube.com/watch?v=MmwF1oHOvmg) (video, Practical Networking)
  - Access vs trunk ports, 802.1Q tagging, the native VLAN
  - Start here
- [Practical Networking: VLANs index](https://www.practicalnetworking.net/index/vlans-index) (articles)
  - The written version, plus routing between VLANs and the native VLAN
- [Access and trunk ports](https://www.tutorialspoint.com/access-and-trunk-ports) (article)
  - Quick reference for the two port modes
- [Home lab networking 101: VLANs, subnets and segmentation for beginners](https://virtualizationhowto.com/2025/10/home-lab-networking-101-vlans-subnets-and-segmentation-for-beginners) (virtualizationhowto.com)
  - The homelab angle: trusted, servers, IoT and guest networks
- [Network Warrior, ch. 4: VLANs](https://www.oreilly.com/library/view/network-warrior-2nd/9781449307974/ch04.html) (book chapter, O'Reilly)
  - Goes deeper; needs an O'Reilly login

## DNS fundamentals

### How DNS works (start here)

- [How DNS Works](https://wizardzines.com/zines/dns) (zine, Julia Evans)
  - I already own a copy: dig it out
  - The friendliest intro there is
- [Mess With DNS](https://jvns.ca/blog/2021/12/15/mess-with-dns/) (Julia Evans)
  - Free playground for experimenting with real records
- [Why is DNS still hard to learn?](https://jvns.ca/blog/2023/07/28/why-is-dns-still-hard-to-learn/) (blog, Julia Evans)
- [Learning DNS in 10 years](https://jvns.ca/blog/2023/05/08/new-talk-learning-dns-in-10-years/) (talk, Julia Evans)
- [What is DNS?](https://cloudflare.com/learning/dns) (Cloudflare Learning Center)

### Recursive vs authoritative

- [DNS server types](https://www.cloudflare.com/learning/dns/dns-server-types/) (Cloudflare)
  - Recursive resolver vs root, TLD and authoritative servers
- [Recursive and authoritative DNS differences](https://www.digicert.com/faq/dns/recursive-and-authoritative-dns-differences) (DigiCert FAQ)
- [How DNS works under the hood (packet by packet)](https://www.youtube.com/watch?v=3FPaTvCJojQ) (video)
  - Follows a full recursive lookup at packet level

### Forwarders (what the Fritz!Box does)

- [DNS resolution process](https://docs.netgate.com/pfsense/en/latest/services/dns/resolution-process.html) (pfSense docs)
  - The clearest definition of resolver vs forwarder
- [DNS forwarding explained: forwarders, conditional forwarding and root hints](https://www.manageengine.com/products/oputils/tech-topics/dns-forwarding.html) (ManageEngine)

### How clients choose among several DNS servers

- [How does RouterOS prioritise DNS servers?](https://forum.mikrotik.com/t/how-does-routeros-prioritize-domain-name-servers/174712) (MikroTik forum)
  - Why a client may use any of the listed servers
- [DNS server priority and fallback for Pi-hole](https://forum.openwrt.org/t/dns-server-priority-fallback-for-pihole/178802) (OpenWrt forum)
  - The real-world consequence: a Pi-hole as "primary" gets bypassed
- [systemd-resolve and name servers order](https://lists.freedesktop.org/archives/systemd-devel/2023-October/049602.html) (systemd-devel list)
- Gap: I found nothing good on Android's or iOS's behaviour.
  - The `systemd-resolved` man page is the next stop for Linux.

### DNS rebind protection

- AVM knowledge base: "No DNS resolution of private IP addresses"
  - What the Fritz!Box blocks, and how to add exceptions
  - The links I found 404 for me; search `en.fritz.com` for the title
- [Fritz!Box routers and DDEV](https://ddev.com/blog/fritzbox-routers-and-ddev/) (blog)
  - Worked example of rebind protection getting in the way, and the fix
- [RT-SA-2020-003: Fritz!Box DNS rebinding protection bypass](https://redteam-pentesting.de/advisories/rt-sa-2020-003) (security advisory)
  - What the attack looks like in practice

### Local domain names

- [RFC 8375: Special-use domain `home.arpa.`](https://www.rfc-editor.org/rfc/rfc8375)
- [What domain name to use for your home network](https://www.ctrl.blog/entry/homenet-domain-name/) (Ctrl blog)
  - `home.arpa` vs `.local` (mDNS clash) vs `.lan`

### Reverse DNS and Pi-hole conditional forwarding

- [`.internal` and `.home.arpa` domains and conditional forwarding](https://discourse.pi-hole.net/t/internal-and-home-arpa-domains-and-conditional-forwarding/80543) (Pi-hole forum)
- [DNSSEC causes SERVFAIL for reverse (PTR) lookups with conditional forwarding to Fritz!Box](https://discourse.pi-hole.net/t/possible-bug-dnssec-causes-servfail-for-reverse-ptr-lookups-with-conditional-forwarding-to-fritz-box/87018) (Pi-hole forum)
  - Directly relevant to my setup
- [Conditional forwarding and split horizon DNS](https://discourse.pi-hole.net/t/conditional-forwarding-and-split-horizon-dns/83304) (Pi-hole forum)
