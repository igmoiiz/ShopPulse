#!/usr/bin/env bash
# Print one results/hardware.csv row for this Linux laptop (CLAUDE.md §10.1). Collect all three on PC-1:
#
#   for h in pc1 pc2 pc3; do ssh $h "bash ~/ShopPulse/cluster/hardware_info.sh $h"; done >> results/hardware.csv
#
# Columns: node,role,cpu,physical_cores,threads,ram_gb,data_disk,os,power_plan,recorded
set -euo pipefail
NODE=${1:-$(hostname)}
DATA_DIR=${DATA_DIR:-/data/shoppulse}

cpu=$(lscpu | sed -n 's/^Model name: *//p' | head -1)
physical=$(lscpu -p=Core,Socket | grep -v '^#' | sort -u | wc -l)   # distinct (core, socket) pairs
threads=$(nproc)
ram_gb=$(awk '/MemTotal/ {printf "%.1f", $2 / 1048576}' /proc/meminfo)
# The disk that holds the dataset: model name and whether it spins (ROTA 1 = HDD, 0 = SSD).
# findmnt may report "/dev/sda2[/subvol]" (btrfs) or a non-block source (live USB overlay),
# so strip any "[...]" and walk up to the parent disk; if that fails, use the first disk.
source=$(findmnt -no SOURCE -T "$DATA_DIR" | sed 's/\[.*//')
device=$(lsblk -snro NAME,TYPE "$source" 2>/dev/null | awk '$2 == "disk" {print $1; exit}' || true)
[ -n "$device" ] || device=$(lsblk -dnro NAME,TYPE | awk '$2 == "disk" {print $1; exit}')
disk=$(lsblk -dno MODEL,ROTA "/dev/$device" | awk '{rota = $NF; $NF = ""; print $0 (rota == 1 ? "HDD" : "SSD")}')
os=$(. /etc/os-release && echo "$PRETTY_NAME")
power=$(powerprofilesctl get 2>/dev/null || echo unknown)
role=$([ "$NODE" = pc1 ] && echo "master + driver + worker" || echo "worker")

# Commas inside a field would break the CSV, so they are replaced.
echo "$NODE,$role,${cpu//,/ },$physical,$threads,$ram_gb,${disk//,/ },${os//,/ },$power,$(date +%F)"
