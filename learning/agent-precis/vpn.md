# VPN (WireGuard)

_Précis by Claude, a starting point. There's no reading list for this topic yet; check anything that matters against WireGuard's own docs._

## WireGuard basics

WireGuard is a deliberately small VPN: a few thousand lines in the Linux kernel, one fixed set of modern cryptography (Curve25519, ChaCha20-Poly1305), no negotiation of algorithms, **UDP only**. It creates a network interface (`wg0`), and you route traffic into it like any other interface.

### Keys

Each peer has a **private key** (stays on the device) and a **public key** (given to the other side). There are no usernames, passwords or certificates: a peer's public key *is* its identity. Optionally a **preshared key** per pair adds a symmetric layer (hedging against future quantum attacks on Curve25519).

A config is just two sections:

- `[Interface]`: my private key, my tunnel address (`Address = 192.168.178.201/32`), optionally `ListenPort` and `DNS`.
- `[Peer]` (one per peer): their public key, `Endpoint` (their public IP/hostname and port, if they're reachable), `AllowedIPs`, and `PersistentKeepalive` (send a packet every N seconds, usually 25, so NAT on a phone's network doesn't forget the connection).

WireGuard is quiet: it sends nothing until there's traffic, so "connected" in an app mostly means "configured". The real test is a handshake time in `wg show`.

### `AllowedIPs`: the important bit

`AllowedIPs` does two jobs at once ("cryptokey routing"):

- **Outbound**, it's a **routing table**: packets to these addresses go into the tunnel, to this peer.
- **Inbound**, it's an **access list**: packets arriving from this peer are only accepted if their source address is in this list.

So on a phone, `AllowedIPs = 192.168.178.0/24` means "send traffic for my home LAN through the tunnel"; on the server side, the phone's peer entry has `AllowedIPs = 192.168.178.201/32`, "this peer may only speak as that address".

### Split vs full tunnel

- **Split tunnel**: `AllowedIPs` lists only the home networks. LAN traffic goes through the tunnel; everything else goes directly from wherever you are. Faster, uses less home upload bandwidth, and normal browsing doesn't depend on your home connection.
- **Full tunnel**: `AllowedIPs = 0.0.0.0/0, ::/0`. Everything goes home first, then out via your home connection. Useful on untrusted Wi-Fi, or to get your home Pi-hole's filtering everywhere; slower, and your home upload becomes your download speed.

The DNS consequence of split tunnel: if the client's `DNS =` points at a LAN address (the router or Pi-hole), DNS queries go **through the tunnel** (the address is inside `AllowedIPs`), so you get local names and filtering, while the web traffic itself goes direct. If the tunnel is down, though, DNS stops working too.

Leave out `::/0` in a "full" tunnel and IPv6 traffic quietly goes outside it: a common leak.

## The Fritz!Box's WireGuard

Recent FRITZ!OS versions (from 7.50) have WireGuard built in, set up under the internet/permit access settings ("VPN (WireGuard)"). The rough shape, from AVM's docs and common experience (check against your firmware):

- **For a single device** (phone, laptop): the Fritz!Box creates the key pair and gives you a **config file / QR code** to import into the WireGuard app. You don't write the config by hand.
- **Linking networks** (two Fritz!Boxes, or a Fritz!Box and another router): site-to-site, with each side's LAN in the other's `AllowedIPs`.
- **Reachability**: the Fritz!Box needs a reachable public IPv4 (or IPv6) address. It usually puts a **MyFRITZ! hostname** in the `Endpoint` so a changing IP doesn't matter. This is where CGNAT/DS-Lite bites: no public IPv4, no inbound WireGuard over IPv4.
- **Split by default**: the generated config typically routes just the home network(s); you can choose to send all traffic.

**Which DNS its client configs push**: the generated `[Interface]` normally sets `DNS =` to the **Fritz!Box's LAN address** (plus a search domain like `fritz.box`). So VPN clients resolve via the Fritz!Box, which in turn forwards to its configured upstreams (Pi-hole, then the fallback). Check the generated file for what yours actually says. To get Pi-hole's filtering and logging per device directly, change `DNS =` to Pi-hole's address in the config before importing. Note that through the Fritz!Box, Pi-hole sees every VPN client's query as coming from the Fritz!Box.

## Then

No reading list for this topic yet; WireGuard's own "Conceptual overview" on wireguard.com is the natural first source, then AVM's knowledge base for the Fritz!Box specifics.
