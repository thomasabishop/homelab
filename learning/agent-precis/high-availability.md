# High availability (for DNS)

_Précis by Claude, a starting point before the reading list. Check anything that matters against the sources._

DNS is the one homelab service whose failure breaks **everything**, including things that aren't hosted in the lab: when Pi-hole is down, the whole house loses the internet. So it's the first service worth making redundant.

There are two broad approaches:

1. **Hand out two DNS servers** (two Pi-holes) by DHCP. Clients fail over themselves, slowly (seconds per query, client-specific), and both must give the same answers, since clients pick either at will. Simple, no extra software, and often good enough.
2. **Hand out one virtual IP** that moves between two Pi-holes. Clients see one server that never goes away; failover takes a couple of seconds and no client cooperation. This is VRRP/keepalived.

Either way, the two Pi-holes must have the **same configuration**, which is nebula-sync's job.

## VRRP and keepalived

**VRRP** (Virtual Router Redundancy Protocol, RFC 5798) was designed to let two routers share a gateway address, but it works for any service.

- Two or more nodes share a **virtual IP** (VIP), e.g. `192.168.178.53`. Clients only ever see the VIP.
- One node is **MASTER** and holds the VIP on its interface; the others are **BACKUP**.
- The master multicasts an "I'm alive" **advertisement** every second (IP protocol 112). If backups hear nothing for about three intervals, the highest-priority backup takes the VIP and announces it with a gratuitous ARP, so the switch and clients update.
- **Priority** (1–254) decides who's master. With **preemption** on (the default), a recovered higher-priority node takes the VIP back; with it off, the VIP stays put until the next failure, avoiding a second blip.

**keepalived** is the standard Linux implementation. Its useful feature for services is the **health-check script** (`vrrp_script` + `track_script`): it runs a check every few seconds and lowers the node's priority (or forces it to FAULT) when the check fails. Without that, VRRP only notices that the **machine** died, not that **Pi-hole** stopped answering. A decent check actually resolves a name against the local Pi-hole; a better one also checks that a known ad domain is blocked, so a Pi-hole that answers but no longer filters also fails over.

Practical points:

- Both nodes must be on the **same layer-2 network** (VRRP is multicast/ARP-based). On networks that drop multicast, keepalived can use **unicast peers** instead.
- In an LXC container, keepalived needs to be allowed to add addresses to the container's interface, which unprivileged containers may not permit without extra config. Check this before you design around it; a VM or a bare-metal node avoids the question.
- If both nodes lose sight of each other but are both alive, both become master (**split brain**): two hosts claim one IP. On a single flat home LAN that's rare and mostly harmless for DNS.

## nebula-sync (formerly gravity-sync)

Two Pi-holes need the same blocklists, allow/deny entries, groups and local DNS records. **gravity-sync** did this by copying Pi-hole's database files; it was archived in 2023 and doesn't work with **Pi-hole v6**. **nebula-sync** replaces it, working through v6's **REST API**: one Pi-hole is the primary, the others replicas, and it pushes on a schedule (usually run as a small Docker container).

What it syncs: either a full **Teleporter** export/import, or selectively the "gravity" data (adlists, domains, groups, clients) and chosen config sections (DNS settings, local DNS/CNAME records, DHCP).

What it doesn't: **query logs and statistics** (each Pi-hole keeps its own, so the dashboard on each shows only part of the traffic), anything outside Pi-hole (an Unbound config on the host is your job), and it's **one-way**: edits made on a replica get overwritten. Make changes on the primary only. Its config holds the Pi-holes' admin passwords in plain text, so keep it somewhere private.

## Failure domains

A **failure domain** is the set of things that go down together when one thing fails. Redundancy only counts if the copies are in **different** failure domains.

Two Pi-hole containers on the same Proxmox host share that host's power supply, disk, kernel, NIC and reboots. When you reboot the host for a kernel update, both go down at once: that's one failure domain with two copies inside it, which gives no availability (though it does give an easy way to test config changes).

Ask, for each pair: what single event takes both out?

- Same host: host reboot, disk failure.
- Different hosts on the same power strip or UPS: a power cut.
- Different hosts on the same switch: switch failure. (Home DNS rarely goes this far; if the switch is down, the clients can't reach either anyway.)
- Same Proxmox cluster with HA: cluster quorum loss can stop guests on every node.

The cheap, effective homelab answer: **one Pi-hole on a Proxmox host, the other on a separate small machine** (a Pi or a thin client) that doesn't share the hypervisor, with the VIP or both addresses handed out by DHCP.

## Then read

The keepalived/VRRP Pi-hole tutorial (`*`) and the nebula-sync README (`*`); the forum thread on health checks before you write your own.
