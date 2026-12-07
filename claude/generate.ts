// Generates ../homelab.svg (and its PNG) from ../homelab.json.
// homelab.json is the only source of truth; the layout is a pure function of its
// contents, so reruns produce identical output.
//
//   node generate.ts [input.json] [output.svg]

import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, renameSync, unlinkSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";
import { measure, outline, useFontDir, useFonts } from "./fonts.ts";

const ROOT = dirname(fileURLToPath(import.meta.url));
const INPUT = resolve(process.argv[2] ?? join(ROOT, "..", "homelab.json"));
const OUTPUT = resolve(process.argv[3] ?? join(ROOT, "..", "homelab.svg"));
const SCHEMA = join(ROOT, "homelab.schema.json");
const ICON_DIR = join(ROOT, "icons");
useFontDir(join(ROOT, "fonts"));

// ---------------------------------------------------------------- types

type Opt<T> = T | null | undefined;

export interface ServicePort { port: number; label?: Opt<string>; protocol?: Opt<string> }
export interface Service { name: string; icon?: Opt<string>; status?: Opt<string>; ports?: Opt<ServicePort[]> }
// ":3000 :3001", at most three ports and then "+n".
const portsLabel = (ports: ServicePort[]) =>
  [...ports.slice(0, 3).map((p) => `:${p.port}`), ...(ports.length > 3 ? [`+${ports.length - 3}`] : [])].join(" ");
export interface Guest {
  id: string; name: string; type?: Opt<string>; vmid?: Opt<string | number>;
  ip?: Opt<string>; hostname?: Opt<string>; network?: Opt<string>;
  description?: Opt<string>; icon?: Opt<string>; status?: Opt<string>;
  services?: Opt<Service[]>;
}
// mode: "wan" marks the uplink port. status: "used" (something is plugged in
// that isn't in the JSON yet), "free" or "planned"; a port named by a link is connected.
export interface Port {
  id: string; name?: Opt<string>; speed?: Opt<string>; mode?: Opt<string>;
  status?: Opt<string>; note?: Opt<string>;
}
// kind: "cpu", "memory", "ssd", "hdd", "nvme", "nic", … (shown as the tile's label).
export interface Hardware { name: string; kind?: Opt<string>; detail?: Opt<string> }
export interface Device {
  id: string; name: string; role?: Opt<string>; model?: Opt<string>; os?: Opt<string>; osIcon?: Opt<string>;
  ip?: Opt<string>; hostname?: Opt<string>; network?: Opt<string>;
  description?: Opt<string>; icon?: Opt<string>; status?: Opt<string>;
  ports?: Opt<Port[]>; hardware?: Opt<Hardware[]>; guests?: Opt<Guest[]>;
}
// dns: what DHCP hands out; dnsUpstream: where that server forwards, in order;
// dnsFallback: what it falls back to when those fail (e.g. "public").
// type "vpn": a VPN into the lab, served by the `gateway` device; `routes` are
// the address ranges its clients send through it; `tunnel` is "split" or "full".
interface Network {
  id: string; name: string; cidr?: Opt<string>; domain?: Opt<string>; dns?: Opt<string | string[]>;
  dnsUpstream?: Opt<string | string[]>; dnsFallback?: Opt<string>; color?: Opt<string>; description?: Opt<string>;
  type?: Opt<string>; gateway?: Opt<string>; routes?: Opt<string | string[]>; tunnel?: Opt<string>;
}
export interface Link {
  from?: Opt<string>; to?: Opt<string>; fromPort?: Opt<string>; toPort?: Opt<string>;
  type?: Opt<string>; cable?: Opt<string>; speed?: Opt<string>; label?: Opt<string>; status?: Opt<string>;
  network?: Opt<string>;
}
interface Homelab {
  meta?: Opt<{ title?: Opt<string>; updated?: Opt<string> }>;
  networks?: Opt<Network[]>; devices?: Opt<Device[]>; links?: Opt<Link[]>;
}

// tab: width of the name tab on a tab card; the card body's top edge sits TAB_H lower.
// row: top of the tier the box sits in, when the box itself starts lower (mesh tiles).
interface Box { x: number; y: number; w: number; h: number; tab?: number; row?: number }

// ---------------------------------------------------------------- style

const C = {
  bg: "#0b0f15", // blue-grey near-black page, as in the references; the dot grid shows only here
  dot: "#1a212b",
  // Cards are solid so the dots stay on the page background; tiles inside
  // them are a translucent blue-grey lift, so each nesting level gets lighter.
  card: "#111821",
  serverCard: "#131b25", // server cards: a step lighter than the network gear
  meshCard: "#15202c", // WiFi mesh card: a faint blue wash, still solid
  cardInner: "rgba(110, 150, 200, 0.07)",
  border: "#2a333f",
  text: "#e6edf3",
  dim: "#8b949e",
  faint: "#5c6672",
  host: "#79a8e0",
  lan: "#c9d1d9",
  wan: "#e5534b",
  dns: "#f85149", // DNS pill: red so it stands out
  vpn: "#3fb950", // VPN tunnel, its pill and its Networks row
  cloudFill: "#1a2332",
  cloudStroke: "#3a4a60",
  section: "#d4a373",
};
const ROLE_COLOR: Record<string, string> = {
  internet: "#9aa4b2", router: "#e5534b", switch: "#8b949e", server: "#6e7681",
  "access-point": "#a8a29e", // warm stone grey: neutral, but apart from the switch and server greys
  remote: "#8b949e", // VPN clients away from home
  // Cameras aren't core networking either: drawn like the mesh, stone grey.
  "camera-hub": "#a8a29e",
  camera: "#a8a29e",
};
const GUEST_COLOR: Record<string, string> = { lxc: "#d9822b", vm: "#4f9cf9" };
const NET_PALETTE = ["#4f9cf9", "#e5a54b", "#a371f7", "#3fb950", "#e5534b", "#39c5cf"];
let LABEL_BG = "#111821"; // C.card
// Corner rounding of cards, tiles, ports and pills (1 = as designed, 0 = square).
let RADIUS = 1;
const rad = (n: number) => r1(n * RADIUS);

// Optional theme for experimenting with the look: HOMELAB_THEME=<file.json>
// overrides colours and fonts. Unset, the diagram is drawn as above.
interface Theme {
  colors?: Partial<typeof C>; roles?: Record<string, string>; guests?: Record<string, string>;
  nets?: string[]; labelBg?: string; radius?: number; fontDir?: string; fonts?: Record<string, string>;
}
if (process.env.HOMELAB_THEME) {
  const file = resolve(process.env.HOMELAB_THEME);
  const t = JSON.parse(readFileSync(file, "utf8")) as Theme;
  Object.assign(C, t.colors ?? {});
  Object.assign(ROLE_COLOR, t.roles ?? {});
  Object.assign(GUEST_COLOR, t.guests ?? {});
  if (t.nets) NET_PALETTE.splice(0, NET_PALETTE.length, ...t.nets);
  if (t.labelBg) LABEL_BG = t.labelBg;
  if (typeof t.radius === "number") RADIUS = t.radius;
  if (t.fonts) useFonts(resolve(dirname(file), t.fontDir ?? "."), t.fonts);
}

const W = 1200;
const M = 40;
const TIER_GAP = 84;
const TAB_H = 28;

// ---------------------------------------------------------------- helpers

const warnings: string[] = [];
const warn = (msg: string) => warnings.push(msg);

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const has = (s: Opt<string>): s is string => typeof s === "string" && s.trim() !== "";
// Translucent fill in an outline's colour, for coloured panels and rows.
function tint(hex: string, alpha: number): string {
  const m = hex.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return `rgba(110, 150, 200, ${alpha})`;
  return `rgba(${m.slice(1).map((h) => parseInt(h, 16)).join(", ")}, ${alpha})`;
}
const r1 = (n: number) => Math.round(n * 10) / 10;
// Solid blend of two #rrggbb colours (a = share of b), for tinted cards that
// must stay opaque so the page's dots don't show through.
function mix(a: string, b: string, t: number): string {
  const rgb = (h: string) => (h.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i)?.slice(1) ?? ["0f", "0f", "0f"]).map((x) => parseInt(x, 16));
  const [p, q] = [rgb(a), rgb(b)];
  return "#" + p.map((v, i) => Math.round(v * (1 - t) + q[i] * t).toString(16).padStart(2, "0")).join("");
}
const isPlanned = (x: { status?: Opt<string> }) => x.status === "planned";

// Text is drawn as outlines (see fonts.ts), so widths here are exact.
function textWidth(s: string, size: number, mono = false, weight = 400): number {
  return measure(s, { size, mono, weight });
}
function fit(s: string, max: number, size: number, mono = false, weight = 400): string {
  if (textWidth(s, size, mono, weight) <= max) return s;
  let out = s;
  while (out.length > 1 && textWidth(out + "…", size, mono, weight) > max) out = out.slice(0, -1);
  return out + "…";
}

interface TextOpts { size?: number; fill?: string; mono?: boolean; weight?: number; anchor?: "start" | "middle" | "end"; spacing?: number; max?: number }
function text(x: number, y: number, s: string, o: TextOpts = {}): string {
  const st = { size: o.size ?? 12, mono: o.mono, weight: o.weight ?? 400, spacing: o.spacing };
  const body = o.max ? fit(s, o.max, st.size, o.mono, st.weight) : s;
  const w = measure(body, st);
  const x0 = o.anchor === "middle" ? x - w / 2 : o.anchor === "end" ? x - w : x;
  const d = outline(body, x0, y, st);
  return d ? `<path d="${d}" fill="${o.fill ?? C.text}"/>` : "";
}
const sectionLabel = (x: number, y: number, s: string, fill = C.section) =>
  text(x, y, s.toUpperCase(), { size: 10, weight: 600, fill, spacing: 1.2 });

// ---------------------------------------------------------------- IPv4

function parseIp(ip: string): number | null {
  const m = ip.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const parts = m.slice(1).map(Number);
  if (parts.some((p) => p > 255)) return null;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}
function parseCidr(cidr: string): { base: number; mask: number } | null {
  const [ip, bits] = cidr.split("/");
  const base = parseIp(ip ?? "");
  const n = Number(bits);
  if (base === null || !Number.isInteger(n) || n < 0 || n > 32) return null;
  const mask = n === 0 ? 0 : (0xffffffff << (32 - n)) >>> 0;
  return { base: (base & mask) >>> 0, mask };
}

// ---------------------------------------------------------------- load + validate

function load(): Homelab {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(INPUT, "utf8"));
  } catch (e) {
    console.error(`✗ ${INPUT} is not valid JSON: ${(e as Error).message}`);
    process.exit(1);
  }
  const ajv = new Ajv({ allErrors: true, allowUnionTypes: true });
  const validate = ajv.compile(JSON.parse(readFileSync(SCHEMA, "utf8")));
  if (!validate(data)) {
    console.error(`✗ ${INPUT} does not match homelab.schema.json:`);
    for (const err of validate.errors ?? []) console.error(`  ${err.instancePath || "/"} ${err.message}`);
    process.exit(1);
  }
  console.log(`✓ ${basename(INPUT)} matches schema`);
  return data as Homelab;
}

const lab = load();
const networks = lab.networks ?? [];
const devices = lab.devices ?? [];
const links = lab.links ?? [];

// Index every id (devices + guests) and flag duplicates.
const deviceById = new Map<string, Device>();
const guestOwner = new Map<string, Device>();
for (const d of devices) {
  if (deviceById.has(d.id) || guestOwner.has(d.id)) warn(`duplicate id "${d.id}"`);
  deviceById.set(d.id, d);
  for (const g of d.guests ?? []) {
    if (deviceById.has(g.id) || guestOwner.has(g.id)) warn(`duplicate id "${g.id}"`);
    guestOwner.set(g.id, d);
  }
}

