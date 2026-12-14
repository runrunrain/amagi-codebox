[CmdletBinding()]
param([switch]$Offline)
$ErrorActionPreference = 'Stop'
$flags = @()
if ($Offline) { $flags += '--offline' }
& node (Join-Path $PSScriptRoot 'android-release.mjs') @flags
if ($LASTEXITCODE) { throw 'Android build or verification failed.' }
