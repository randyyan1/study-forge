param(
  [int]$MaxChunkBytes = 220000,
  [int]$MaxTotalBytes = 0
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$outDir = Join-Path $root 'code-txt'
$filesDir = Join-Path $outDir 'files'
$chunksDir = Join-Path $outDir 'chunks'
$bundlePath = Join-Path $outDir 'studyforge-full-code.txt'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$sha256 = [System.Security.Cryptography.SHA256]::Create()

$includeExt = @('.html', '.js', '.mjs', '.ts', '.css', '.json', '.webmanifest', '.gs', '.sh', '.yml', '.yaml', '.md', '.ps1', '.command', '.bat', '.service', '.timer', '.path', '.example', '.plist')
$includeNames = @('Caddyfile', '.gitignore')

if (Test-Path $filesDir) { Remove-Item $filesDir -Recurse -Force }
if (Test-Path $chunksDir) { Remove-Item $chunksDir -Recurse -Force }
New-Item -ItemType Directory -Path $filesDir -Force | Out-Null
New-Item -ItemType Directory -Path $chunksDir -Force | Out-Null

$allFiles = Get-ChildItem -Path $root -Recurse -File | Where-Object {
  $rel = $_.FullName.Substring($root.Length + 1).Replace('\', '/')
  if ($rel -match '^(\.git|node_modules|desktop/node_modules|desktop/dist|code-txt|models|icons)/') { return $false }
  if ($rel -eq 'desktop/package-lock.json' -or $_.Name -eq 'studyforge-bundle.txt') { return $false }
  if ($_.Extension -in @('.png', '.jpg', '.jpeg', '.ico', '.icns', '.glb', '.gltf', '.svg', '.woff2')) { return $false }
  return ($includeExt -contains $_.Extension.ToLowerInvariant()) -or ($includeNames -contains $_.Name)
} | Sort-Object { $_.FullName.Substring($root.Length + 1).Replace('\', '/') }

$exportedCount = 0
$omitted = New-Object System.Collections.Generic.List[string]
$records = New-Object System.Collections.Generic.List[object]

$sb = New-Object System.Text.StringBuilder
$manifest = New-Object System.Text.StringBuilder
$idx = 0

foreach ($f in $allFiles) {
  $idx++
  $relWin = $f.FullName.Substring($root.Length + 1)
  $relPosix = $relWin.Replace('\', '/')
  $rawBytes = [System.IO.File]::ReadAllBytes($f.FullName)
  $hash12 = ([BitConverter]::ToString($sha256.ComputeHash($rawBytes)).Replace('-', '').ToLowerInvariant()).Substring(0, 12)
  $content = [System.Text.Encoding]::UTF8.GetString($rawBytes).TrimEnd("`r", "`n")
  $block = "===== BEGIN $relPosix ($($rawBytes.Length)B, sha256:$hash12) =====`n$content`n===== END $relPosix =====`n`n"
  $blockBytes = $utf8NoBom.GetByteCount($block)

  $records.Add([PSCustomObject]@{
    Index = $idx
    RelWin = $relWin
    RelPosix = $relPosix
    Bytes = $rawBytes.Length
    Hash12 = $hash12
    Content = $content
    Block = $block
    BlockBytes = $blockBytes
  })

  [void]$manifest.AppendLine("# [$idx] $relPosix ($($rawBytes.Length) bytes, sha256:$hash12)")

  $destFile = Join-Path $filesDir ($relWin + '.txt')
  $destParent = Split-Path -Parent $destFile
  if (-not (Test-Path $destParent)) { New-Item -ItemType Directory -Path $destParent -Force | Out-Null }
  [System.IO.File]::WriteAllText($destFile, $content, $utf8NoBom)
}

$header = "# Study Forge Full Code Bundle (.txt)`n# Exported: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz')`n# File count: $($records.Count)`n$($manifest.ToString())`n"
[void]$sb.Append($header)
$runningBytes = $utf8NoBom.GetByteCount($header)

foreach ($rec in $records) {
  if ($MaxTotalBytes -gt 0 -and ($runningBytes + $rec.BlockBytes + 160) -gt $MaxTotalBytes) {
    $omitted.Add($rec.RelPosix)
    continue
  }
  [void]$sb.Append($rec.Block)
  $runningBytes += $rec.BlockBytes
  $exportedCount++
}

$completeFlag = if ($omitted.Count -eq 0) { 'TRUE' } else { 'FALSE' }
if ($omitted.Count -gt 0) {
  [void]$sb.AppendLine("# Omitted complete files due to MaxTotalBytes ($MaxTotalBytes): $($omitted -join ', ')")
}
[void]$sb.AppendLine("===== END OF BUNDLE | EXPORTED_FILES=$exportedCount/$($records.Count) | COMPLETE=$completeFlag =====")
[System.IO.File]::WriteAllText($bundlePath, $sb.ToString(), $utf8NoBom)

# Write size-bounded multi-part chunks containing COMPLETE FILES ONLY (zero mid-line splits)
$chunks = New-Object System.Collections.Generic.List[object]
$curChunk = New-Object System.Collections.Generic.List[object]
$curBytes = 0
foreach ($rec in $records) {
  if ($curChunk.Count -gt 0 -and ($curBytes + $rec.BlockBytes) -gt $MaxChunkBytes) {
    $chunks.Add($curChunk)
    $curChunk = New-Object System.Collections.Generic.List[object]
    $curBytes = 0
  }
  $curChunk.Add($rec)
  $curBytes += $rec.BlockBytes
}
if ($curChunk.Count -gt 0) { $chunks.Add($curChunk) }

$totalChunks = $chunks.Count
for ($ci = 0; $ci -lt $totalChunks; $ci++) {
  $csb = New-Object System.Text.StringBuilder
  $cNum = $ci + 1
  $items = $chunks[$ci]
  [void]$csb.AppendLine("# Study Forge Code Bundle — Chunk $cNum/$totalChunks (COMPLETE FILES ONLY)")
  [void]$csb.AppendLine("# Files in chunk: $($items.Count) | Total manifest files: $($records.Count)")
  foreach ($it in $items) {
    [void]$csb.AppendLine("#   - $($it.RelPosix) ($($it.Bytes)B)")
  }
  [void]$csb.AppendLine("")
  foreach ($it in $items) {
    [void]$csb.Append($it.Block)
  }
  [void]$csb.AppendLine("===== END OF CHUNK $cNum/$totalChunks (COMPLETE FILES ONLY | FILES=$($items.Count)) =====")
  $chunkName = "studyforge-part-$($cNum.ToString('00')).txt"
  [System.IO.File]::WriteAllText((Join-Path $chunksDir $chunkName), $csb.ToString(), $utf8NoBom)
}

Write-Host "EXPORTED_FILES=$exportedCount TOTAL_FILES=$($records.Count) OMITTED=$($omitted.Count) CHUNKS=$totalChunks BUNDLE_BYTES=$((Get-Item $bundlePath).Length)"
