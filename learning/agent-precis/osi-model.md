# The OSI model

_Précis by Claude, a starting point before the reading list. Check anything that matters against the sources._

## The seven layers, against the TCP/IP five you know

| OSI | Name | TCP/IP (5-layer) | Examples |
|---|---|---|---|
| 7 | Application | Application | HTTP, DNS, SSH, SMTP |
| 6 | Presentation | ↑ (folded into application) | encoding, compression, encryption *in theory* |
| 5 | Session | ↑ (folded into application) | "dialogue control", checkpointing *in theory* |
| 4 | Transport | Transport | TCP, UDP, QUIC (sort of) |
| 3 | Network | Network (Internet) | IP, ICMP |
| 2 | Data link | Link | Ethernet, Wi-Fi (802.11), 802.1Q |
| 1 | Physical | Physical | copper, fibre, radio, signalling |

Layers 1–4 map almost one to one. The difference is entirely at the top: OSI splits what TCP/IP calls "application" into three.

## Why 5 and 6 have no real counterpart

OSI was designed (late 1970s–1984, ISO) as a complete protocol stack, not just a teaching model, and it had real protocols for the session and presentation layers. The Internet didn't adopt them. Instead each application protocol does whatever session and presentation work it needs:

- HTTP handles its own "sessions" with cookies; TLS does encryption; JSON or protobuf is the "presentation".
- So people argue over whether TLS is layer 4, 5, 6 or 7. The honest answer is that it doesn't fit, because the model was never designed around it.

If you know TCP/IP, you can treat 5–7 as one layer and lose nothing practical.

## The shorthand it survives in

The protocols lost, but the **layer numbers** became industry vocabulary. This is the main reason to learn OSI:

- **Layer 1**: cables, transceivers, link lights. "Is it a layer 1 problem?" = is it plugged in.
- **Layer 2 switch**: forwards by MAC address within one LAN or VLAN. Your Zyxel and TP-Link are layer-2 switches.
- **Layer 3 switch**: also routes between VLANs/subnets, in hardware. Basically a router with lots of ports and few features.
- **L4 vs L7 load balancing**: an L4 balancer forwards TCP/UDP connections by IP and port without looking inside; an L7 balancer (a reverse proxy like Caddy, nginx, HAProxy in HTTP mode) reads the request and can route on hostname, path or headers, terminate TLS, add headers.
- **"Layer 8"**: the user. A joke, but you'll hear it.

## Where awkward protocols sit

The model breaks down on things that live between layers, which is a sign it's a model and not a law:

- **ARP** maps IP (L3) addresses to MAC (L2) addresses. It's carried directly in Ethernet frames but exists to serve IP. Often called "layer 2.5".
- **802.1Q VLAN tags** live inside the Ethernet header: layer 2.
- **VPN tunnels** (WireGuard, IPsec) wrap a whole layer-3 packet inside another layer-3/4 packet. The stack repeats: IP inside UDP inside IP. Layers describe a single hop of encapsulation, not a global position.
- **QUIC** runs over UDP (L4) but does the work of TCP and TLS itself, from user space.
- **DNS** is an application protocol (L7) that everything else depends on.

## Why it's taught everywhere though TCP/IP won

In the 1980s, governments and telecoms backed OSI as the official future of networking (the US even mandated it for government purchases for a while), while the Internet community shipped TCP/IP and running code. TCP/IP won in practice by the early 1990s. What remained of OSI was its vocabulary and its tidy diagram, which certification courses (CCNA, Network+) adopted and still teach. Critics (Robert Graham's *OSI Deprogrammer* is the loudest) argue it now actively misleads; defenders say it's a useful map of *functions*, not protocols.

A sensible middle position: learn the layer numbers 1–4 and 7 well enough to follow the shorthand, and don't spend effort placing things into 5 and 6.

## Then read

Julia Evans's post (`*`) starts from the TCP/IP side; the Professor Messer video (`*`) is the layer-by-layer version the industry uses.