// Networks: parse CIDRs, assign colours.
const netInfo = networks.map((n, i) => {
  const parsed = has(n.cidr) ? parseCidr(n.cidr) : null;
  if (has(n.cidr) && !parsed) warn(`network "${n.id}" has invalid CIDR "${n.cidr}"`);
  const vpn = (n.type ?? "").toLowerCase() === "vpn";
  return { net: n, parsed, vpn, color: has(n.color) ? n.color : vpn ? C.vpn : NET_PALETTE[i % NET_PALETTE.length] };
});
const netById = new Map(netInfo.map((n) => [n.net.id, n]));
// VPNs: the gateway must be a device, and the routes valid CIDRs.
const vpnNets = netInfo.filter((n) => n.vpn);
const routesOf = (n: Network) => (Array.isArray(n.routes) ? n.routes : [n.routes]).filter(has).map((r) => r.trim());
for (const { net } of vpnNets) {
  if (!has(net.gateway)) warn(`network "${net.id}": a VPN needs a "gateway" device`);
  else if (!deviceById.has(net.gateway)) warn(`network "${net.id}": gateway "${net.gateway}" is not a device`);
  for (const r of routesOf(net)) if (!parseCidr(r)) warn(`network "${net.id}": route "${r}" is not a valid CIDR`);
}
// The VPN a device serves, if any.
const vpnServedBy = (id: string) => vpnNets.find((n) => n.net.gateway === id);
type NetInfo = (typeof netInfo)[number];
function networkOf(ip: Opt<string>) {
  const v = has(ip) ? parseIp(ip) : null;
  if (v === null) return undefined;
  return netInfo.find((n) => n.parsed && ((v & n.parsed.mask) >>> 0) === n.parsed.base);
}
const ipColor = (ip: string) => networkOf(ip)?.color ?? NET_PALETTE[0];

// IP checks: format, membership in a network, duplicates.
{
  const seen = new Map<string, string>();
  const check = (owner: string, ip: Opt<string>, netId: Opt<string>) => {
    if (!has(ip)) return;
    if (parseIp(ip) === null) return warn(`${owner}: "${ip}" is not a valid IPv4 address`);
    if (seen.has(ip)) warn(`${owner}: IP ${ip} is also used by ${seen.get(ip)}`);
    else seen.set(ip, owner);
    if (has(netId)) {
      const n = netById.get(netId);
      if (!n) warn(`${owner}: unknown network "${netId}"`);
      else if (networkOf(ip) !== n) warn(`${owner}: IP ${ip} is outside network "${netId}" (${n.net.cidr ?? "no CIDR"})`);
    } else if (netInfo.length && !networkOf(ip)) {
      warn(`${owner}: IP ${ip} is not inside any network (${netInfo.map((n) => n.net.cidr).filter(Boolean).join(", ")})`);
    }
  };
  for (const d of devices) {
    check(`device "${d.id}"`, d.ip, d.network);
    for (const g of d.guests ?? []) check(`guest "${g.id}"`, g.ip, g.network ?? d.network);
  }
}

// DNS: `dns` is what each network's DHCP hands out; `dnsUpstream` is where that server forwards, in order, and those
// servers get a numbered pill ("DNS 1", "DNS 2", …). IPs inside the network
// must belong to a device or guest; outside ones (e.g. 9.9.9.9) are fine.
const ipList = (v: Opt<string | string[]>): string[] => (Array.isArray(v) ? v : [v]).filter(has).map((ip) => ip.trim());
const dnsOf = (n: Network) => ipList(n.dns);
const upstreamOf = (n: Network) => ipList(n.dnsUpstream);
const dnsRank = new Map<string, number>(); // upstream IP -> its 1-based forwarding position
{
  const owned = new Set(devices.flatMap((d) => [d.ip, ...(d.guests ?? []).map((g) => g.ip)]).filter(has).map((ip) => ip.trim()));
  for (const n of netInfo) {
    for (const [field, ips] of [["DNS", dnsOf(n.net)], ["upstream DNS", upstreamOf(n.net)]] as const) {
      ips.forEach((ip, i) => {
        const v = parseIp(ip);
        if (v === null) return warn(`network "${n.net.id}": ${field} "${ip}" is not a valid IPv4 address`);
        const inside = n.parsed && ((v & n.parsed.mask) >>> 0) === n.parsed.base;
        if (inside && !owned.has(ip)) warn(`network "${n.net.id}": ${field} ${ip} is not the IP of any device or guest`);
        if (field === "upstream DNS" && !dnsRank.has(ip)) dnsRank.set(ip, i + 1);
      });
    }
  }
}
// The pill for a device or guest that is an upstream DNS server, else "".
const dnsPill = (ip: Opt<string>) => (has(ip) && dnsRank.has(ip.trim()) ? `DNS ${dnsRank.get(ip.trim())}` : "");

// A link takes the colour of the network its ends sit on (WAN links are red).
const ipOfId = (id: string) => deviceById.get(id)?.ip ?? guestOwner.get(id)?.guests?.find((g) => g.id === id)?.ip;
const isWanLink = (l: Link) => (l.type ?? "").toLowerCase() === "wan";
// Wireless links (e.g. a mesh backhaul) are drawn dotted and never plug into ports.
const isWireless = (l: Link) => (l.type ?? "").toLowerCase() === "wireless";
// Thin round dots: unlike planned links (dashed, dimmed), a wireless link is live.
const WIRELESS_DASH = `stroke-width="1.8" stroke-dasharray="0.1 5" stroke-linecap="round"`;
// A VPN tunnel: a hollow pipe in the VPN's colour.
const tunnel = (d: string, color: string, extra = "") =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="6" stroke-linejoin="round"${extra}/>` +
  `<path d="${d}" fill="none" stroke="${C.bg}" stroke-width="3" stroke-linejoin="round"${extra}/>`;
// A link's own `network` wins (e.g. a hub's private Wi-Fi to a camera that
// has no LAN IP); otherwise it's the network its ends' IPs sit on.
const linkNet = (l: Link) => (has(l.network) ? netById.get(l.network) : undefined) ?? [l.to, l.from].filter(has).map((id) => networkOf(ipOfId(id))).find(Boolean);
// VPN links run from the remote clients to the VPN's gateway, through the
// internet: drawn as a green tunnel (a hollow pipe), never into ports.
const isVpnLink = (l: Link) => (l.type ?? "").toLowerCase() === "vpn";
const linkVpn = (l: Link) => [l.to, l.from].filter(has).map(vpnServedBy).find(Boolean);
const linkColor = (l: Link) => (isWanLink(l) ? C.wan : isVpnLink(l) ? linkVpn(l)?.color ?? C.vpn : linkNet(l)?.color ?? C.lan);

// Link checks: endpoints must name a device or guest, and ports must exist on it.
const validLinks: Link[] = [];
const portUse = new Map<string, Link>(); // "device:port" -> the link plugged into it
links.forEach((l, i) => {
  const label = `link #${i + 1} (${l.from ?? "?"} → ${l.to ?? "?"})`;
  const missing = [l.from, l.to].filter((e) => !has(e) || (!deviceById.has(e) && !guestOwner.has(e)));
  if (missing.length) return warn(`${label}: no device or guest named ${missing.map((m) => `"${m ?? ""}"`).join(", ")}`);
  if (l.from === l.to) return warn(`${label}: links a device to itself`);
  if (has(l.network) && !netById.has(l.network)) warn(`${label}: unknown network "${l.network}"`);
  if ((isWireless(l) || isVpnLink(l)) && (has(l.fromPort) || has(l.toPort))) {
    warn(`${label}: ${isVpnLink(l) ? "VPN" : "wireless"} links have no ports, ignoring ${[l.fromPort, l.toPort].filter(has).map((p) => `"${p}"`).join(", ")}`);
    l = { ...l, fromPort: null, toPort: null };
  }
  for (const [end, port] of [[l.from!, l.fromPort], [l.to!, l.toPort]] as const) {
    if (!has(port)) continue;
    const d = deviceById.get(end);
    if (!d?.ports?.some((p) => p.id === port)) warn(`${label}: "${end}" has no port "${port}"`);
    else if (portUse.has(`${end}:${port}`)) warn(`${label}: port "${port}" on "${end}" is already used by another link`);
    else portUse.set(`${end}:${port}`, l);
  }
  validLinks.push(l);
});
for (const d of devices) {
  const ids = (d.ports ?? []).map((p) => p.id);
  for (const id of new Set(ids)) if (ids.indexOf(id) !== ids.lastIndexOf(id)) warn(`device "${d.id}": duplicate port id "${id}"`);
}

// ---------------------------------------------------------------- icons

const iconSymbols = new Map<string, { id: string; aspect: number }>(); // file name -> symbol
const iconDefs: string[] = [];
const reportedMissing = new Set<string>();

