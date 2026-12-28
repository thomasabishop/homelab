# VPN

The Fritzbox router also acts as a Wireguard server, providing remote access to
the LAN.

It works as a split-tunnel, only applying to requests on the 192.168.178.0/24
subnet.

As Pihole acts as the DNS server on the local network and local hostnames are
sourced from Pihole, in order to access local services by hostname, it is
necessary to set Wireguard to use the Pihole for DNS.

Consequently, _when the tunnel is active_, DNS will go through the Pihole even
for public requesting IPs, indirectly providing ad-blocking for mobile
browsing.

> Having a single DNS server means that means that if pve1 is down, Pihole is
> down and consequently local names stop working. On the local network, Fritzbox
> falls back to 9.9.9.9, so non-local hostnames will still work. Similarly, in
> the Wireguard settings, the tunnel DNS falls back to the Fritzbox, providing
> the same fallback with the same loss of local hostnames.
