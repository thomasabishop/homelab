# DNS fundamentals

_Précis by Claude, a starting point before the reading list. Check anything that matters against the sources._

## The cast

- **Stub resolver**: the tiny client in your OS (glibc, `systemd-resolved`, Android's resolver). It doesn't resolve anything itself; it asks one configured server and trusts the answer.
- **Recursive resolver**: does the actual work of finding an answer, then caches it. Your ISP's, Quad9, Cloudflare `1.1.1.1`, or Unbound on your own box.
- **Authoritative server**: holds the real records for a zone (`example.com`) and answers only for that zone.
- **Forwarder**: a server that takes queries and passes them to a recursive resolver, caching the answers. Pi-hole and most home routers are forwarders.

## Recursive vs authoritative DNS

An **authoritative** server says "here's the answer, I own it" (or "that name doesn't exist"). It never goes looking elsewhere.

A **recursive** resolver knows nothing to start with except the addresses of the root servers ("root hints"). Resolving `www.example.com` cold:

1. Ask a **root** server. It doesn't know, but refers you to the servers for `.com`.
2. Ask a **`.com` TLD** server. It refers you to the servers for `example.com`.
3. Ask an **`example.com` authoritative** server. It answers: `www.example.com A 93.184.215.14`.

Each referral comes with NS records (and usually "glue" addresses), and the resolver caches everything it learns for each record's **TTL**. After the first lookup it already knows where `.com` lives, so almost all real queries skip the root entirely. "No such name" answers (NXDOMAIN) are cached too, for a time set by the zone's SOA record.

This is why a recursive resolver is slow on the first query and fast afterwards, and why Unbound on a fresh boot feels sluggish for a few minutes.

## Forwarders

A forwarder doesn't walk the tree; it hands each query to an upstream resolver and caches the reply. That gives you:

- **One place** for all clients' queries: filtering (Pi-hole), local names, logs.
- **A shared cache** across the network.
- **Local names**: a router that does DHCP knows each client's hostname, so it can answer `laptop.fritz.box` itself.

The question with any forwarder is **how it picks among its upstreams**. There are roughly three strategies, and products rarely document which they use:

- **Strict order**: always the first, the second only if the first fails.
- **Fastest / round-robin**: spread queries, prefer whichever answers quickest. dnsmasq (inside Pi-hole and many routers) by default tests all its servers now and then and favours the fastest.
- **Parallel**: send to all, take the first answer.

So "preferred" and "alternative" in a router UI often don't mean "always A unless A is dead". If one upstream filters (Pi-hole) and the other doesn't (Quad9), a "fastest" strategy means some unfiltered answers leak through even when Pi-hole is healthy. That's the core of the design problem in the next section.

## How clients choose among several DNS servers

DHCP can hand out more than one DNS server. What clients do with the list varies:

- **glibc** (classic `/etc/resolv.conf`): tries them in order, moving on after a timeout (5 s default). Closest to "primary and secondary".
- **systemd-resolved**: uses one "current" server per interface and switches when it fails, then **sticks with the new one** rather than going back. Order is a starting point only.
- **Android and iOS**: not well documented; in practice they may use any listed server, and switch on failure or slowness.
- **Windows**: prefers the first, falls back, and may come back to it later.

The lesson: **every DNS server you hand out must be acceptable to every client all the time**. Don't hand out "Pi-hole + a public resolver" and expect the public one to be just a backup; clients will use it, and bypass the filtering, whenever they feel like it. Either hand out only filtering servers (two Pi-holes), or hand out one address and make *that* highly available (see high availability).

## DNS rebind protection

**DNS rebinding** is a browser attack. You visit `evil.example`; its DNS first points at the attacker's server, which serves JavaScript; then the attacker changes the DNS answer to `192.168.178.1`. The browser still thinks it's talking to `evil.example` (same origin), so the script can now make requests to your router's admin page from inside your network.

The defence in most routers: **drop any DNS answer from upstream that resolves a public name to a private IP**. Simple and effective, with one side effect: it also drops legitimate answers where a name *should* point at a private address. That bites homelabs when:

- you resolve `*.home.arpa` via a server *upstream* of the router (Pi-hole configured as the router's upstream), so the private answers come back through the router's filter; or
- you use a real public domain with records pointing at LAN IPs (for valid HTTPS certificates).

The fix is a per-domain **exception list** in the router (Fritz!Box: "DNS rebind protection" in the network settings), naming the domains allowed to resolve to private IPs.

## Local domain names

You want names for local devices that never leak to, or clash with, the public DNS.

- **`home.arpa`** (RFC 8375, 2018): officially reserved for home networks. Never delegated publicly. The correct choice, if slightly ugly.
- **`.local`**: reserved for **mDNS** (multicast DNS, Bonjour/Avahi): devices announcing their own names on the LAN with no server at all. Using `.local` for ordinary unicast DNS confuses Apple devices and Linux with Avahi, which send `.local` lookups to mDNS instead. Avoid it.
- **`.internal`**: reserved by ICANN in 2024 for private use; a reasonable alternative to `home.arpa`.
- **`.lan`, `.home`**: common but unofficial; nothing stops them being sold as public TLDs one day.
- **`fritz.box`**: AVM's built-in local domain on the Fritz!Box: it names DHCP clients `<hostname>.fritz.box` automatically. `.box` has since become a real TLD, so strictly this is a squat, though AVM's router answers it locally.

A common pattern: router-made names (`fritz.box`) for "whatever DHCP knows", and your own deliberate names (`pihole.home.arpa`) defined in Pi-hole's local DNS records for services.

## Reverse DNS

Forward DNS maps names to IPs; **reverse DNS** maps IPs to names, using **PTR** records in a special zone where the address is written backwards: `192.168.178.73` → `73.178.168.192.in-addr.arpa`. It's why `ping`, `traceroute` and Pi-hole's query log can show names instead of bare IPs.

For private addresses, no public server knows the answer; only something on your LAN does. Usually that's the **router**, because it gave out the DHCP leases and knows the hostnames.

**Conditional forwarding** in Pi-hole says: "for queries about this local domain, and for PTR lookups in this IP range, ask the router instead of the upstream resolver." Configure it with your subnet, the router's IP and the router's local domain. Without it, Pi-hole's dashboard shows clients as IPs.

Two gotchas:

- **Loops**: if Pi-hole forwards `fritz.box` to the router, and the router forwards everything (including `fritz.box`) to Pi-hole, a query can bounce between them. Only one of the two may send local queries to the other.
- **DNSSEC**: if Pi-hole validates DNSSEC, it may decide private reverse zones should be signed, and the router's unsigned answers then fail with SERVFAIL. This is the Pi-hole forum thread on the reading list.

## Then read

The zine (`*`), then the pfSense page on resolver vs forwarder (`*`) and the two Pi-hole guides (`*`). The OpenWrt thread (`*`) is the client-selection problem in practice.
