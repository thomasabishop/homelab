# LANs, WANs and VLANs

_Précis by Claude, a starting point before the reading list. Check anything that matters against the sources._

## LAN and WAN

A **LAN** is a network where every device can reach every other one directly at layer 2: same broadcast domain, same subnet, no router in between. When your laptop talks to a Proxmox host on `192.168.178.0/24`, frames go laptop → switch → host, addressed by MAC. The router isn't involved.

A **WAN** is anything beyond that, reached through a router. In a home, "WAN" usually just means the router's internet-facing side: the port and address your ISP gives you. The router sits on the boundary with one foot in each: a LAN address (`192.168.178.1`) and a WAN address (public, from the ISP), doing NAT between them.

The point to hold on to: **the boundary of a LAN is the broadcast domain**, and **routers are what join broadcast domains**. Everything about VLANs follows from that.

## What a VLAN is

A switch, out of the box, is one broadcast domain: a broadcast (ARP "who has 192.168.178.73?", DHCP discover) goes out of every port. A **VLAN** splits one physical switch into several logical ones. Ports in VLAN 10 only hear each other; ports in VLAN 20 only hear each other. As far as the devices can tell, they're on separate switches.

So a VLAN *is* a LAN, just carved out in software rather than by buying another switch. It isn't a third thing alongside LAN and WAN; it's a way of making several LANs out of one set of hardware.

Consequences:

- Each VLAN gets its **own subnet** (e.g. `192.168.10.0/24` for servers, `192.168.20.0/24` for IoT).
- Devices in different VLANs **can't talk at all** until something routes between them: a router, a firewall, or a layer-3 switch. That routing hop is where you put rules ("IoT may reach the Home Assistant host on port 8123, nothing else").
- Each VLAN needs its own **DHCP** (or a DHCP relay) and its clients need a DNS server they're allowed to reach.

## 802.1Q tagging, access and trunk ports

When several VLANs share one cable (switch to switch, switch to router, switch to a Proxmox host), frames need a label saying which VLAN they belong to. **802.1Q** inserts a 4-byte tag into the Ethernet frame carrying a 12-bit **VLAN ID** (1–4094 usable).

- An **access port** belongs to one VLAN and is untagged: the switch adds the tag on the way in and strips it on the way out. The device on it (a printer, a camera) never knows VLANs exist. This is the default for most ports.
- A **trunk port** carries several VLANs, tagged, so the device at the other end must understand 802.1Q: another switch, a router, a hypervisor.
- The **native VLAN** (or PVID) is the one VLAN a trunk carries *untagged*. Untagged frames arriving on a trunk are assumed to belong to it. Mismatched native VLANs at the two ends of a link are a classic source of confusion, and leaving it as VLAN 1 is a mild security smell.

Vendors word this differently. Cheap "easy smart" switches often show a table of VLANs × ports with "tagged / untagged / not member" per cell, plus a PVID per port. That's the same model: untagged + PVID = access, tagged = trunk.

Proxmox fits in naturally: make the bridge **VLAN-aware**, plug the host into a trunk port, and set a VLAN tag on each guest's network device. The guest sees a plain untagged interface.

## What VLANs are for in a homelab

The usual split:

- **Trusted**: your own laptops and phones.
- **Servers**: Proxmox hosts and guests.
- **IoT**: cameras, smart plugs, TVs. These are the least trustworthy devices on the network, run firmware nobody updates, and often phone home. Put them where they can reach the internet (if needed) but not your servers.
- **Guest**: internet only.
- **Management**: switch and hypervisor admin interfaces, reachable only from trusted.

The value isn't the VLANs themselves; it's the **firewall rules between them**. VLANs without inter-VLAN filtering just add complexity.

The catch at home: all of this needs (a) managed switches that speak 802.1Q end to end and (b) a router or firewall that can route and filter between VLANs. Many consumer routers (Fritz!Box included, as far as I know) don't offer 802.1Q on their LAN ports; they give you a single "guest network" port or SSID instead. People who go the full VLAN route usually add OPNsense/pfSense, OpenWrt or a MikroTik as the router. Also check that every switch in the path is managed: one unmanaged switch in the middle may pass tags through, or strip them, depending on the model.

A note on Wi-Fi: VLANs reach wireless clients by mapping each SSID to a VLAN, which the access point has to support. Mesh systems aimed at consumers often only offer a guest SSID.

## Then read

The Practical Networking VLAN video (`*`) covers tagging, access and trunk ports properly; the virtualizationhowto piece is the homelab design angle.
