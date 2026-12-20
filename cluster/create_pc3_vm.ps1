# Create the pc3 worker as one Hyper-V VM on the Windows 10 PC (Hyper-V enabled, PC restarted).
# Windows 10 cannot expose WSL2 on the LAN (mirrored networking needs Windows 11), so a bridged VM is used.
# It is the only VM on this PC, so every cluster node still has its own physical machine.
#
# Needs two files made beforehand:
#   pc3.vhdx       Ubuntu 24.04 cloud image converted with qemu-img and resized to 60 GB
#   pc3-seed.iso   cloud-init settings (cluster/pc3_user_data.yaml): host name, user, ssh key, packages
#
# Run in PowerShell as Administrator:
#   powershell -ExecutionPolicy Bypass -File cluster\create_pc3_vm.ps1
$ErrorActionPreference = "Stop"

$Name   = "pc3"
$Switch = "ShopPulseLAN"
$Disk   = "E:\VMs\pc3.vhdx"        # E: is an SSD
$Seed   = "E:\VMs\pc3-seed.iso"

foreach ($file in $Disk, $Seed) { if (-not (Test-Path $file)) { throw "File not found: $file" } }
if (Get-VM | Where-Object Name -eq $Name) { throw "A VM named $Name already exists" }

# An external switch puts the VM on the router like a real computer (the network drops for a few seconds).
if (-not (Get-VMSwitch | Where-Object Name -eq $Switch)) {
  New-VMSwitch -Name $Switch -NetAdapterName "Ethernet" -AllowManagementOS $true | Out-Null
}

New-VM -Name $Name -Generation 2 -MemoryStartupBytes 8GB -SwitchName $Switch -VHDPath $Disk | Out-Null
Set-VMProcessor -VMName $Name -Count 8                        # 8 threads = the 4 physical cores of this PC, like pc1
Set-VMMemory -VMName $Name -DynamicMemoryEnabled $false
Set-VMFirmware -VMName $Name -SecureBootTemplate MicrosoftUEFICertificateAuthority   # lets Ubuntu boot
Add-VMDvdDrive -VMName $Name -Path $Seed                      # read once by cloud-init on the first boot
Set-VMFirmware -VMName $Name -FirstBootDevice (Get-VMHardDiskDrive -VMName $Name)
Start-VM -Name $Name
"VM $Name started. The first boot installs packages and takes several minutes."
