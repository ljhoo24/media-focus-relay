$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
function Get-RelayHash([string]$Path) {
  $relayInputStream = [IO.File]::OpenRead($Path)
  $relayHashAlgorithm = [Security.Cryptography.SHA256]::Create()
  try { return [BitConverter]::ToString($relayHashAlgorithm.ComputeHash($relayInputStream)).Replace('-', '') }
  finally { $relayInputStream.Dispose(); $relayHashAlgorithm.Dispose() }
}
$relayRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$relayManifest = Get-Content -Encoding UTF8 -Raw -LiteralPath (Join-Path $relayRoot 'dist/manifest.json') | ConvertFrom-Json
$relayPackage = Get-Content -Encoding UTF8 -Raw -LiteralPath (Join-Path $relayRoot 'package.json') | ConvertFrom-Json
if ($relayManifest.version -ne $relayPackage.version) { throw 'Manifest and package version mismatch' }
$relayOutput = Join-Path $relayRoot 'releases'
New-Item -ItemType Directory -Path $relayOutput -Force | Out-Null
$relayZipName = "media-focus-relay-v$($relayManifest.version).zip"
$relayZipPath = Join-Path $relayOutput $relayZipName
$relayFiles = @('manifest.json', 'background.js', 'content.js', 'ui.js', 'popup.html', 'options.html', 'diagnostics.html', 'styles.css')
$relayActual = @(Get-ChildItem -LiteralPath (Join-Path $relayRoot 'dist') -File | Select-Object -ExpandProperty Name)
if (@(Compare-Object ($relayFiles | Sort-Object) ($relayActual | Sort-Object)).Count -ne 0) { throw 'Unexpected dist files; refusing to package' }
foreach ($relayRecord in (Get-Content -Encoding UTF8 -Raw -LiteralPath (Join-Path $relayRoot 'docs/BUILD_HASHES.json') | ConvertFrom-Json)) {
  if ((Get-RelayHash (Join-Path $relayRoot "dist/$($relayRecord.file)")) -ne $relayRecord.sha256) { throw "Stale build hash: $($relayRecord.file)" }
}
$relayEntries = @{}
foreach ($relayFile in $relayFiles) { $relayEntries[$relayFile] = Join-Path $relayRoot "dist/$relayFile" }
$relayEntries['INSTALL.md'] = Join-Path $relayRoot 'docs/INSTALL_RELEASE.md'
$relayEntries['KNOWN_LIMITATIONS.md'] = Join-Path $relayRoot 'docs/KNOWN_LIMITATIONS.md'
$relayEntries['BUILD_HASHES.json'] = Join-Path $relayRoot 'docs/BUILD_HASHES.json'
$relayStream = [IO.File]::Open($relayZipPath, [IO.FileMode]::CreateNew)
$relayArchive = New-Object IO.Compression.ZipArchive($relayStream, [IO.Compression.ZipArchiveMode]::Create, $false)
try {
  foreach ($relayName in ($relayEntries.Keys | Sort-Object)) {
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($relayArchive, $relayEntries[$relayName], $relayName, [IO.Compression.CompressionLevel]::Optimal) | Out-Null
  }
} finally { $relayArchive.Dispose(); $relayStream.Dispose() }
$relayArchive = [IO.Compression.ZipFile]::OpenRead($relayZipPath)
try {
  if ($relayArchive.Entries.Count -ne $relayEntries.Count) { throw 'ZIP entry count mismatch' }
  foreach ($relayEntry in $relayArchive.Entries) {
    $relayExpected = Get-RelayHash $relayEntries[$relayEntry.FullName]
    $relayInput = $relayEntry.Open()
    $relayHasher = [Security.Cryptography.SHA256]::Create()
    try { $relayFound = [BitConverter]::ToString($relayHasher.ComputeHash($relayInput)).Replace('-', '') }
    finally { $relayInput.Dispose(); $relayHasher.Dispose() }
    if ($relayExpected -ne $relayFound) { throw "ZIP content mismatch: $($relayEntry.FullName)" }
  }
} finally { $relayArchive.Dispose() }
$relayHash = (Get-RelayHash $relayZipPath).ToLowerInvariant()
[IO.File]::WriteAllText("$relayZipPath.sha256", "$relayHash  $relayZipName`n", (New-Object Text.UTF8Encoding($false)))
Write-Output "Verified $($relayEntries.Count) ZIP entries against original bytes: $relayZipPath"
Write-Output "SHA256: $relayHash"
