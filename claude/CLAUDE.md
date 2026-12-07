# Homelab diagram

`homelab.json` (in the repo root) describes my homelab and is the only
source of truth. From it, `claude/generate.ts` produces the outputs, which
also live in the root:

- `homelab.svg`: the network diagram
- `homelab_<timestamp>.png`: a high-res PNG (3×, via ImageMagick's `magick`)
  of the current diagram, named after its `updated` stamp. The generator
  renders it on every run where the SVG changed or the PNG is missing; there
  is only ever one in the root.
- `history/homelab_<timestamp>.png`: every earlier version of the diagram,
  named after its `updated` stamp (`-2`, `-3` … for clashes). Older entries
  are `.svg` (from before the switch to PNG). Never edit or delete these.

When the diagram changes (anything except the stamp), the generator moves
the old root PNG into `history/` (rendering it from the old `homelab.svg` if
it's missing; history only gets PNGs now) and sets `meta.updated` in
`homelab.json` to the current local time (`YYYY-MM-DD HH:MM`). Don't set
`updated` by hand.

Everything else needed to make the outputs lives in `claude/`; keep it
there and keep the root to `homelab.json`, the outputs and my `readme.md`. Don't hand-draw the diagram. The generator
already exists: extend it, don't rewrite it.

Run: `./claude/generate.sh` (or `npm run build` inside `claude/`).
Type-check: `npm run check` inside `claude/`.
After changes, render a preview and look at it, e.g.
`magick -density 144 homelab.svg <scratchpad>/preview.png`.

## When I say "generate updated diagram"

1. Read `homelab.json` and tell me about anything that doesn't make
   sense (invalid JSON, missing names, icon names with no file) before
   changing anything.
2. Resolve icons (see Style) and run `./claude/generate.sh`.
3. Report the script's warnings and which icons you added.

## Service READMEs

`services/<service>/README.md` are written and maintained by me, by hand.
Don't generate, create, fill in or edit them, and don't add a service
entry or folder under `services/` when a service is added to
`homelab.json`. The generator doesn't touch `services/`; keep it that way.

## Style

- Layout follows `claude/reference_image.jpg` (actually a PNG): rounded
  card panels, thin coloured outlines, small uppercase section labels.
- Colours: blue-grey near-black, as in both references. Page `#0b0f15`
  with a faint dot grid; cards are solid (`#111821`), so the dots show only
  on the page background, never through cards. Server cards are a step
  lighter (`#131b25`); the Fritz!Box card has a muted-red wash and the WiFi
  mesh and cameras panels a faint blue one. Blue-grey greys for text and
  outlines, tan section labels; colour is kept for meaning: LAN blue (links,
  IPs, plugged ports, hostnames in a lighter blue), WAN/DNS red, the orange
  LXC panel. Palette lives in `C` at the top of `claude/generate.ts`.
- Width: 1200px, like the references.
- Font: IBM Plex Sans for names and labels, IBM Plex Mono for IPs and
  hostnames. All text is converted to outlines (`claude/fonts.ts`, TTFs in
  `claude/fonts/`), so the SVG looks the same on any machine; never emit
  `<text>` or rely on installed fonts.
- To try a different look without touching the real outputs, write a theme
  JSON (`colors`, `roles`, `guests`, `nets`, `labelBg`, `radius`,
  `fontDir` + `fonts`) and render a scratchpad copy with
  `HOMELAB_THEME=<theme.json> node generate.ts <copy.json> <copy.svg>`.
  Put previews for me in `~/Pictures/homelab-themes/`.
- Icons: for each `icon` value, use the matching file in `claude/icons/`.
  If `icon` is missing, null, or has no file there, get the SVG from
  https://dashboardicons.com/ (search by the service or device name; files
  are at `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/<name>.svg`,
  index at `.../main/tree.json` on raw.githubusercontent.com), save it into
  `claude/icons/` with the same name as the `icon` value, and set that value
  in `homelab.json` if it was empty. Tell me which icons you added.
  - Check downloaded SVGs for `<script>` or external `href`s before use.
  - Prefer the `-light` variant when the normal one is dark and would
    vanish on the dark background (e.g. `proxmox-light`).
  - Prefer a square mark over a wide wordmark.
  - If dashboardicons has nothing suitable, draw a simple SVG yourself in
    the diagram's palette (like `icons/internet.svg`, `icons/switch.svg`).
    Exception: guests without an icon fall back to `icons/lxc.svg`;
    that's fine, don't draw one for them (e.g. OpenHamClock).
  - Run `node fit-icons.ts icons/<name>.svg` (inside `claude/`) on every new
    or changed icon so its viewBox hugs the artwork (no white space). The
    generator then sizes icons by visible area so they all look
    proportional; keep it so.
- Layout, top to bottom: internet, router, switch (with the WiFi mesh
  beside it; when the mesh is taller, the other cards in that row keep
  their own height and sit at the bottom of the row, so the link down to the
  servers stays short and pve1 has no gap above it), then one card per server with its LXCs in a grid inside it. A server's `hardware` list
  (`kind`, `name`, `detail`) is drawn as small neutral tiles in the card's
  header, right of the model/IP; the LXC panel stays full width and is the
  visual focus.
- `claude/refrence-two.png` is a second reference: the cloud (puffy, filled,
  dark grey outline, no icon), links coloured by network, accent bars on
  hardware tiles (grey now) and ports tinted with their cable's colour come
  from it.
- A server's `osIcon` (e.g. `debian`) is drawn tiny inside its `os` line,
  just after the last middot and before the OS name, not beside the main
  icon: pve1's line reads `Proxmox VE · <debian logo> Debian 13.7 (trixie)`. All my
  Proxmox nodes and LXCs are Debian; don't add `osIcon` to LXCs.
- Links are coloured by the network their ends' IPs sit on (LAN blue); WAN
  links are red. A plugged-in port is filled with its cable's colour.
- DNS: a network has three DNS fields. `dns` (an IP, or a list) is what its
  DHCP hands out (mine: the Fritz!Box, `192.168.178.1`); `dnsUpstream` (same
  shape) is the servers that one forwards to, in order (mine: Pi-hole
  `.73`, then `9.9.9.9`); `dnsFallback` (a string, e.g. `public`) is its
  failover. There's no separate DNS panel: each network's row in the
  Networks panel gets one `DNS` line under its domain naming the nearest
  DNS server, i.e. the first `dnsUpstream` (else `dns`): just the label and
  the IP right-aligned, no name or pill: `DNS  192.168.178.73`. Each device
  or guest whose IP is in `dnsUpstream` gets a red pill numbered by position
  (`DNS 1`, `DNS 2`, …): beside a guest's name, in a device card's tab.
  The `dns` server itself and upstream IPs that match nothing (e.g.
  `9.9.9.9`) get no pill. Don't hardcode which device or guest is DNS; it
  follows the IPs.
- Access points (`role: "access-point"`, stone grey) share the switch's row in
  one mesh card with an angled name tab like the device cards: the units'
  shared product line (models' common words, less model numbers), then the
  role, i.e. `TP-Link Deco · WiFi mesh` like `Fritz!Box · router`. Inside,
  compact tiles: icon, name, model, IP, hostname, and the `description`
  (e.g. "Access point mode") as a small dim line. The Fritz!Box card has a
  solid muted-red fill (mixed from its role colour), and the mesh card has a
  faint light-blue wash (`meshCard`, solid) with its own stone-grey
  outline: red is for WAN and DNS. The mesh is drawn as a little tree so the
  main unit reads as the parent: the hub (the unit cabled to the router,
  if it has wireless links) alone on top, centred, its satellites in a row
  below. Without a hub, the units share one row. The
  row is ordered by the router port each item hangs from, so links don't
  cross. My Decos' hostnames are their Fritz!Box network names, not
  `.home.arpa`; show them as they are. Their icon is my own
  `icons/deco-tp-link-mesh-router.svg`; don't swap it for a TP-Link logo.
- Wireless links (`"type": "wireless"`, e.g. the Deco mesh backhaul) are thin
  dotted lines in the network's colour with their `label` beside them: live,
  not dimmed, so they read differently from planned (dashed, dimmed) links.
  They have no ports at either end. In the mesh they branch down from the hub
  like the rest of the diagram: one trunk out of its bottom, across, and
  down into each satellite, with the label under the line.
- Networks panel rows all share one shape: name (in the network's colour)
  with one key fact right-aligned (the CIDR, or the type, e.g. `VPN`), then
  labelled lines with the value right-aligned: `domain`, `DNS`, `tunnel`,
  `routes`, `server`, as present; a free-form `description` last, dim. No
  unlabelled sub-lines.
- VPN: a network with `"type": "vpn"` (mine: WireGuard on the Fritz!Box,
  split tunnel) names its `gateway` device and the `routes` its clients send
  through it (`192.168.178.0/24`), and `tunnel` (`split`). It gets its own
  Networks row in green (`C.vpn`); the
  gateway gets a green pill with the VPN's name in its tab. A `"type": "vpn"`
  link from the internet to the gateway is a green hollow pipe out of the
  cloud's bottom, beside the fibre, down into the gateway (the real path:
  clients reach the Fritz!Box over the internet). No ports, and no labels on
  it: the legend's "VPN tunnel" row and the Networks row say what it is. No
  card for the clients (I found it de trop); the generator still supports a
  `role: "remote"` device (`icons/remote.svg`) drawn left of the router row,
  with the tunnel climbing from it into the cloud, if I want one again.
- Hostnames: I use them alongside IPs (`<name>.home.arpa`, in each device's
  and guest's `hostname`). Show both. On guest tiles the hostname gets its
  own line under the IP.
- Guest tiles: 40px icon, name (+ DNS pill), IP, hostname; the service's
  `ports` top right. Each port is `{ "port", "label", "protocol"? }`, most
  important (web UI) first. One port: just `:8086`. Several: one per line
  (name row, then IP row), each with its label in small faint text before
  the number (`web UI :80` / `DNS :53`); extras beyond two show as `+n`.
- The legend shows link (incl. wireless and VPN tunnel), DNS ("DNS server (forwarding
  order)") and port symbols only (no LXC row); no planned-item
  rows and no IP/hostname samples (they are self-evident).
- Draw items with `"status": "planned"` dashed and dimmed.
- Links must meet the card outlines at both ends.
- Devices can list `ports` (drawn as a port row like the reference); a link's
  `fromPort`/`toPort` plugs it into a port, `cable`/`speed` label it. Fritz!Box
  7530 AX: 4 × 1G LAN, LAN 1 runs in WAN mode for the fibre uplink.

## Rules

- Validate the JSON against `claude/homelab.schema.json` before rendering,
  and report links or IPs that don't match a device or the network.
- Treat every field except `id` and `name` as optional, and handle missing
  fields without breaking. LXC guests need a `name` too.
- Rerunning the generator must give the same diagram and readmes every time
  (check by running it twice and comparing hashes): an unchanged diagram
  must not be restamped or archived.
- Test history/stamping changes on copies in the scratchpad
  (`node generate.ts <copy.json> <copy.svg>`), not on the real files, so
  `history/` only gets real iterations.
