# IPv6

_Précis by Claude, a starting point before the reading list. Check anything that matters against the sources._

## Your line (and lines in general)

ISPs deliver IPv4 in roughly three ways:

- **Native public IPv4**: your router gets a real public address. Port forwarding works. (Zen, in my case, with IPv6 not yet switched on.)
- **CGNAT** (carrier-grade NAT): the ISP puts many customers behind one public IPv4 address, so your router's "WAN" address is private, often in `100.64.0.0/10` (RFC 6598). You're behind two NATs and **incoming IPv4 connections can't reach you**: no port forwarding, no hosting, and VPNs into the house need a relay (Tailscale, a VPS).
- **DS-Lite** (RFC 6333): the line is IPv6-only; your IPv4 traffic is tunnelled inside IPv6 to the ISP's CGNAT (the "AFTR"). Same IPv4 limitations as CGNAT, but you get proper public **IPv6**, which *can* accept incoming connections.

How to tell: compare the WAN address on the router with what a "what's my IP" site shows. Different, or a `100.64–127.x.x` WAN address, means CGNAT; DS-Lite usually shows up in the router's internet status page.

## Addressing

IPv6 addresses are 128 bits, written in hex groups (`2001:db8:1234:5600::1`). The first 64 bits are the **network prefix**, the last 64 the **interface ID**. A LAN is always a **/64**; the ISP gives your router a bigger block (a /56 or /48, via **DHCPv6 prefix delegation**) so it can number several LANs.

A device normally has **several addresses at once**, which is the first mental shift from IPv4:

- **Link-local** (`fe80::/10`): always present, only valid on the local link. Neighbour discovery and router advertisements use it.
- **GUA** (global unicast, usually `2000::/3`): publicly routable, from the ISP's prefix. **No NAT**: every device is directly addressable, and the router's firewall (which blocks unsolicited inbound by default) is what protects it.
- **ULA** (`fc00::/7`, in practice `fd00::/8` + a random 40-bit ID, RFC 4193): IPv6's equivalent of `192.168.x.x`. Not routed on the internet, but **stable**, whereas GUAs change whenever the ISP changes your prefix. That's why local services (like a DNS server) are best advertised by ULA.

How devices get addresses:

- **Router advertisements (RA)**: the router periodically announces (ICMPv6) "here's the prefix, here I am as the default gateway". RAs are the only way hosts learn the default gateway in IPv6.
- **SLAAC** (stateless address autoconfiguration): the host takes the advertised prefix and makes up its own interface ID: either stable-but-opaque, or **temporary "privacy" addresses** that rotate so you can't be tracked by address. No server keeps a list of who has what.
- **DHCPv6**: *stateful* (it hands out addresses, like DHCPv4) or *stateless* (addresses from SLAAC, DHCPv6 just provides extras like DNS). Flags in the RA tell hosts which to use. **Android has never supported stateful DHCPv6**, so any network that wants Android clients must offer SLAAC.

## IPv6 DNS: the bypass

Clients learn IPv6 DNS servers in two ways:

- **RDNSS** (RFC 8106): a DNS server address included in router advertisements. Supported nearly everywhere and the only way on Android.
- **DHCPv6** (stateless or stateful): the "DNS server" option.

**The trap**: once IPv6 is on, many routers advertise **their own** IPv6 address as DNS. Clients now have both an IPv4 DNS server (Pi-hole, via DHCPv4) and an IPv6 one (the router, via RA), and use either. Queries going to the router go straight upstream, **bypassing Pi-hole**, and it shows up as "some ads still get through" or "my local names sometimes don't resolve".

The fixes, in order of preference:

1. Give Pi-hole a **ULA** and tell the router to **advertise that** as the IPv6 DNS server (Fritz!Box: "Local DNSv6 server" plus "announce DNSv6 server via router advertisement"). The Pi-hole Fritz!Box guide covers this.
2. If the router can't do that, stop it **advertising any** IPv6 DNS server, so clients fall back to the IPv4 one.
3. Don't rely on disabling IPv6 in Pi-hole: it's the router's advertisements that cause the bypass, not Pi-hole.

Note this applies **even if you only have IPv6 on the LAN** (ULAs, no ISP IPv6). Anything that makes the router send RAs with DNS in them creates the second path.

## Disable it, or configure it properly?

**Disable** (or just don't enable): one stack to understand, one DNS path, no surprises. Losing little for now: everything on the internet still works over IPv4, and the homelab doesn't need IPv6 internally. The risk is that it gets turned on by a router firmware update or an ISP change, and your DNS gets bypassed without your noticing.

**Configure properly**: it's where the internet is going (well over 40% of Google's traffic is IPv6); a few services and games already work better over it; it's the escape route if you're ever put behind CGNAT; and it's good learning. The cost is having two of everything: two firewalls (IPv4 NAT plus IPv6 rules), two DNS paths, two addresses to think about for each service, and changing prefixes unless you use ULAs.

A reasonable homelab position: **off on the WAN until you have a reason, but know how to turn it on correctly** (ULA for DNS, RDNSS pointing at Pi-hole), and **check after any router update** that it's still off.

## Then read

The OpenWrt IPv6 page (`*`) for addresses, RAs and DHCPv6; the Pi-hole Fritz!Box guide's IPv6 section and the Pi-hole forum thread on IPv6 bypass (`*`).
