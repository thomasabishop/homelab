# DNS privacy and security

_Précis by Claude, a starting point before the reading list. Check anything that matters against the sources._

Two different properties get mixed up here:

- **Authenticity**: is this answer what the zone's owner published? (DNSSEC)
- **Confidentiality**: who can see what I'm looking up? (encrypted DNS, and who you send queries to)

Neither gives you the other.

## DNSSEC

Each signed zone publishes its public key (**DNSKEY**) and signs its records (**RRSIG**). The parent zone vouches for the child's key with a **DS** record, signed by the parent. So `.com` vouches for `example.com`'s key, the root vouches for `.com`'s, and the root key is built into every validator. Following DS → DNSKEY → RRSIG down from the root is the **chain of trust**. Signed "this name does not exist" answers come from **NSEC/NSEC3** records.

A **validating resolver** checks the chain. If it breaks, the resolver returns **SERVFAIL** rather than a possibly forged answer. A name in an unsigned zone (most of the internet still) just comes back "insecure": unvalidated but not an error.

What it protects against: cache poisoning and forged answers somewhere between the authoritative servers and your resolver.

What it doesn't:

- **Privacy**: everything is still plaintext; signatures make it bigger, not secret.
- **The last mile**: your laptop usually doesn't validate; it trusts the resolver's word (the AD bit). DNSSEC protects the resolver, and you're trusting the path to it.
- **Unsigned zones**: most domains.

In practice: **validate in one place**. If your upstream (Unbound or Quad9) validates, turning it on in Pi-hole as well adds little and, with conditional forwarding, can cause SERVFAILs on local names.

## Unbound privacy and hardening

**Unbound** (NLnet Labs) is a validating, recursive, caching resolver: the usual choice for "run my own resolver" behind Pi-hole. The Pi-hole guide puts it on `127.0.0.1#5335` with Pi-hole forwarding to it.

**QNAME minimisation** (RFC 9156) is its main privacy feature. A naive resolver sends the full name `www.secret.example.com` to the root and to `.com`, although those servers only need to know `com` and `example.com`. With minimisation it asks each level only for the next label, so the root only learns you asked about `.com`. On by default in Unbound.

The `harden-*` options make it stricter about accepting data:

- `harden-glue`: ignore glue addresses for names outside the referring zone (anti-poisoning).
- `harden-dnssec-stripped`: if a zone should be signed and the signatures vanish, treat it as an attack, not as "insecure".
- `harden-below-nxdomain`: if `example.com` doesn't exist, nothing under it does either (RFC 8020), so skip the queries.
- `harden-referral-path`: validate the referral chain more strictly. More queries; often left off.

Plus `use-caps-for-id` (random capitalisation of query names as extra anti-spoofing entropy) and `prefetch` (refresh popular records before they expire). The Pi-hole guide's config is a sensible base; look up each option in `unbound.conf(5)` before changing it.

## Encrypted DNS

Classic DNS is plaintext UDP/TCP on port 53: anyone on the path can read and alter it.

- **DNS-over-TLS (DoT)**, RFC 7858: DNS inside TLS on **TCP 853**. Easy for a network to see that it's DNS (dedicated port) and to block it.
- **DNS-over-HTTPS (DoH)**, RFC 8484: DNS as HTTPS requests on **443**. Looks like web traffic; hard to block without blocking the provider's IPs. Browsers favour it.
- **DNS-over-QUIC (DoQ)**, RFC 9250: the same idea over QUIC.
- **DNSCrypt**: an older, non-IETF protocol with similar goals, from the dnscrypt-proxy project. Fine, but less widely supported than DoT/DoH.

The crucial limit: encryption protects **one hop**. Client → resolver can be encrypted; resolver → authoritative servers is almost always plaintext. So:

- forwarding to Quad9 **over DoT** hides your queries from your ISP;
- running **Unbound recursively** means your queries leave your house in plaintext, spread over many authoritative servers.

## Who sees your queries

| Setup | ISP sees | Upstream sees |
|---|---|---|
| ISP's resolver | everything | (it is the ISP) |
| Forward to Quad9, plaintext | everything | everything |
| Forward to Quad9 over DoT/DoH | that you talk to Quad9 | everything, tied to your IP at the moment of the query |
| Unbound, recursive | every query, in plaintext | each authoritative server sees queries for its own zone (and, with QNAME minimisation, little else) |

So recursive resolution trades **"one company sees everything"** for **"your ISP can see everything, and no single party has a full log"**. Which is better depends on whom you trust more: your ISP (and its jurisdiction) or Quad9 (and its policy).

Two things undercut both, and are worth knowing so you don't over-invest: your ISP still sees **which IP addresses you connect to**, and TLS **SNI** sends the site's hostname in clear in most connections (Encrypted Client Hello is slowly fixing this). DNS privacy closes one leak, not all of them.

## Ways round Pi-hole

Pi-hole only filters queries that reach it. Things that skip it:

- **Browser DoH**. *Firefox* turns DoH on by default in some regions but first looks up the **canary domain** `use-application-dns.net`; if that returns NXDOMAIN, it leaves DoH off. Pi-hole answers NXDOMAIN for it by default. It doesn't override a user who enabled DoH by hand. *Chrome* only upgrades to DoH when the system's DNS server is a provider it knows supports DoH; if the system uses Pi-hole, Chrome keeps using Pi-hole. Apple's **iCloud Private Relay** has a similar opt-out domain that Pi-hole also blocks by default.
- **Hardcoded DNS**: some devices ignore DHCP and query `8.8.8.8` themselves (Chromecasts and Google devices are the famous case, also some IoT). Fixes need a router that can firewall or redirect: block outbound port 53 and 853 except from Pi-hole, or NAT-redirect all port-53 traffic to Pi-hole. Hardcoded *DoH* can't be redirected, only blocked by IP list. Most consumer routers, Fritz!Box included as far as I know, can't do these rules.
- **IPv6**: a router advertising its own IPv6 DNS server (see IPv6).
- **A second DNS server** handed out by DHCP (see DNS fundamentals).

## Quad9

- **What**: a public resolver (`9.9.9.9`) run by a **non-profit foundation based in Switzerland** (moved there in 2021 for Swiss privacy law). `9.9.9.9` blocks known malware/phishing domains; `9.9.9.10` is the unfiltered service; `9.9.9.11` adds ECS (sends part of your subnet to CDNs for better locality, at a privacy cost).
- **Logging**: by its policy, no client IP addresses are stored; it keeps aggregated counts per domain and similar statistics. You can't verify that, but the governance (non-profit, Swiss, published policy) is better than most.
- **Sony Music case**: in 2021 a German court (Hamburg) ordered Quad9 to block a site that linked to pirated music. Quad9 lost the early rounds and briefly blocked it globally, then won on appeal at the Dresden higher regional court in late 2023, which found a resolver isn't responsible like that. A test case for "can rights holders make DNS resolvers censor?"
- **France (2026)**: a Paris court ordered Quad9 to block 58 domains for the broadcaster beIN, with a daily fine. Quad9 said it couldn't comply in the way required and **withdrew service from France on 24 November 2026**: queries from French IPs now get refused. An appeal is pending.

Why it matters for a homelab: if you depend on one public resolver, legal pressure in your country can change what it answers, or whether it answers you at all. A recursive Unbound has no such single point of pressure; a fallback to a second provider is the cheap hedge.

## Then read

Cloudflare on DNSSEC and on DoT vs DoH (`*`), Mozilla's canary page (`*`), Quad9's privacy policy (`*`) and the Cloudflare post on France (`*`).
