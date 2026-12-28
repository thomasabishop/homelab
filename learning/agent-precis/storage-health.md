# Storage health (Linux)

_Précis by Claude, a starting point. There's no reading list for this topic yet; check anything that matters against the man pages and vendor docs._

The single most useful idea: **health monitoring tells you when to replace a drive; backups are what save the data**. A good part of drive failures arrive with no warning at all, so no amount of SMART checking replaces backups.

## How drives wear out

### HDDs

- **Bad sectors**: patches of the platter that can no longer hold data reliably. When the drive can't read a sector, it marks it **pending**. When that sector is next *written*, the drive tests it and, if it's bad, **reallocates** it to a spare. A few reallocated sectors that stay constant is tolerable; a **growing** count means the surface is degrading.
- **Mechanical wear**: bearings, the spindle motor, the head actuator. Often shows up as noise, slow spin-up, or read errors that come and go, then sudden death. "Click of death" = the heads failing to find their track.
- **Bit rot**: data silently changing on disk. Rare on modern drives (internal error correction catches most of it), but undetected when it happens, unless the filesystem checksums its data (ZFS, Btrfs).

### SSDs

- **NAND write endurance**: each flash cell survives a limited number of erase/write cycles. Vendors give it as **TBW** (terabytes written) or DWPD (drive writes per day over the warranty). A 250 GB consumer SSD is typically rated around 100–150 TBW. For a homelab, that's usually years, unless something (logs, a database, Proxmox's own cluster/HA services) writes constantly.
- **Wear levelling and spare blocks**: the controller spreads writes across all cells and keeps hidden spare blocks to swap in for worn ones. When the spares run out, the drive goes read-only or dies. This is what the SMART "wear level" / NVMe "available spare" figures track.
- **Charge loss when unpowered**: flash stores data as trapped charge, which slowly leaks. A worn SSD left in a drawer for a year (or less, if warm) can lose data. **SSDs are not archival storage.**

## SMART

**SMART** is the drive's own self-report: counters and test results kept by the firmware. Attribute IDs and names vary by vendor (SATA) but the ones that matter are:

- **5 Reallocated sectors**: rising = surface degrading.
- **197 Current pending sectors**: unreadable sectors waiting to be resolved. Non-zero is a warning sign.
- **198 Offline uncorrectable**: sectors the drive couldn't fix during its own scans.
- **199 UDMA CRC errors**: errors on the **cable**, not the disk. Reseat or replace the SATA cable.
- SSDs: a **wear leveling count / media wearout indicator / percent lifetime remaining**, and total host writes (compare with TBW).
- **NVMe** uses a standard log rather than vendor attributes: `critical_warning`, `available_spare` (vs its threshold), `percentage_used` (endurance used; can go past 100), `media_errors`, `unsafe_shutdowns`.

**How far to trust it**: a sharply rising reallocated or pending count really does predict failure, so act on it. But large fleet studies (Backblaze's are the best known) found that a sizeable share of failed drives (about a quarter, in their 2016 analysis) showed nothing in the key attributes beforehand. SMART says "PASSED" until a threshold is crossed, and those thresholds are generous. Read the raw values and watch for **change**, not just the overall verdict.

## Inspecting drives

- **`smartctl`** (smartmontools): `smartctl -a /dev/sda` for everything; `-H` for the verdict only. Works for NVMe too.
- **`nvme-cli`**: `nvme smart-log /dev/nvme0` for the NVMe health log directly.
- **Self-tests**: `smartctl -t short` (a couple of minutes: electronics and a quick read check) and `smartctl -t long` (reads the whole surface; hours on a big HDD). Results appear in `smartctl -a` under the self-test log. A long test is the right response to any suspicious attribute.
- **`badblocks`**: a userspace surface scan. `badblocks -sv` reads only (safe); `-n` is non-destructive read-write (slow, needs the disk unmounted); **`-w` writes test patterns over everything and destroys the data**. Useful for burning in a new or second-hand drive before trusting it, rarely needed otherwise.

## Monitoring

- **`smartd`** (part of smartmontools) runs as a daemon, watches attributes, runs scheduled self-tests and sends alerts (email by default). A typical `/etc/smartd.conf` line: `DEVICESCAN -a -o on -S on -s (S/../.././02|L/../../6/03) -m root` = monitor everything, short test daily at 02:00, long test Saturdays at 03:00, mail root. Mail only works if the host can send mail.
- **Proxmox** runs smartd itself, and shows each disk's SMART status and SSD **wearout** under *Node → Disks*. It forwards smartd's alerts through its own notification system, so configuring Proxmox notifications (email, Gotify, ntfy…) covers disk alerts too.

## Filesystem checks and repair

Drive health and filesystem health are separate: a perfect disk can hold a corrupted filesystem (after a power cut, a bug), and a failing disk can hold a clean one, for now.

- **`fsck` / `e2fsck`**: check and repair ext4's metadata. Run only on an **unmounted** filesystem (for the root filesystem: from a rescue system, or at boot). `e2fsck -f` forces a full check; `-n` checks without changing anything. It repairs *structure*; it can't recover the *contents* of damaged files.
- **Checksumming filesystems**: **ZFS** and **Btrfs** checksum every block, so they *detect* silent corruption (bit rot, a bad cable) on every read. With a redundant copy (a mirror or RAID-Z), they also **repair** it automatically. A **scrub** (`zpool scrub`, `btrfs scrub start`) reads everything and verifies checksums; run monthly. On a single disk without redundancy, they can tell you a file is damaged but not fix it.

## SSD maintenance

- **TRIM** tells the SSD which blocks the filesystem no longer uses, so it can erase them in advance and wear-level better. On most distributions, **`fstrim.timer`** runs weekly; `systemctl status fstrim.timer` shows whether it's on. Proxmox guests on thin storage need *discard* enabled on their virtual disks for TRIM to reach the hardware.
- **Secure erase**: overwriting an SSD with zeros doesn't reliably erase it (wear levelling keeps old copies in spare blocks). Use the drive's own erase: `hdparm --security-erase` for SATA (requires setting a temporary password and the drive not being "frozen"), and `nvme format --ses=1` (or `nvme sanitize`) for NVMe. Do it before selling or reusing a drive.

## Repair vs replace

What can genuinely be "repaired":

- **Pending sectors**: overwriting them forces the drive to either succeed (the sector was fine, count drops) or reallocate it. The data that was there is gone either way; restore that file from backup.
- **Filesystem damage**: `fsck`, or a scrub with redundancy.
- **CRC errors**: replace the cable.

When to replace:

- reallocated or pending counts **growing** between checks;
- a **long self-test failing**;
- any NVMe **critical warning**, or `available_spare` below its threshold;
- SSD wear near the end of its rated life (`percentage_used` approaching 100);
- unexplained I/O errors in `dmesg` for that disk.

Drives are cheap compared with the time to rebuild a host. When in doubt, replace and **restore from backup**, which is a reason to test restores now, before you need one.

## Then

No reading list for this topic yet. `man smartctl` and `man smartd.conf`, the Arch wiki pages on S.M.A.R.T. and Solid state drive, and Backblaze's drive-stats blog posts are the natural first sources.
