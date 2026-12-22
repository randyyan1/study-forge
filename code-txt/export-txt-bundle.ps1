$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$outDir = Join-Path $root 'code-txt'
$filesDir = Join-Path $outDir 'files'
$bundlePath = Join-Path $outDir 'studyforge-full-code.txt'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$includeExt = @('.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.gs', '.sh', '.yml', '.yaml', '.md', '.ps1', '.command', '.bat', '.service', '.timer', '.example', '.plist')
$includeNames = @('Caddyfile', '.gitignore')

if (Test-Path $filesDir) { Remove-Item $filesDir -Recurse -Force }
New-Item -ItemType Directory -Path $filesDir -Force | Out-Null

$allFiles = Get-ChildItem -Path $root -Recurse -File | Where-Object {
  $rel = $_.FullName.Substring($root.Length + 1).Replace('\', '/')
  if ($rel -match '^(\.git|node_modules|desktop/node_modules|desktop/dist|code-txt|models|icons)/') { return $false }
  if ($rel -eq 'desktop/package-lock.json' -or $_.Name -eq 'studyforge-bundle.txt') { return $false }
  if ($_.Extension -in @('.png', '.jpg', '.jpeg', '.ico', '.icns', '.glb', '.gltf', '.svg', '.woff2')) { return $false }
  return ($includeExt -contains $_.Extension.ToLowerInvariant()) -or ($includeNames -contains $_.Name)
} | Sort-Object { $_.FullName.Substring($root.Length + 1).Replace('\', '/') }

$sb = New-Object System.Text.StringBuilder
[void]$sb.AppendLine("# Study Forge Full Code Bundle (.txt)")
[void]$sb.AppendLine("# Exported: $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss zzz')")
[void]$sb.AppendLine("# File count: $($allFiles.Count)")
[void]$sb.AppendLine("")

foreach ($f in $allFiles) {
  $relWin = $f.FullName.Substring($root.Length + 1)
  $relPosix = $relWin.Replace('\', '/')
  $content = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)

  [void]$sb.AppendLine("===== $relPosix =====")
  [void]$sb.AppendLine($content.TrimEnd("`r", "`n"))
  [void]$sb.AppendLine("")
  [void]$sb.AppendLine("")

  $destFile = Join-Path $filesDir ($relWin + '.txt')
  $destParent = Split-Path -Parent $destFile
  if (-not (Test-Path $destParent)) { New-Item -ItemType Directory -Path $destParent -Force | Out-Null }
  [System.IO.File]::WriteAllText($destFile, $content, $utf8NoBom)
}

[System.IO.File]::WriteAllText($bundlePath, $sb.ToString(), $utf8NoBom)
Write-Host "EXPORTED_FILES=$($allFiles.Count) BUNDLE_BYTES=$((Get-Item $bundlePath).Length)"