function iconFile(name: Opt<string>, owner: string): string | null {
  if (!has(name)) return null;
  for (const ext of [".svg", ".png"]) {
    const f = join(ICON_DIR, name + ext);
    if (existsSync(f)) return f;
  }
  if (!reportedMissing.has(name)) warn(`${owner}: icon "${name}" has no file in icons/`);
  reportedMissing.add(name);
  return null;
}
// Width/height ratio of an SVG icon, from its root viewBox (run fit-icons.ts so
// the viewBox hugs the artwork). PNGs and unreadable SVGs count as square.
function iconAspect(file: string, data: Buffer): number {
  if (!file.endsWith(".svg")) return 1;
  const tag = data.toString("utf8").match(/<svg\b[^>]*>/)?.[0] ?? "";
  const vb = tag.match(/\sviewBox\s*=\s*"([^"]*)"/)?.[1]?.split(/[\s,]+/).map(Number) ?? [];
  const a = vb[2] / vb[3];
  return Number.isFinite(a) && a > 0 ? a : 1;
}
// An icon that is only raster images placed in an SVG (e.g. a PNG placed in
// Inkscape): its images and viewBox, so they can be embedded directly.
// Many viewers (librsvg among them) won't load an image inside an SVG that is
// itself drawn as an image, so wrapping the file would show nothing.
function rasterIcon(svg: string): { viewBox: string; images: string[] } | null {
  const body = svg.replace(/<\?xml[^>]*>|<!--[\s\S]*?-->/g, "");
  const tags = [...body.matchAll(/<(\/?)([\w:-]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>/g)];
  const attr = (a: string, n: string) => a.match(new RegExp(`\\s${n}\\s*=\\s*"([^"]*)"`))?.[1];
  let viewBox: string | undefined;
  const offsets: [number, number][] = [[0, 0]];
  const images: string[] = [];
  for (const [, close, name, attrs, self] of tags) {
    const [ox, oy] = offsets[offsets.length - 1];
    if (name === "svg") { if (!close) viewBox ??= attr(attrs, "viewBox"); continue; }
    if (name === "g") {
      if (close) { offsets.pop(); continue; }
      const t = attr(attrs, "transform") ?? "";
      const m = t.match(/^\s*translate\(\s*([-\d.e]+)[\s,]*([-\d.e]*)\s*\)\s*$/);
      if (t && !m) return null;
      const next: [number, number] = [ox + Number(m?.[1] ?? 0), oy + Number(m?.[2] || 0)];
      if (!self) offsets.push(next);
      continue;
    }
    if (name === "image") {
      if (close) continue;
      const href = (attr(attrs, "xlink:href") ?? attr(attrs, "href") ?? "").replace(/&#10;|\s/g, "");
      if (!href.startsWith("data:image/") || attr(attrs, "transform")) return null;
      const num = (n: string) => Number(attr(attrs, n) ?? 0);
      images.push(`<image x="${num("x") + ox}" y="${num("y") + oy}" width="${num("width")}" height="${num("height")}" preserveAspectRatio="${attr(attrs, "preserveAspectRatio") ?? "xMidYMid meet"}" href="${href}"/>`);
      continue;
    }
    // Editor bookkeeping draws nothing; anything else means real vector art.
    if (name === "defs" && !close && !self) return null; // defs with content: not worth handling
    if (/^(defs|title|desc|metadata|sodipodi:|inkscape:)/.test(name)) continue;
    return null;
  }
  return viewBox && images.length ? { viewBox, images } : null;
}
function iconSymbol(file: string): { id: string; aspect: number } {
  let sym = iconSymbols.get(file);
  if (sym) return sym;
  let data = readFileSync(file);
  sym = { id: `icon-${iconSymbols.size}`, aspect: iconAspect(file, data) };
  // Browsers size an SVG drawn as an image from its width/height; with only a
  // viewBox (as fit-icons leaves them), Firefox draws a raster embedded in it
  // (e.g. a PNG placed in Inkscape) as nothing. Give the root its viewBox's size.
  if (!file.endsWith(".png")) {
    const svg = data.toString("utf8");
    const root = svg.match(/<svg\b[^>]*>/)?.[0];
    const vb = root?.match(/viewBox\s*=\s*["']\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)[\s,]+([\d.e]+)/);
    if (root && vb && !/\swidth\s*=/.test(root) && !/\sheight\s*=/.test(root))
      data = Buffer.from(svg.replace(root, root.replace(/^<svg\b/, `<svg width="${vb[1]}" height="${vb[2]}"`)));
  }
  const a = r1(sym.aspect * 1000) / 1000;
  const mime = file.endsWith(".png") ? "image/png" : "image/svg+xml";
  const raster = file.endsWith(".svg") ? rasterIcon(data.toString("utf8")) : null;
  if (raster) {
    iconDefs.push(`<symbol id="${sym.id}" viewBox="0 0 ${a} 1"><svg width="${a}" height="1" viewBox="${raster.viewBox}" preserveAspectRatio="xMidYMid meet">${raster.images.join("")}</svg></symbol>`);
    iconSymbols.set(file, sym);
    return sym;
  }
  iconDefs.push(`<symbol id="${sym.id}" viewBox="0 0 ${a} 1"><image width="${a}" height="1" preserveAspectRatio="xMidYMid meet" href="data:${mime};base64,${data.toString("base64")}"/></symbol>`);
  iconSymbols.set(file, sym);
  return sym;
}
// Draws an icon centred in an s×s slot, sized by area rather than by fitting the
// square, so wide and tall logos look as big as square ones. Wide icons may
// spill sideways a little; nothing grows taller than the slot.
function useIcon(file: string, x: number, y: number, s: number): string {
  const { id, aspect } = iconSymbol(file);
  let w = s * Math.sqrt(0.9 * aspect), h = s * Math.sqrt(0.9 / aspect);
  const shrink = Math.min(1, (1.25 * s) / w, s / h);
  w *= shrink; h *= shrink;
  return `<use href="#${id}" x="${r1(x + (s - w) / 2)}" y="${r1(y + (s - h) / 2)}" width="${r1(w)}" height="${r1(h)}"/>`;
}

// Built-in fallbacks for when no icon file exists.
function glyph(kind: string, x: number, y: number, s: number, color: string, label: string): string {
  const k = s / 24;
  const t = (d: string) => `<g transform="translate(${r1(x)} ${r1(y)}) scale(${r1(k * 100) / 100})" fill="none" stroke="${color}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${d}</g>`;
  switch (kind) {
    case "switch":
      return t(`<rect x="2" y="7" width="20" height="10" rx="2"/>` +
        [5, 9, 13].map((cx) => `<rect x="${cx}" y="10" width="2.6" height="3" fill="${color}" stroke="none"/>`).join("") +
        `<circle cx="18.5" cy="11.5" r="1" fill="${color}" stroke="none"/>`);
    case "router":
      return t(`<rect x="2" y="13" width="20" height="7" rx="2"/><path d="M7 13V9M17 13V9M8 5a6 6 0 0 1 8 0"/><circle cx="6" cy="16.5" r="0.9" fill="${color}" stroke="none"/><circle cx="9" cy="16.5" r="0.9" fill="${color}" stroke="none"/>`);
    case "server":
      return t(`<rect x="3" y="3" width="18" height="8" rx="2"/><rect x="3" y="13" width="18" height="8" rx="2"/><path d="M7 7h.01M7 17h.01"/>`);
    default: {
      const ch = (label.trim()[0] ?? "?").toUpperCase();
      return `<rect x="${r1(x)}" y="${r1(y)}" width="${s}" height="${s}" rx="${r1(s / 4)}" fill="none" stroke="${color}" stroke-width="1.4"/>` +
        text(x + s / 2, y + s / 2 + s * 0.18, ch, { size: r1(s * 0.5), weight: 600, fill: color, anchor: "middle" });
    }
  }
}
function icon(names: Opt<string>[], owner: string, fallback: string, x: number, y: number, s: number, color: string, label: string): string {
  for (const n of names) {
    const f = iconFile(n, owner);
    if (f) return useIcon(f, x, y, s);
  }
  if (!names.some(has)) warn(`${owner}: no icon set, using the "${fallback}" fallback`);
  const typeFile = existsSync(join(ICON_DIR, fallback + ".svg")) ? join(ICON_DIR, fallback + ".svg") : null;
  if (typeFile) return useIcon(typeFile, x, y, s);
  return glyph(fallback, x, y, s, color, label);
}

// ---------------------------------------------------------------- shapes

// Card with a name tab on its top-left edge, like the reference.
function tabCard(b: Box, tabW: number, stroke: string, planned: boolean, fill = C.card): string {
  const { x, y, w, h } = b;
  const r = rad(10), top = y + TAB_H;
  const d = [
    `M${x} ${y + r}`, `Q${x} ${y} ${x + r} ${y}`, `H${x + tabW - 10}`,
    `L${x + tabW + 10} ${top}`, `H${x + w - r}`, `Q${x + w} ${top} ${x + w} ${top + r}`,
    `V${y + h - r}`, `Q${x + w} ${y + h} ${x + w - r} ${y + h}`, `H${x + r}`,
    `Q${x} ${y + h} ${x} ${y + h - r}`, "Z",
  ].map((s) => s.replace(/(\d+\.\d{2,})/g, (n) => String(r1(Number(n))))).join(" ");
  return `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="1.3"${planned ? ` stroke-dasharray="6 4"` : ""}/>`;
}
function roundRect(b: Box, fill: string, stroke: string, rx = 10, planned = false, width = 1.2): string {
  return `<rect x="${r1(b.x)}" y="${r1(b.y)}" width="${r1(b.w)}" height="${r1(b.h)}" rx="${rad(rx)}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"${planned ? ` stroke-dasharray="6 4"` : ""}/>`;
}
function dimmed(planned: boolean, inner: string): string {
  return planned ? `<g opacity="0.5">${inner}</g>` : inner;
}

// ---------------------------------------------------------------- device cards

const roleOf = (d: Device) => (has(d.role) ? d.role.toLowerCase() : "other");
const roleColor = (d: Device) => ROLE_COLOR[roleOf(d)] ?? C.dim;
// The router's card is washed with its own red.
const TINTED_ROLES = new Set(["router"]);
const cardFill = (d: Opt<Device>) => (d && TINTED_ROLES.has(roleOf(d)) ? mix(C.card, roleColor(d), 0.08) : C.card);

// Small rounded label, e.g. the DNS marker on a guest. x/y = top-left.
const PILL_H = 15;
const pillWidth = (label: string) => textWidth(label, 9, false, 700) + 12;
const pill = (x: number, y: number, label: string, color: string) =>
  `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(pillWidth(label))}" height="${PILL_H}" rx="${rad(4)}" fill="${tint(color, 0.14)}" stroke="${color}" stroke-width="1"/>` +
  text(x + 6, y + 11, label, { size: 9, weight: 700, fill: color });

function tabTitle(d: Device): { title: string; width: number; svg: (x: number, y: number) => string } {
  const role = has(d.role) ? d.role : "";
  const nameW = textWidth(d.name, 15, false, 700);
  const roleW = role ? textWidth(` · ${role}`, 11) : 0;
  // A device that is an upstream DNS server, or a VPN's gateway, gets a pill
  // in the tab, after the name.
  const vpn = vpnServedBy(d.id);
  const pills: [string, string][] = [
    ...(dnsPill(d.ip) ? [[dnsPill(d.ip), C.dns] as [string, string]] : []),
    ...(vpn ? [[vpn.net.name, vpn.color] as [string, string]] : []),
  ];
  const pillW = pills.reduce((a, [l]) => a + pillWidth(l) + 8, 0);
  return {
    title: d.name,
    width: Math.max(80, nameW + roleW + pillW + 30),
    svg: (x, y) => {
      let px = x + 14 + nameW + roleW + 8;
      return text(x + 14, y + 19, d.name, { size: 15, weight: 700 }) +
        (role ? text(x + 14 + nameW, y + 19, ` · ${role}`, { size: 11, fill: C.dim }) : "") +
        pills.map(([l, c]) => { const sv = pill(px, y + 7, l, c); px += pillWidth(l) + 8; return sv; }).join("");
    },
  };
}

const tabWidth = (d: Device, cardW: number) => Math.min(tabTitle(d).width, cardW - 30);

// Detail lines shown next to a device's icon. Missing fields are skipped.
function detailLines(d: Device, x: number, y: number, maxW: number): { svg: string; h: number } {
  const out: string[] = [];
  let cy = y;
  if (has(d.model)) { out.push(text(x, cy, d.model, { size: 13, weight: 600, max: maxW })); cy += 18; }
  const addr = addrLine(d.ip, d.hostname, x, cy, maxW, 12);
  if (addr) { out.push(addr); cy += 18; }
  if (has(d.os)) {
    // A tiny osIcon (e.g. debian) sits just after the line's last " · ",
    // before the OS it names (or leads the line when there is no " · ").
    if (has(d.osIcon)) {
      const iconS = 13, gap = 4;
      const cut = d.os.lastIndexOf(" · ");
      const head = cut < 0 ? "" : d.os.slice(0, cut + 3), tail = cut < 0 ? d.os : d.os.slice(cut + 3);
      const headW = head ? textWidth(head, 11) : 0;
      if (head) out.push(text(x, cy, head, { size: 11, fill: C.dim }));
      out.push(icon([d.osIcon], `device "${d.id}" osIcon`, "other", x + headW, cy - 10.5, iconS, C.dim, d.os));
      const tx = x + headW + iconS + gap;
      out.push(text(tx, cy, tail, { size: 11, fill: C.dim, max: maxW - (tx - x) }));
    } else out.push(text(x, cy, d.os, { size: 11, fill: C.dim, max: maxW }));
    cy += 16;
  }
  if (has(d.description)) { out.push(text(x, cy, d.description, { size: 11, fill: C.dim, max: maxW })); cy += 16; }
  if (!out.length) { out.push(text(x, cy, "no details", { size: 11, fill: C.faint })); cy += 16; }
  return { svg: out.join(""), h: cy - y };
}
function addrLine(ip: Opt<string>, host: Opt<string>, x: number, y: number, maxW: number, size: number): string | null {
  if (!has(ip) && !has(host)) return null;
  const parts: string[] = [];
  let cx = x;
  if (has(ip)) {
    parts.push(text(cx, y, ip, { size, mono: true, fill: ipColor(ip) }));
    cx += textWidth(ip, size, true);
  }
  if (has(host)) {
    const prefix = has(ip) ? " · " : "";
    const room = maxW - (cx - x) - textWidth(prefix, size, true);
    parts.push(text(cx, y, prefix + fit(host, room, size, true), { size, mono: true, fill: C.host }));
  }
  return parts.join("");
}

// Port row on the right of a device card, as in the reference: speed above
// each port, its name and what it connects to below.
const PORT_STEP = 58, PORT_W = 30, PORT_H = 24, PORT_ROW_H = 92, DETAILS_W = 300;
const portAnchors = new Map<string, { x: number; top: number; bottom: number }>(); // "device:port"
// Port labels are drawn above the links on a patch of the card's colour, so a
// cable running into a port breaks around its labels instead of crossing them.
const portLabels: string[] = [];
function portLabel(cx: number, y: number, s: string, o: TextOpts, bg = LABEL_BG): string {
  const size = o.size ?? 12;
  const w = textWidth(o.max ? fit(s, o.max, size, o.mono, o.weight) : s, size, o.mono, o.weight);
  return `<rect x="${r1(cx - w / 2 - 3)}" y="${r1(y - size)}" width="${r1(w + 6)}" height="${r1(size + 4)}" fill="${bg}"/>` +
    text(cx, y, s, { ...o, anchor: "middle" });
}

const portsWidth = (d: Device) => (d.ports?.length ?? 0) * PORT_STEP;
// Room for the details beside the icon on a card with ports: as wide as its
// longest line needs, up to DETAILS_W, so a bare switch doesn't hog its row.
function detailsWidth(d: Device): number {
  const widths = [
    has(d.model) ? textWidth(d.model, 13, false, 600) : 0,
    (has(d.ip) ? textWidth(d.ip, 12, true) : 0) + (has(d.hostname) ? textWidth((has(d.ip) ? " · " : "") + d.hostname, 12, true) : 0),
    has(d.os) ? textWidth(d.os, 11) + (has(d.osIcon) ? 17 : 0) : 0,
    has(d.description) ? textWidth(d.description, 11) : 0,
    textWidth("no details", 11),
  ];
  return Math.min(DETAILS_W, Math.max(80, Math.ceil(Math.max(...widths)) + 16));
}
const deviceCardWidth = (d: Device) => (d.ports?.length ? 74 + detailsWidth(d) + portsWidth(d) + 12 : 360);

function portState(d: Device, p: Port): { color: string; fill: string; caption: string; planned: boolean } {
  const link = portUse.get(`${d.id}:${p.id}`);
  const wan = (p.mode ?? "").toLowerCase() === "wan" || (link?.type ?? "").toLowerCase() === "wan";
  const planned = p.status === "planned" || (link ? isPlanned(link) : false);
  if (link) {
    const other = link.from === d.id ? link.to! : link.from!;
    const name = deviceById.get(other)?.name ?? guestOwner.get(other)?.guests?.find((g) => g.id === other)?.name ?? other;
    const color = wan ? C.wan : linkColor(link);
    return { color, fill: tint(color, 0.3), caption: has(p.note) ? p.note : name, planned };
  }
  if (wan) return { color: C.wan, fill: tint(C.wan, 0.3), caption: has(p.note) ? p.note : "WAN", planned };
  if (p.status === "used") return { color: C.dim, fill: tint(C.dim, 0.18), caption: has(p.note) ? p.note : "in use", planned };
  // Only say "free" when the JSON says so; an unknown port just shows its name.
  const caption = has(p.note) ? p.note : planned ? "planned" : p.status === "free" ? "free" : "";
  if (p.status === "free") return { color: C.faint, fill: "none", caption, planned };
  return { color: C.dim, fill: tint(C.lan, 0.12), caption, planned };
}

function portRow(d: Device, b: Box): string {
  const ports = d.ports ?? [];
  const bg = cardFill(d);
  if (!ports.length) return "";
  const bodyY = b.y + TAB_H;
  const top = bodyY + 26;
  const x0 = b.x + b.w - 12 - portsWidth(d);
  return ports.map((p, i) => {
    const cx = x0 + i * PORT_STEP + PORT_STEP / 2;
    const px = cx - PORT_W / 2;
    const st = portState(d, p);
    portAnchors.set(`${d.id}:${p.id}`, { x: cx, top, bottom: top + PORT_H });
    const jack = `M${r1(px + 8)} ${r1(top + 9)} H${r1(px + 11)} V${r1(top + 6)} H${r1(px + 19)} V${r1(top + 9)} H${r1(px + 22)} V${r1(top + 18)} H${r1(px + 8)} Z`;
    const dim = (svg: string) => dimmed((st.planned && !isPlanned(d)) || isPlanned(d), svg);
    portLabels.push(dim(
      (has(p.speed) ? portLabel(cx, top - 7, p.speed, { size: 10, mono: true, fill: C.dim }, bg) : "") +
      portLabel(cx, top + PORT_H + 14, has(p.name) ? p.name : p.id, { size: 10, fill: C.dim, max: PORT_STEP - 4 }, bg) +
      (st.caption ? portLabel(cx, top + PORT_H + 27, st.caption, { size: 10, weight: 600, fill: st.color, max: PORT_STEP - 2 }, bg) : ""),
    ));
    const svg =
      `<rect x="${r1(px)}" y="${r1(top)}" width="${PORT_W}" height="${PORT_H}" rx="${rad(4)}" fill="${st.fill}" stroke="${st.color}" stroke-width="1.3"${st.planned ? ` stroke-dasharray="3 2"` : ""}/>` +
      `<path d="${jack}" fill="${C.bg}"/>`;
    return dimmed(st.planned && !isPlanned(d), svg);
  }).join("");
}

function measureDeviceCard(d: Device, w: number): number {
  const details = detailLines(d, 0, 0, (d.ports?.length ? DETAILS_W : w) - 90).h;
  return TAB_H + Math.max(42 + 30, details + 30, d.ports?.length ? PORT_ROW_H : 0);
}
function deviceCard(d: Device, b: Box): string {
  const planned = isPlanned(d);
  const tab = tabTitle(d);
  const color = roleColor(d);
  const bodyY = b.y + TAB_H;
  const detailsW = d.ports?.length ? b.w - 90 - portsWidth(d) - 12 : b.w - 90;
  const details = detailLines(d, b.x + 74, bodyY + 28, detailsW);
  const svg =
    tabCard(b, tabWidth(d, b.w), color, planned, cardFill(d)) +
    tab.svg(b.x, b.y) +
    icon([d.icon], `device "${d.id}"`, roleOf(d), b.x + 18, bodyY + 14, 42, color, d.name) +
    details.svg +
    portRow(d, b);
  return dimmed(planned, svg);
}

// ---------------------------------------------------------------- internet cloud

function cloud(d: Device, cx: number, top: number): { svg: string; box: Box } {
  // A puffy, closed cloud: lobes all round and a rounded bottom. Its outline is
  // the union of the shapes, drawn as a wide stroke under a borderless fill.
  const cy = top + 78; // shape spans cy-76 .. cy+50 (= top+2 .. top+CLOUD_H)
  const shapes = (attrs: string) =>
    `<rect x="${r1(cx - 100)}" y="${r1(cy + 6)}" width="200" height="44" rx="22" ${attrs}/>` +
    ([[-98, 22, 28], [-58, -10, 36], [5, -28, 48], [62, -10, 38], [98, 20, 30]] as const)
      .map(([dx, dy, r]) => `<circle cx="${r1(cx + dx)}" cy="${r1(cy + dy)}" r="${r}" ${attrs}/>`).join("");
  const planned = isPlanned(d);
  const sub = has(d.description) ? d.description : has(d.model) ? d.model : "";
  const svg =
    `<g>${shapes(`fill="${C.cloudStroke}" stroke="${C.cloudStroke}" stroke-width="4"`)}</g>` +
    `<g>${shapes(`fill="${C.cloudFill}"`)}</g>` +
    text(cx, cy + (sub ? 2 : 10), d.name, { size: 22, weight: 600, anchor: "middle", max: 200 }) +
    (sub ? text(cx, cy + 24, sub, { size: 11, fill: C.dim, anchor: "middle", max: 200 }) : "");
  return { svg: dimmed(planned, svg), box: { x: cx - CLOUD_HALF_W, y: top, w: 2 * CLOUD_HALF_W, h: CLOUD_H } };
}

// ---------------------------------------------------------------- servers + guests

const GUEST_W_MIN = 240;
const GUEST_GAP = 12;
const GUEST_BASE_H = 64;
const SERVICE_ROW = 18;

const guestKind = (g: Guest) => (has(g.type) ? g.type.toLowerCase() : "other");
const guestServices = (g: Guest) => (g.services ?? []).filter((s) => has(s.name));
// Guest tiles are too narrow for "IP · hostname", so the hostname gets its own line.
const HOST_ROW = 15;
const hostRowH = (g: Guest) => (has(g.ip) && has(g.hostname) ? HOST_ROW : 0);
const guestHeight = (g: Guest) => {
  const n = guestServices(g).length;
  return GUEST_BASE_H + hostRowH(g) + (n > 1 ? n * SERVICE_ROW + 6 : 0);
};

// parentPlanned: the server is already dimmed, so don't dim the guest a second time.
function guestCard(g: Guest, b: Box, parentPlanned: boolean): string {
  const planned = isPlanned(g) && !parentPlanned;
  const kind = guestKind(g);
  const services = guestServices(g);
  const multi = services.length > 1;
  const GUEST_ICON = 40;
  const textX = b.x + 12 + GUEST_ICON + 10;
  const textW = b.w - (textX - b.x) - 12; // room for text right of the icon
  const right = b.x + b.w - 12;
  // Top right: the service's ports, one per line (name row, then IP row). With
  // more than one, each gets its label in small faint text before the number.
  // (With several services, each service row shows its own ports instead.)
  const ports = multi ? [] : (services[0]?.ports ?? []).filter((p) => Number.isInteger(p.port));
  const labelled = ports.length > 1;
  const portNum = (i: number) => `:${ports[i].port}${i === 1 && ports.length > 2 ? ` +${ports.length - 2}` : ""}`;
  const portLabelOf = (i: number) => (labelled && has(ports[i].label) ? ports[i].label! : "");
  const portLineW = (i: number, withLabel: boolean) =>
    textWidth(portNum(i), 10, true) + (withLabel && portLabelOf(i) ? textWidth(portLabelOf(i), 8.5) + 4 : 0);
  const portLine = (i: number, y: number, withLabel: boolean) => {
    const numW = textWidth(portNum(i), 10, true);
    return text(right, y, portNum(i), { size: 10, mono: true, fill: C.dim, anchor: "end" }) +
      (withLabel && portLabelOf(i) ? text(right - numW - 4, y, portLabelOf(i), { size: 8.5, fill: C.faint, anchor: "end" }) : "");
  };
  const rightW = ports.length ? portLineW(0, true) + 6 : 0;
  const parts: string[] = [roundRect(b, C.cardInner, C.border, 8, planned, 1)];
  parts.push(icon([g.icon, ...services.map((s) => s.icon)], `guest "${g.id}"`, kind, b.x + 12, b.y + 14, GUEST_ICON, GUEST_COLOR[kind] ?? C.dim, g.name));
  const dns = dnsPill(g.ip);
  const pillW = dns ? pillWidth(dns) + 8 : 0;
  const nameMax = textW - rightW - 8 - pillW;
  parts.push(text(textX, b.y + 24, g.name, { size: 13, weight: 600, max: nameMax }));
  if (dns) {
    const nameW = Math.min(textWidth(g.name, 13, false, 600), nameMax);
    parts.push(pill(textX + nameW + 8, b.y + 13, dns, C.dns));
  }

  const sub = has(g.description) ? g.description
    : !multi && services.length === 1 && services[0].name !== g.name ? services[0].name : "";
  // The second port line shares the next text row; it drops its label if the
  // row's own text leaves too little room.
  const ip2W = has(g.ip) ? textWidth(g.ip, 11, true) : 0;
  const row2Room = textW - (sub ? Math.min(textWidth(sub, 11), textW) : ip2W) - 8;
  const line2Label = ports.length > 1 && portLineW(1, true) <= row2Room;
  const line2W = ports.length > 1 ? portLineW(1, line2Label) + 8 : 0;
  let cy = b.y + 39;
  if (sub) { parts.push(text(textX, cy, sub, { size: 11, fill: C.dim, max: textW - line2W })); cy += 15; }
  const addrY = sub ? cy : b.y + 44;
  const addr = addrLine(g.ip, hostRowH(g) ? null : g.hostname, textX, addrY, textW, 11);
  if (addr) parts.push(addr);
  if (hostRowH(g)) parts.push(text(textX, addrY + HOST_ROW, g.hostname!, { size: 11, mono: true, fill: C.host, max: textW }));

  if (ports.length) parts.push(portLine(0, b.y + 24, true));
  if (ports.length > 1) parts.push(portLine(1, sub ? b.y + 39 : addrY, line2Label));
  const vmid = g.vmid !== null && g.vmid !== undefined && String(g.vmid) !== "" ? `${kind === "vm" ? "VM" : "CT"} ${g.vmid}` : "";
  if (vmid && ports.length < 2) parts.push(text(right, b.y + (ports.length ? 38 : 24), vmid, { size: 10, mono: true, fill: C.faint, anchor: "end" }));

  if (multi) {
    let sy = b.y + GUEST_BASE_H + hostRowH(g);
    for (const s of services) {
      const sp = portsLabel(s.ports ?? []);
      const spW = sp ? textWidth(sp, 10, true) + 8 : 0;
      const row = icon([s.icon], `service "${s.name}" in "${g.id}"`, "other", textX, sy - 11, 13, C.dim, s.name) +
        text(textX + 20, sy, s.name, { size: 11, weight: 500, max: textW - 20 - spW }) +
        (sp ? text(right, sy, sp, { size: 10, mono: true, fill: C.dim, anchor: "end" }) : "");
      parts.push(dimmed(isPlanned(s), row));
      sy += SERVICE_ROW;
    }
  }
  return dimmed(planned, parts.join(""));
}

const GROUP_ORDER = ["lxc", "vm"];
const GROUP_TITLE: Record<string, string> = { lxc: "LXC containers", vm: "Virtual machines", other: "Other guests" };

// One panel per guest type: LXCs first, then VMs, then anything else in JSON order.
function guestGroups(d: Device): { kind: string; guests: Guest[] }[] {
  const all = d.guests ?? [];
  const rank = (k: string) => (GROUP_ORDER.includes(k) ? GROUP_ORDER.indexOf(k) : GROUP_ORDER.length);
  const kinds = [...new Set(all.map(guestKind))].sort((a, b) => rank(a) - rank(b));
  return kinds.map((kind) => ({ kind, guests: all.filter((g) => guestKind(g) === kind) }));
}

// Hardware tiles sit in the server card's header, right-aligned beside the
// model/IP block, in neutral colours so the guest panels below stay the focus.
const HW_W = 200, HW_TILE_H = 46, HW_GAP = 10, HW_LEFT_RESERVE = 420;

function hwGlyph(kind: string, x: number, y: number, s: number, color: string): string {
  const k = kind.toLowerCase();
  const body =
    /cpu|processor/.test(k)
      ? `<rect x="6" y="6" width="12" height="12" rx="1.5"/><rect x="9.5" y="9.5" width="5" height="5" rx="0.5"/><path d="M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3"/>`
      : /mem|ram/.test(k)
        ? `<rect x="2" y="7" width="20" height="9" rx="1"/><path d="M6 10v3M10 10v3M14 10v3M18 10v3M5 16v3M8 16v3M11 16v3M14 16v3M17 16v3"/>`
        : /ssd|hdd|nvme|disk|storage|drive/.test(k)
          ? `<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 15h18"/><circle cx="17.5" cy="17" r="0.6" fill="${color}"/>`
          : /nic|net|ethernet/.test(k)
            ? `<rect x="3" y="7" width="18" height="11" rx="1.5"/><path d="M8 18v-4h8v4M10 14v-2h4v2"/>`
            : `<circle cx="12" cy="12" r="8"/>`;
  return `<g transform="translate(${r1(x)} ${r1(y)}) scale(${r1((s / 24) * 100) / 100})" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
}

function hardwareTile(hw: Hardware, b: Box): string {
  const kind = has(hw.kind) ? hw.kind : "";
  const tx = b.x + 38, maxW = b.w - 46;
  const { x, y, w, h } = b;
  // Square left side with a straight accent along its full height; rounded right side.
  return `<path d="M${r1(x)} ${r1(y)} H${r1(x + w - rad(6))} Q${r1(x + w)} ${r1(y)} ${r1(x + w)} ${r1(y + rad(6))} V${r1(y + h - rad(6))} Q${r1(x + w)} ${r1(y + h)} ${r1(x + w - rad(6))} ${r1(y + h)} H${r1(x)} Z" fill="${C.cardInner}" stroke="${C.border}" stroke-width="1"/>` +
    `<rect x="${r1(x - 0.5)}" y="${r1(y - 0.5)}" width="2.5" height="${r1(h + 1)}" fill="${C.section}"/>` +
    hwGlyph(kind, b.x + 11, b.y + 14, 18, C.dim) +
    (kind ? text(tx, b.y + 15, kind.toUpperCase(), { size: 8.5, weight: 600, fill: C.section, spacing: 1, max: maxW }) : "") +
    text(tx, b.y + (kind ? 28 : 22), hw.name, { size: 12, weight: 600, max: maxW }) +
    (has(hw.detail) ? text(tx, b.y + (kind ? 40 : 36), hw.detail, { size: 9.5, fill: C.dim, max: maxW }) : "");
}

// Tile boxes for a server header: right-aligned rows that wrap when space runs out.
function hardwareLayout(hardware: Hardware[], x: number, top: number, w: number): { boxes: Box[]; h: number } {
  if (!hardware.length) return { boxes: [], h: 0 };
  const avail = w - 18 - HW_LEFT_RESERVE;
  const perRow = Math.max(1, Math.min(hardware.length, Math.floor((avail + HW_GAP) / (HW_W + HW_GAP))));
  const boxes = hardware.map((_, i) => {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, hardware.length - row * perRow);
    const col = i % perRow;
    const rowW = inRow * HW_W + (inRow - 1) * HW_GAP;
    return { x: x + w - 18 - rowW + col * (HW_W + HW_GAP), y: top + row * (HW_TILE_H + HW_GAP), w: HW_W, h: HW_TILE_H };
  });
  const rows = Math.ceil(hardware.length / perRow);
  return { boxes, h: rows * (HW_TILE_H + HW_GAP) - HW_GAP };
}

// Lays out a server card; returns height and a render function bound to that layout.
function layoutServer(d: Device, x: number, y: number, w: number) {
  const hardware = (d.hardware ?? []).filter((hw) => has(hw.name));
  const hwTop = y + TAB_H + 16;
  const hw = hardwareLayout(hardware, x, hwTop, w);
  const headerH = Math.max(
    TAB_H + Math.max(56, detailLines(d, 0, 0, HW_LEFT_RESERVE - 110).h + 8) + 22,
    hw.h ? hwTop - y + hw.h + 18 : 0,
  );
  const panelX = x + 18;
  const panelW = w - 36;
  const pad = 14;
  const innerW = panelW - pad * 2;
  const cols = Math.max(1, Math.floor((innerW + GUEST_GAP) / (GUEST_W_MIN + GUEST_GAP)));
  const cardW = (innerW - GUEST_GAP * (cols - 1)) / cols;

  const panels: { kind: string; box: Box; cards: { g: Guest; box: Box }[] }[] = [];
  let py = y + headerH;
  for (const grp of guestGroups(d)) {
    const cards: { g: Guest; box: Box }[] = [];
    let rowY = py + 34;
    for (let i = 0; i < grp.guests.length; i += cols) {
      const row = grp.guests.slice(i, i + cols);
      const rowH = Math.max(...row.map(guestHeight));
      row.forEach((g, j) => cards.push({ g, box: { x: panelX + pad + j * (cardW + GUEST_GAP), y: rowY, w: cardW, h: rowH } }));
      rowY += rowH + GUEST_GAP;
    }
    const box = { x: panelX, y: py, w: panelW, h: rowY - py + pad - GUEST_GAP };
    panels.push({ kind: grp.kind, box, cards });
    py = box.y + box.h + 14;
  }
  const h = (panels.length ? py - y + 4 : headerH);

  const render = () => {
    const planned = isPlanned(d);
    const tab = tabTitle(d);
    const color = roleColor(d);
    const box = { x, y, w, h };
    const out: string[] = [
      tabCard(box, tabWidth(d, w), color, planned, C.serverCard),
      tab.svg(x, y),
      icon([d.icon], `device "${d.id}"`, roleOf(d), x + 20, y + TAB_H + 18, 48, color, d.name),
      detailLines(d, x + 84, y + TAB_H + 32, (hardware.length ? HW_LEFT_RESERVE : w) - 110).svg,
      ...hardware.map((item, i) => hardwareTile(item, hw.boxes[i])),
    ];
    for (const p of panels) {
      const pc = GUEST_COLOR[p.kind] ?? C.dim;
      out.push(roundRect(p.box, tint(pc, 0.05), pc, 10, false, 1) .replace(`stroke="${pc}"`, `stroke="${pc}" stroke-opacity="0.75"`));
      out.push(sectionLabel(p.box.x + pad, p.box.y + 21, `${GROUP_TITLE[p.kind] ?? p.kind} · ${p.cards.length}`, pc));
      for (const c of p.cards) out.push(guestCard(c.g, c.box, planned));
    }
    return dimmed(planned, out.join(""));
  };
  return { h, render };
}

// ---------------------------------------------------------------- WiFi mesh

// Access points sit together in one "WiFi mesh" panel beside the switch: one
// compact tile each, with gaps wide enough for a wireless link and its label.
const MESH_PAD = 14, MESH_GAP = 32, MESH_TILE_MIN = 200, MESH_ICON = 30;
const MESH_VGAP = 50; // between the hub and its satellites, room for the links' labels
// Devices that share one panel in the switch's row, like the mesh: the
// access points ("WiFi mesh"), and a camera hub with its cameras ("cameras").
// Each group is drawn as a little tree when one unit is cabled in and has
// wireless links to the others.
const GROUPS: Record<string, { key: string; label: string; fill: () => string }> = {
  "access-point": { key: "mesh", label: "WiFi mesh", fill: () => C.meshCard },
  "camera-hub": { key: "cameras", label: "cameras", fill: () => C.meshCard },
  camera: { key: "cameras", label: "cameras", fill: () => C.meshCard },
};
const groupOf = (d: Device) => GROUPS[roleOf(d)];
const isAp = (d: Device) => groupOf(d) !== undefined;
const isRemote = (d: Device) => roleOf(d) === "remote";
// With a hub, the mesh is a little tree: the hub alone on top, its satellites
// in a row below it. Without one, all units share a row.
const meshCols = (aps: Device[]) => (meshOrder(aps).hub ? Math.max(1, aps.length - 1) : aps.length);
// Tiles are as wide as their name, model, IP and hostname need
// (MESH_TILE_MIN to 250px); beyond that a
// long model wraps onto a second line instead.
const meshTileW = (aps: Device[]) => Math.min(250, Math.max(MESH_TILE_MIN, ...aps.flatMap((d) => [
  12 + MESH_ICON + 9 + 12 + textWidth(d.name, 12, false, 600) + (dnsPill(d.ip) ? pillWidth(dnsPill(d.ip)!) + 6 : 0),
  12 + MESH_ICON + 9 + 12 + (has(d.model) ? textWidth(d.model, 10.5) : 0),
  24 + (has(d.ip) ? textWidth(d.ip, 11, true) : 0),
  24 + (has(d.hostname) ? textWidth(d.hostname, 11, true) : 0),
])));
// With a hub, the links' labels sit under the trunk, not between the tiles,
// so satellites can sit closer.
const meshGap = (aps: Device[]) => (meshOrder(aps).hub ? 18 : MESH_GAP);
const meshWidth = (aps: Device[]) => 2 * MESH_PAD + meshCols(aps) * meshTileW(aps) + (meshCols(aps) - 1) * meshGap(aps);

// The hub is the unit cabled to the rest of the network (the main Deco), if
// it has wireless links to the others; it goes on top with its satellites
// below, the rest alternating left and right of the middle. Without one,
// the units stay in JSON order in a single row.
function meshOrder(aps: Device[]): { order: Device[]; hub?: Device } {
  const ids = new Set(aps.map((d) => d.id));
  const meshed = (d: Device) => validLinks.some((l) => isWireless(l) && ids.has(l.from!) && ids.has(l.to!) && (l.from === d.id || l.to === d.id));
  const wired = (d: Device) => validLinks.some((l) => !isWireless(l) && (l.from === d.id ? !ids.has(l.to!) : l.to === d.id && !ids.has(l.from!)));
  const hub = aps.find((d) => wired(d) && meshed(d));
  if (!hub) return { order: aps };
  const out = [hub];
  aps.filter((d) => d !== hub).forEach((d, i) => (i % 2 === 0 ? out.unshift(d) : out.push(d)));
  return { order: out, hub };
}

// Word-wraps s into at most `lines` lines; the last one is cut short with "…".
function wrap(s: string, max: number, size: number, lines = 2, weight = 400): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of s.trim().split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (!cur || textWidth(next, size, false, weight) <= max) cur = next;
    else { out.push(cur); cur = word; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) out.splice(lines - 1, out.length, fit(out.slice(lines - 1).join(" "), max, size, false, weight));
  return out;
}

// One access point: icon, name (+ DNS pill) and model, then IP, hostname and
// the description (e.g. "Access point mode") as a small dim line. With h unset
// it only measures, so icon warnings aren't raised twice.
function meshTile(d: Device, x: number, y: number, w: number, h?: number): { svg: string; h: number } {
  const color = roleColor(d);
  const tx = x + 12 + MESH_ICON + 9, tw = x + w - 12 - tx, fw = w - 24;
  const dns = dnsPill(d.ip);
  const nameMax = tw - (dns ? pillWidth(dns) + 6 : 0);
  // A long name wraps onto a second line (then the model gets one line).
  const names = wrap(d.name, nameMax, 12, 2, 600);
  const model = has(d.model) ? wrap(d.model, tw, 10.5, names.length > 1 ? 1 : 2) : [];
  const nameY = y + [32, 25, 21][names.length + model.length - 1];
  const modelY = nameY + 14 * names.length;
  const last = names[names.length - 1];
  const parts: string[] = [
    ...names.map((line, i) => text(tx, nameY + i * 14, line, { size: 12, weight: 600, max: nameMax })),
    dns ? pill(tx + Math.min(textWidth(last, 12, false, 600), nameMax) + 6, nameY + 14 * (names.length - 1) - 11, dns, C.dns) : "",
    ...model.map((line, i) => text(tx, modelY + i * 13, line, { size: 10.5, fill: C.dim, max: tw })),
  ];
  const textEnd = model.length ? modelY + (model.length - 1) * 13 : nameY + 14 * (names.length - 1);
  let cy = Math.max(y + 12 + MESH_ICON + 18, textEnd + 18);
  if (has(d.ip)) { parts.push(text(x + 12, cy, d.ip, { size: 11, mono: true, fill: ipColor(d.ip), max: fw })); cy += 15; }
  if (has(d.hostname)) { parts.push(text(x + 12, cy, d.hostname, { size: 11, mono: true, fill: C.host, max: fw })); cy += 15; }
  if (has(d.description)) for (const line of wrap(d.description, fw, 10)) { parts.push(text(x + 12, cy + 1, line, { size: 10, fill: C.dim })); cy += 13; }
  const need = Math.max(12 + MESH_ICON + 12, cy - y - 1);
  if (h === undefined) return { svg: "", h: need };
  const planned = isPlanned(d);
  const svg = roundRect({ x, y, w, h }, C.cardInner, C.border, 8, planned, 1) +
    icon([d.icon], `device "${d.id}"`, roleOf(d), x + 12, y + 12, MESH_ICON, color, d.name) + parts.join("");
  return { svg: dimmed(planned, svg), h };
}

// Lays out the mesh panel at x/y; registers each tile's box for the links.
function layoutMesh(aps: Device[], x: number, y: number, w: number) {
  const { order, hub } = meshOrder(aps);
  const sats = order.filter((d) => d !== hub);
  const cols = meshCols(aps);
  const tileW = (w - 2 * MESH_PAD - (cols - 1) * meshGap(aps)) / cols;
  // Each row of tiles is as tall as its tallest tile.
  const rowH = (ds: Device[]) => Math.max(0, ...ds.map((d) => meshTile(d, 0, 0, tileW).h));
  const hubH = hub ? rowH([hub]) : 0, satH = rowH(sats);
  // Angled name tab like a device card ("Fritz!Box · router"): the product
  // line the units share, then the role, e.g. "TP-Link Deco · WiFi mesh".
  // The product line is the models' common leading words, less model numbers
  // ("TP-Link Deco X20" → "TP-Link Deco"); without one it's just "WiFi mesh".
  const models = aps.map((d) => (has(d.model) ? d.model.trim().split(/\s+/) : []));
  const common = models[0].filter((w, i) => models.every((m) => m.slice(0, i + 1).join(" ") === models[0].slice(0, i + 1).join(" ")));
  while (common.length && /\d/.test(common[common.length - 1])) common.pop();
  const label = groupOf(aps[0])!.label;
  const [name, sub] = common.length ? [common.join(" "), ` · ${label}`] : [label, ""];
  const nameW = textWidth(name, 15, false, 700);
  const tabW = Math.min(nameW + (sub ? textWidth(sub, 11) : 0) + 30, w - 30);
  // The hub (the unit the wireless links meet) is centred on top, its
  // satellites spread in a row below; without a hub, one row.
  const top = y + TAB_H + MESH_PAD;
  const satTop = hub ? top + hubH + MESH_VGAP : top;
  const satRowW = sats.length * tileW + (sats.length - 1) * meshGap(aps);
  const tiles = [
    ...(hub ? [{ d: hub, box: { x: x + (w - tileW) / 2, y: top, w: tileW, h: hubH, row: y } }] : []),
    ...sats.map((d, i) => ({ d, box: { x: x + (w - satRowW) / 2 + i * (tileW + meshGap(aps)), y: satTop, w: tileW, h: satH, row: y } })),
  ];
  for (const t of tiles) boxes.set(t.d.id, t.box);
  // Links into the top tiles come down through the panel's top edge: keep
  // them right of its name tab.
  for (const t of tiles) if (t.box.y === top) tabClear.set(t.box, x + tabW + 24);
  const fill = groupOf(aps[0])!.fill();
  // Outline in the access points' own (neutral) colour: red is kept for WAN and DNS.
  const stroke = roleColor(aps[0]);
  const render = (h: number) =>
    tabCard({ x, y, w, h }, tabW, stroke, false, fill).replace(`stroke="${stroke}"`, `stroke="${stroke}" stroke-opacity="0.6"`) +
    text(x + 14, y + 19, name, { size: 15, weight: 700 }) +
    (sub ? text(x + 14 + nameW, y + 19, sub, { size: 11, fill: C.dim }) : "") +
    tiles.map((t) => meshTile(t.d, t.box.x, t.box.y, t.box.w, t.box.h).svg).join("");
  return { h: satTop - y + (sats.length ? satH : hubH) + MESH_PAD, render, fill };
}

// ---------------------------------------------------------------- top panels

function networksPanel(x: number, y: number, w: number): { svg: string; h: number } {
  if (!netInfo.length) return { svg: "", h: 0 };
  const out: string[] = [text(x + 16, y + 28, "Networks", { size: 15, weight: 600 })];
  let ry = y + 42;
  for (const { net, color } of netInfo) {
    // Every row has the same shape: the name, with its one key fact right-
    // aligned (the CIDR, or "VPN"); then labelled lines, value right-aligned;
    // a free-form description last, dim. The DNS line names the nearest DNS
    // server: the first upstream (what actually resolves, e.g. Pi-hole),
    // else what DHCP hands out; just its IP.
    const head = has(net.cidr) ? net.cidr : has(net.type) ? net.type.toUpperCase() : "";
    const dnsIp = upstreamOf(net)[0] ?? dnsOf(net)[0] ?? "";
    const lines: { label: string; value: string; mono: boolean; fill: string }[] = [
      ...(has(net.domain) ? [{ label: "domain", value: net.domain, mono: true, fill: C.host }] : []),
      ...(dnsIp ? [{ label: "DNS", value: dnsIp, mono: true, fill: networkOf(dnsIp)?.color ?? C.host }] : []),
      ...(has(net.tunnel) ? [{ label: "tunnel", value: net.tunnel, mono: false, fill: C.text }] : []),
      ...routesOf(net).map((r, i) => ({ label: i ? "" : "routes", value: r, mono: true, fill: netInfo.find((n) => n.net.cidr?.trim() === r)?.color ?? C.host })),
      ...(has(net.gateway) && deviceById.has(net.gateway) ? [{ label: "server", value: deviceById.get(net.gateway)!.name, mono: false, fill: C.text }] : []),
    ];
    const desc = has(net.description) ? net.description : "";
    const rh = 32 + lines.length * 16 + (desc ? 16 : 0);
    out.push(roundRect({ x: x + 12, y: ry, w: w - 24, h: rh }, tint(color, 0.07), C.border, 6, false, 1));
    out.push(`<rect x="${x + 12}" y="${ry}" width="3" height="${rh}" rx="${rad(1.5)}" fill="${color}"/>`);
    out.push(text(x + 26, ry + 20, net.name, { size: 13, weight: 600, fill: color, max: w / 2 - 30 }));
    if (head) out.push(text(x + w - 24, ry + 20, head, { size: 12, mono: true, anchor: "end" }));
    lines.forEach((ln, i) => {
      const by = ry + 39 + i * 16;
      if (ln.label) out.push(text(x + 26, by, ln.label, { size: 10, fill: C.dim }));
      out.push(text(x + w - 24, by, ln.value, { size: ln.mono ? 10 : 10.5, mono: ln.mono, weight: ln.mono ? 400 : 500, fill: ln.fill, anchor: "end", max: w - 100 }));
    });
    if (desc) out.push(text(x + 26, ry + 39 + lines.length * 16, desc, { size: 10, fill: C.dim, max: w - 50 }));
    ry += rh + 8;
  }
  const h = ry - y + 6;
  return { svg: roundRect({ x, y, w, h }, C.card, C.border, 10) + out.join(""), h };
}

function legendPanel(x: number, y: number, w: number): { svg: string; h: number } {
  const rows: [string, string][] = [
    // One row per network that has a link on it, in that network's colour.
    ...netInfo.filter((n) => validLinks.some((l) => !isWanLink(l) && !isWireless(l) && !isVpnLink(l) && linkNet(l) === n))
      .map((n): [string, string] => [`<line x1="0" y1="0" x2="34" y2="0" stroke="${n.color}" stroke-width="2"/>`, `${n.net.name} link`]),
    ...(validLinks.some((l) => !isWanLink(l) && !isWireless(l) && !isVpnLink(l) && !linkNet(l)) ? [[`<line x1="0" y1="0" x2="34" y2="0" stroke="${C.lan}" stroke-width="2"/>`, "link"] as [string, string]] : []),
    [`<line x1="0" y1="0" x2="34" y2="0" stroke="${C.wan}" stroke-width="2"/>`, "WAN link"],
  ];
  const wireless = validLinks.find(isWireless);
  if (wireless) rows.push([`<line x1="1" y1="0" x2="34" y2="0" stroke="${linkColor(wireless)}" ${WIRELESS_DASH}/>`, "wireless link"]);
  const vpnLink = validLinks.find(isVpnLink);
  if (vpnLink) rows.push([tunnel("M1 0H33", linkColor(vpnLink)), "VPN tunnel"]);
  const dnsServer = devices.some((d) => dnsPill(d.ip) || (d.guests ?? []).some((gu) => dnsPill(gu.ip)));
  if (dnsServer) rows.push([`<g transform="translate(${(34 - pillWidth("DNS 1")) / 2} ${-PILL_H / 2})">${pill(0, 0, "DNS 1", C.dns)}</g>`, "DNS server (forwarding order)"]);
  // Port rows only when some device lists ports in that state.
  const portSym = (color: string, fill: string) => `<rect x="9" y="-8" width="16" height="14" rx="${rad(3)}" fill="${fill}" stroke="${color}" stroke-width="1.2"/>`;
  const allPorts = devices.flatMap((d) => (d.ports ?? []).map((p) => ({ d, p })));
  if (allPorts.some(({ d, p }) => !portUse.has(`${d.id}:${p.id}`) && p.status === "used")) rows.push([portSym(C.dim, tint(C.dim, 0.18)), "port in use, device not shown"]);
  if (allPorts.some(({ d, p }) => !portUse.has(`${d.id}:${p.id}`) && (p.mode ?? "").toLowerCase() !== "wan" && p.status === "free")) rows.push([portSym(C.faint, "none"), "free port"]);
  const out = [text(x + 16, y + 28, "Legend", { size: 15, weight: 600 })];
  rows.forEach(([sym, label], i) => {
    const ry = y + 56 + i * 24;
    out.push(`<g transform="translate(${x + 18} ${ry - 4})">${sym}</g>`);
    out.push(text(x + 66, ry, label, { size: 11, fill: C.dim }));
  });
  const h = 56 + rows.length * 24 - 4;
  return { svg: roundRect({ x, y, w, h }, C.card, C.border, 10) + out.join(""), h };
}

// ---------------------------------------------------------------- layout

const TIERS = ["internet", "router", "switch", "other"];
const tierOf = (d: Device) => {
  const r = roleOf(d);
  if (GROUPS[r]) return "switch"; // the mesh and camera panels share the switch's row
  if (r === "remote") return "router"; // VPN clients sit left of the router (see below)
  return r === "server" ? "server" : TIERS.includes(r) ? r : "other";
};

const body: string[] = [];
const boxes = new Map<string, Box>(); // device id -> box used for link anchors
const meshFill = new Map<number, string>(); // row y -> its mesh panel's fill
const tabClear = new Map<Box, number>(); // group tile -> least x a link may enter it at

const title = has(lab.meta?.title) ? lab.meta.title : "Homelab";
body.push(text(M, 66, title, { size: 34, weight: 700 }));

let y = 104;

// Row 1: networks (left), internet (centre), legend (right).
const nets = networksPanel(M, y, 320);
const leftH = nets.h;
const legend = legendPanel(W - M - 260, y, 260);
body.push(nets.svg, legend.svg);
// Clouds are drawn after the device tiers (below), once the port they plug
// into has a position, so each can sit centred above it.
const internet = devices.filter((d) => tierOf(d) === "internet");
const CLOUD_H = 130, CLOUD_HALF_W = 128;
const cloudTop = y;
y += Math.max(leftH, legend.h, internet.length ? CLOUD_H : 0);

// Device tiers: router, switch, other.
for (const tier of TIERS.slice(1)) {
  let tierDevices = devices.filter((d) => tierOf(d) === tier);
  if (!tierDevices.length) continue;
  // Remote (VPN client) cards don't take part in the row's layout: they sit
  // to the left of it, so the router stays centred under the internet.
  const side = tierDevices.some((d) => !isRemote(d)) ? tierDevices.filter(isRemote) : [];
  tierDevices = tierDevices.filter((d) => !side.includes(d));
  y += TIER_GAP;
  let gap = 40;
  // A row item is a device card, or the access points together as one mesh
  // panel, placed where the first of them comes in the JSON.
  const groupMembers = (d: Device) => tierDevices.filter((o) => groupOf(o)?.key === groupOf(d)!.key);
  let items = tierDevices.filter((d) => !isAp(d) || groupMembers(d)[0] === d).map((d) => (isAp(d) ? groupMembers(d) : [d]));
  // Order the row by the x of the port (or card) each item hangs from, so the
  // links from the tier above don't cross. JSON order unless every item has one.
  const upX = (devs: Device[]) => {
    const ids = new Set(devs.map((d) => d.id));
    for (const l of validLinks) {
      if (isVpnLink(l)) continue;
      const [mine, other, port] = ids.has(l.to!) ? [l.to!, l.from!, l.fromPort] : [l.from!, l.to!, l.toPort];
      const ob = boxes.get(other);
      if (!ids.has(mine) || ids.has(other) || !ob) continue;
      return (has(port) ? portAnchors.get(`${other}:${port}`)?.x : undefined) ?? ob.x + ob.w / 2;
    }
    return undefined;
  };
  const keys = items.map(upX);
  if (keys.every((k) => k !== undefined)) items = items.map((it, i) => ({ it, k: keys[i]! })).sort((a, b) => a.k - b.k).map((o) => o.it);
  const wanted = items.map((it) => (isAp(it[0]) ? meshWidth(it) : deviceCardWidth(it[0])));
  // Group panels (mesh, cameras) that sit next to each other are packed close.
  const GROUP_GAP = 40;
  const tight = (i: number) => isAp(items[i][0]) && isAp(items[i + 1][0]);
  const loose = items.slice(1).filter((_, i) => !tight(i)).length;
  const gapsW = () => items.slice(1).reduce((a, _, i) => a + (tight(i) ? GROUP_GAP : gap), 0);
  // Too wide: the gaps narrow first (down to 24px), then the group panels
  // give up room (their tiles wrap and clip well), down to 140px tiles; only
  // then is everything scaled.
  let over = wanted.reduce((a, b) => a + b, 0) + gapsW() - (W - 2 * M);
  if (over > 0 && loose) gap = Math.max(24, gap - over / loose);
  const room = W - 2 * M - gapsW();
  over = wanted.reduce((a, b) => a + b, 0) - room;
  items.forEach((it, i) => {
    if (over <= 0 || !isAp(it[0])) return;
    const shrunk = Math.max(wanted[i] - over, meshWidth(it) - meshCols(it) * (meshTileW(it) - 140));
    over -= wanted[i] - shrunk;
    wanted[i] = shrunk;
  });
  const fit = Math.min(1, room / wanted.reduce((a, b) => a + b, 0));
  const widths = wanted.map((w) => w * fit);
  const totalW = widths.reduce((a, b) => a + b, 0) + gapsW();
  // A row that starts with group panels and also has cards (the switch): the
  // panels go hard left, out of the way, and the cards are centred in the
  // room right of them, so the core network reads first. Otherwise the row
  // is centred.
  const lead = items.findIndex((it) => !isAp(it[0]));
  const packLeft = lead > 0;
  let x = packLeft ? M : (W - totalW) / 2;
  type Placed = { mesh: ReturnType<typeof layoutMesh> } | { d: Device; x: number; w: number };
  const placed = items.map((it, i): Placed => {
    if (packLeft && i === lead) {
      // Centred on the page when that clears the panels, else in the room left.
      const rest = widths.slice(i).reduce((a, b) => a + b, 0) + gap * (items.length - 1 - i);
      const centred = (W - rest) / 2;
      x = centred >= x - gap + 24 ? centred : x + Math.max(0, (W - M - x - rest) / 2);
    }
    const px = x;
    x += widths[i] + (i < items.length - 1 && tight(i) ? GROUP_GAP : gap);
    return isAp(it[0]) ? { mesh: layoutMesh(it, px, y, widths[i]) } : { d: it[0], x: px, w: widths[i] };
  });
  const h = Math.max(...placed.map((p) => ("mesh" in p ? p.mesh.h : measureDeviceCard(p.d, p.w))));
  for (const p of placed) {
    if ("mesh" in p) { body.push(p.mesh.render(p.mesh.h)); meshFill.set(y, p.mesh.fill); continue; }
    // Cards share the row's height, unless a taller mesh sets it: then they
    // keep their own and sit at the bottom of the row, so the link down to
    // the servers stays short; the cable from above runs beside the mesh.
    const cardsH = Math.max(...placed.filter((q) => !("mesh" in q)).map((q) => measureDeviceCard((q as { d: Device }).d, (q as { w: number }).w)));
    const b = { x: p.x, y: y + h - Math.min(h, cardsH), w: p.w, h: Math.min(h, cardsH) };
    boxes.set(p.d.id, { ...b, tab: tabWidth(p.d, b.w) });
    body.push(deviceCard(p.d, b));
  }
  let left = Math.min(...placed.map((p) => ("mesh" in p ? W : p.x)));
  for (const d of side) {
    const want = Math.max(tabTitle(d).width + 30, Math.min(360, 74 + detailsWidth(d) + 16));
    const w = Math.min(want, left - gap - M);
    if (w < 160) { warn(`device "${d.id}": no room left of the ${tier} row, not drawn`); continue; }
    const b = { x: left - gap - w, y, w, h: Math.max(h, measureDeviceCard(d, w)) };
    boxes.set(d.id, { ...b, tab: tabWidth(d, w) });
    body.push(deviceCard(d, b));
    left = b.x;
  }
  y += h;
}

// Internet clouds: centred over the port their single link plugs into, else
// spread around the middle; always kept clear of the networks and legend panels.
{
  const minX = M + 320 + 20 + CLOUD_HALF_W, maxX = W - M - 260 - 20 - CLOUD_HALF_W;
  internet.forEach((d, i) => {
    let cx = W / 2 + (i - (internet.length - 1) / 2) * 240;
    const own = validLinks.filter((l) => !isVpnLink(l) && (l.from === d.id || l.to === d.id));
    if (internet.length === 1 && own.length === 1) {
      const l = own[0];
      const [other, port] = l.from === d.id ? [l.to!, l.toPort] : [l.from!, l.fromPort];
      const anchor = has(port) ? portAnchors.get(`${other}:${port}`) : undefined;
      if (anchor) cx = Math.min(maxX, Math.max(minX, anchor.x));
    }
    const c = cloud(d, cx, cloudTop);
    body.push(c.svg);
    boxes.set(d.id, c.box);
  });
}

// Servers: one card each, side by side, sharing the full width.
const servers = devices.filter((d) => tierOf(d) === "server");
if (servers.length) {
  y += TIER_GAP;
  const gap = 24;
  // Each card is at most SERVER_MAX_W wide (a 4-wide LXC grid), and the row
  // is centred on the page, under the switch.
  const SERVER_MAX_W = 1300;
  const w = Math.min(SERVER_MAX_W, (W - 2 * M - gap * (servers.length - 1)) / servers.length);
  const x0 = (W - (w * servers.length + gap * (servers.length - 1))) / 2;
  const laid = servers.map((d, i) => ({ d, x: x0 + i * (w + gap), l: layoutServer(d, x0 + i * (w + gap), y, w) }));
  const h = Math.max(...laid.map((s) => s.l.h));
  for (const s of laid) {
    boxes.set(s.d.id, { x: s.x, y, w, h: s.l.h, tab: tabWidth(s.d, w) });
    body.push(s.l.render());
  }
  y += h;
}
const H = Math.ceil(y + 48);

// ---------------------------------------------------------------- links

// Guests attach to their server's card. Links always run downward from the
// higher card; anchors on a shared edge are spread out, ordered by the other end's x.
const anchorBox = (id: string) => boxes.get(id) ?? boxes.get(guestOwner.get(id)?.id ?? "");
interface Routed { l: Link; up: Box; down: Box; upId: string; downId: string }
const routed: Routed[] = [];
// Wireless links between tiles on the same row (the mesh) run sideways instead.
const sideways: { l: Link; a: Box; b: Box }[] = [];
const tunnels: { l: Link; a: Box; b: Box }[] = []; // VPN links, drawn last
for (const l of validLinks) {
  const a = anchorBox(l.from!), b = anchorBox(l.to!);
  if (!a || !b) continue;
  if (a === b) { warn(`link ${l.from} → ${l.to}: both ends are drawn in the same card, skipped`); continue; }
  if (isWireless(l) && a.row !== undefined && a.row === b.row) { sideways.push({ l, a, b }); continue; }
  if (isVpnLink(l)) { tunnels.push({ l, a, b }); continue; }
  const [up, down, upId, downId] = a.y <= b.y ? [a, b, l.from!, l.to!] : [b, a, l.to!, l.from!];
  routed.push({ l, up, down, upId, downId });
}
const cx = (b: Box) => b.x + b.w / 2;
// Y of a card's top outline at x: on the tab, its slanted edge, or the body below it.
function topAt(b: Box, x: number): number {
  if (b.tab === undefined) return b.y;
  const t = (x - (b.x + b.tab - 10)) / 20; // 0..1 across the tab's slanted edge
  return b.y + TAB_H * Math.min(1, Math.max(0, t));
}
function spread(key: (r: Routed) => Box, other: (r: Routed) => Box): Map<Routed, number> {
  const groups = new Map<Box, Routed[]>();
  for (const r of routed) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
  const out = new Map<Routed, number>();
  for (const [box, rs] of groups) {
    rs.sort((p, q) => cx(other(p)) - cx(other(q)));
    rs.forEach((r, i) => out.set(r, cx(box) + (i - (rs.length - 1) / 2) * 26));
  }
  return out;
}
const upX = spread((r) => r.up, (r) => r.down);
const downX = spread((r) => r.down, (r) => r.up);
// The port (if any) a link plugs into at its upper / lower end.
const portAt = (r: Routed, end: "up" | "down") => {
  const id = end === "up" ? r.upId : r.downId;
  const port = id === r.l.from ? r.l.fromPort : r.l.toPort;
  return has(port) ? portAnchors.get(`${id}:${port}`) : undefined;
};

// Links that skip a tier detour through a lane left of the cards in between.
const allBoxes = [...boxes.values()];
let lanes = 0;

// A box end with no port of its own lines up with the port at the other end
// when it can, so the link drops straight instead of bending.
const linksOn = (box: Box, side: "up" | "down") => routed.filter((q) => (side === "up" ? q.up : q.down) === box).length;
const spans = (b: Box, x: number) => x >= b.x + 12 && x <= b.x + b.w - 12;

function ends(r: Routed) {
  const upPort = portAt(r, "up"), downPort = portAt(r, "down");
  let x1 = upPort?.x ?? upX.get(r)!, x2 = downPort?.x ?? downX.get(r)!;
  if (!upPort && downPort && linksOn(r.up, "up") === 1 && spans(r.up, x2)) x1 = x2;
  if (!downPort && upPort && linksOn(r.down, "down") === 1 && spans(r.down, x1)) x2 = x1;
  const clear = tabClear.get(r.down);
  if (!downPort && clear !== undefined && x2 < clear) x2 = Math.max(x2, Math.min(clear, r.down.x + r.down.w - 14));
  return { upPort, downPort, x1, x2 };
}
// Links that leave one card and bend the same way into the same row get
// their own horizontal runs, so they don't merge: the one leaving nearest
// the side they head for runs highest, so none cross.
const runOffset = new Map<Routed, number>();
{
  const groups = new Map<string, { r: Routed; x1: number }[]>();
  for (const r of routed) {
    const { x1, x2 } = ends(r);
    if (x1 === x2) continue;
    const k = `${r.upId}|${r.down.row ?? r.down.y}|${x2 < x1 ? "left" : "right"}`;
    groups.set(k, [...(groups.get(k) ?? []), { r, x1 }]);
  }
  for (const [k, g] of groups) {
    g.sort((a, b) => (k.endsWith("left") ? a.x1 - b.x1 : b.x1 - a.x1));
    g.forEach(({ r }, i) => runOffset.set(r, (i - (g.length - 1) / 2) * 12));
  }
}

const linkSvg: string[] = [];
const portSvg: string[] = [];
for (const r of routed) {
  const planned = isPlanned(r.l);
  const wan = isWanLink(r.l);
  const color = linkColor(r.l);
  const { upPort, downPort, x1, x2 } = ends(r);
  const y1 = upPort?.bottom ?? r.up.y + r.up.h;
  const y2 = downPort?.top ?? topAt(r.down, x2);
  const ym = r1((r.down.row ?? r.down.y) - TIER_GAP / 2 + (runOffset.get(r) ?? 0));
  // Mesh tiles (boxes with a row) belong to their row, so they never sit "between".
  const between = allBoxes.filter((b) => b.row === undefined && b.y >= r.up.y + r.up.h && b.y + b.h <= r.down.y);
  let d: string;
  if (between.length) {
    const i = lanes++;
    const lane = r1(Math.min(...between.map((b) => b.x)) - 24 - 14 * i);
    d = `M${r1(x1)} ${r1(y1)} V${r1(r.up.y + r.up.h + TIER_GAP / 2 - 12 + 7 * i)} H${lane} V${r1(ym - 6 + 7 * i)} H${r1(x2)} V${r1(y2)}`;
  } else {
    d = x1 === x2 ? `M${r1(x1)} ${r1(y1)} V${r1(y2)}` : `M${r1(x1)} ${r1(y1)} V${ym} H${r1(x2)} V${r1(y2)}`;
  }
  const wireless = isWireless(r.l);
  const style = wireless ? WIRELESS_DASH : `stroke-width="2"${planned ? ` stroke-dasharray="5 5"` : ""}`;
  linkSvg.push(`<path d="${d}" fill="none" stroke="${color}" ${style}${planned ? ` opacity="0.5"` : ""}/>`);
  for (const [px, py, port] of [[x1, y1, upPort], [x2, y2, downPort]] as const) {
    if (port || wireless) continue; // the port glyph is the connector; radio has none
    portSvg.push(`<rect x="${r1(px - 5)}" y="${r1(py - 3)}" width="10" height="6" rx="${rad(1.5)}" fill="${C.bg}" stroke="${color}" stroke-width="1.2"${planned ? ` opacity="0.5"` : ""}/>`);
  }
  const guest = guestOwner.get(r.downId)?.guests?.find((g) => g.id === r.downId);
  // Cable and speed are only shown on the WAN link; LAN links stay unlabelled
  // unless they have a label of their own.
  const label = [r.l.label, ...(wan ? [r.l.cable, r.l.speed] : []), guest ? `→ ${guest.name}` : null].filter(has).join(" · ");
  if (label) linkSvg.push(text(x2 + 9, ym + 22, label, { size: 10, mono: true, fill: wan ? C.wan : C.dim }));
}

// Wireless links inside a mesh card.
// Hub → satellite links branch down like the rest of the diagram: one trunk
// out of the hub's bottom, across, and down into each satellite's top, with
// the label under the crossing.
for (const { l, a, b } of sideways) {
  const color = linkColor(l);
  const planned = isPlanned(l);
  const label = [l.label, l.cable, l.speed].filter(has).join(" · ");
  const draw = (d: string) => linkSvg.push(`<path d="${d}" fill="none" stroke="${color}" ${WIRELESS_DASH}${planned ? ` opacity="0.5"` : ""}/>`);
  if (a.y !== b.y) {
    const [up, down] = a.y < b.y ? [a, b] : [b, a];
    const x1 = cx(up), x2 = cx(down); // one trunk out of the hub, branching to each satellite
    const ym = r1((up.y + up.h + down.y) / 2 - 6);
    draw(x1 === x2 ? `M${r1(x1)} ${r1(up.y + up.h)} V${r1(down.y)}` : `M${r1(x1)} ${r1(up.y + up.h)} V${ym} H${r1(x2)} V${r1(down.y)}`);
    if (label) linkSvg.push(x1 === x2
      ? text(x2 + 8, ym + 15, label, { size: 10, mono: true, fill: C.dim })
      : text((x1 + x2) / 2, ym + 15, label, { size: 10, mono: true, fill: C.dim, anchor: "middle" }));
    continue;
  }
  // Units side by side (no hub): straight across the gap between neighbours,
  // label under it; tiles further apart are joined under the row.
  const [L, R] = a.x < b.x ? [a, b] : [b, a];
  const nextTo = !allBoxes.some((o) => o.row === L.row && o.y === L.y && o.x > L.x && o.x < R.x);
  if (nextTo) {
    const yl = r1(L.y + 32);
    draw(`M${r1(L.x + L.w)} ${yl} H${r1(R.x)}`);
    if (label) linkSvg.push(text((L.x + L.w + R.x) / 2, yl + 15, label, { size: 10, mono: true, fill: C.dim, anchor: "middle" }));
  } else {
    const yb = r1(L.y + L.h + 7);
    draw(`M${r1(cx(L))} ${r1(L.y + L.h)} V${yb} H${r1(cx(R))} V${r1(R.y + R.h)}`);
    if (label) linkSvg.push(portLabel((cx(L) + cx(R)) / 2, yb + 3.5, label, { size: 10, mono: true, fill: C.dim }, meshFill.get(L.row!) ?? LABEL_BG));
  }
}

// VPN tunnels: the VPN's traffic reaches its gateway over the internet, so
// the tunnel leaves the cloud's flat bottom just left of the WAN fibre and
// runs down into the gateway. Linked from a remote-clients card instead of
// the cloud, it first climbs from that card, across the gap above the router
// row, into the cloud's underside. Without a cloud, it runs straight across
// between the two cards. No labels: the legend and the Networks row say what
// it is and what it routes.
for (const { l, a, b } of tunnels) {
  const vpn = linkVpn(l);
  const color = linkColor(l);
  const extra = isPlanned(l) ? ` opacity="0.5"` : "";
  const [gw, rem] = vpn && l.from === vpn.net.gateway ? [a, b] : [b, a];
  const gwId = gw === a ? l.from! : l.to!;
  const plug = (x: number, y: number) =>
    `<rect x="${r1(x - 5)}" y="${r1(y - 3)}" width="10" height="6" rx="${rad(1.5)}" fill="${C.bg}" stroke="${color}" stroke-width="1.2"${extra}/>`;
  const cloudBox = internet.map((d) => boxes.get(d.id)).find(Boolean);
  const fromCloud = rem === cloudBox;
  if (cloudBox && (fromCloud || (rem.y > cloudBox.y + cloudBox.h && cx(rem) < cloudBox.x + CLOUD_HALF_W))) {
    const ccx = cloudBox.x + CLOUD_HALF_W, bottom = cloudBox.y + cloudBox.h;
    const wan = validLinks.find((w) => isWanLink(w) && [w.from, w.to].includes(gwId));
    const wanPort = wan ? (wan.from === gwId ? wan.fromPort : wan.toPort) : undefined;
    const fibreX = (has(wanPort) ? portAnchors.get(`${gwId}:${wanPort}`)?.x : undefined) ?? ccx;
    const xb = r1(Math.max(ccx - 60, Math.min(ccx + 80, fibreX) - 26));
    const yb2 = topAt(gw, xb);
    linkSvg.push(tunnel(`M${xb} ${r1(bottom)} V${r1(yb2)}`, color, extra));
    portSvg.push(plug(xb, yb2));
    if (!fromCloud) {
      const xa = r1(cx(rem)), xin = r1(xb - 40);
      const ym = r1(Math.min(rem.y, gw.y) - TIER_GAP / 2);
      const ya1 = topAt(rem, xa);
      linkSvg.push(tunnel(`M${xa} ${r1(ya1)} V${ym} H${xin} V${r1(bottom)}`, color, extra));
      portSvg.push(plug(xa, ya1));
    }
    continue;
  }
  // No cloud to pass through: straight across between the cards.
  const [L, R] = a.x < b.x ? [a, b] : [b, a];
  const yl = r1(Math.max(L.y, R.y) + TAB_H + Math.min(L.h, R.h) / 2 - TAB_H / 2);
  linkSvg.push(tunnel(`M${r1(L.x + L.w)} ${yl} H${r1(R.x)}`, color, extra));
}

// ---------------------------------------------------------------- output

// The "updated" stamp is kept in its own group so a change can be detected
// by comparing everything else.
const render = (updated: Opt<string>) => [
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
  `<title>${esc(title)}</title>`,
  `<defs><pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="11" cy="11" r="0.9" fill="${C.dot}"/></pattern>${iconDefs.join("")}</defs>`,
  `<rect width="${W}" height="${H}" fill="${C.bg}"/><rect width="${W}" height="${H}" fill="url(#dots)"/>`,
  `<g id="nodes">${body.join("")}</g>`,
  `<g id="links">${linkSvg.join("")}</g>`,
  `<g id="port-labels">${portLabels.join("")}</g>`,
  `<g id="ports">${portSvg.join("")}</g>`,
  `<g id="updated">${has(updated) ? text(W - M, 66, `updated ${updated}`, { size: 12, mono: true, fill: C.dim, anchor: "end" }) : ""}</g>`,
  `</svg>`,
].join("\n") + "\n";

// ---------------------------------------------------------------- history
// If the diagram changed (ignoring the stamp), keep the old one in history/
// as a PNG, stamp meta.updated in homelab.json with the current time, then
// write. Next to the SVG sits a high-res PNG named after the stamp
// (homelab_<stamp>.png); when the diagram changes it moves into history/.
// An unchanged diagram leaves every file alone, so reruns are identical.

const OUT_DIR = dirname(OUTPUT);
const HISTORY_DIR = join(OUT_DIR, "history");
const OUT_BASE = basename(OUTPUT, ".svg");
const PNG_DENSITY = 288; // 3× the SVG's pixel size
const stripStamp = (s: string) => s.replace(/<g id="updated">.*?<\/g>\n/, "");
const pad = (n: number) => String(n).padStart(2, "0");
const now = new Date();
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
const slug = (u: Opt<string>) => (has(u) ? u.trim().replace(/[ :]+/g, (m) => (m.includes(" ") ? "_" : "")) : "undated");
const pngFor = (u: Opt<string>) => join(OUT_DIR, `${OUT_BASE}_${slug(u)}.png`);
const isOutPng = (f: string) => f.startsWith(`${OUT_BASE}_`) && f.endsWith(".png");

// Renders an SVG file to a PNG with
// ImageMagick, without date chunks so the bytes depend only on the image.
function toPng(svgFile: string, png: string): boolean {
  try {
    execFileSync("magick", ["-density", String(PNG_DENSITY), svgFile, "-strip", "-define", "png:exclude-chunks=date,time", png], { stdio: ["ignore", "ignore", "pipe"] });
    return true;
  } catch (e) {
    warn(`couldn't render ${relative(OUT_DIR, png)} (is ImageMagick's magick installed?): ${String((e as Error).message).split("\n")[0]}`);
    return false;
  }
}

let updated = lab.meta?.updated;
const prev = existsSync(OUTPUT) ? readFileSync(OUTPUT, "utf8") : null;
let svg = render(updated);
if (prev === null || stripStamp(prev) !== stripStamp(svg)) {
  if (prev !== null) {
    mkdirSync(HISTORY_DIR, { recursive: true });
    const base = `${OUT_BASE}_${slug(updated)}`;
    const taken = (b: string) => existsSync(join(HISTORY_DIR, `${b}.png`)) || existsSync(join(HISTORY_DIR, `${b}.svg`));
    let name = base;
    for (let i = 2; taken(name); i++) name = `${base}-${i}`;
    const file = join(HISTORY_DIR, `${name}.png`);
    // Reuse the PNG already rendered for the old diagram; otherwise render it now.
    const oldPng = pngFor(updated);
    const kept = existsSync(oldPng) ? (renameSync(oldPng, file), true) : toPng(OUTPUT, file);
    if (kept) console.log(`✓ diagram changed: previous version kept as ${relative(OUT_DIR, file)}`);
  }
  const raw = readFileSync(INPUT, "utf8");
  const re = /("updated"\s*:\s*)("[^"]*"|null)/;
  if (re.test(raw)) {
    writeFileSync(INPUT, raw.replace(re, `$1"${stamp}"`));
    updated = stamp;
    svg = render(updated);
  } else {
    warn(`meta.updated is missing, so the diagram can't be stamped; add "updated": "" to meta`);
  }
}
const unchanged = svg === prev;
if (!unchanged) writeFileSync(OUTPUT, svg);

// Exactly one PNG beside the SVG: the current one. Render it if the SVG changed
// or it's missing; drop stale ones (e.g. from a hand edit to meta.updated).
const png = pngFor(updated);
const pngFresh = unchanged && existsSync(png);
for (const f of readdirSync(OUT_DIR)) if (isOutPng(f) && join(OUT_DIR, f) !== png) unlinkSync(join(OUT_DIR, f));
const pngWritten = !pngFresh && toPng(OUTPUT, png);

if (warnings.length) {
  console.log(`⚠ ${warnings.length} issue(s) in ${INPUT}:`);
  for (const w of warnings) console.log(`  - ${w}`);
} else {
  console.log("✓ all links and IPs resolve to a device and network");
}
console.log(unchanged ? `✓ ${OUTPUT} unchanged` : `✓ wrote ${OUTPUT} (${W}×${H}), stamped ${updated}`);
if (pngWritten) console.log(`✓ wrote ${png} (${Math.round((W * PNG_DENSITY) / 96)}×${Math.round((H * PNG_DENSITY) / 96)})`);
else if (pngFresh) console.log(`✓ ${png} unchanged`);
