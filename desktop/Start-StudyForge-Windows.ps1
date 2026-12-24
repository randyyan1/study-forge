param(
  [switch]$Lan,
  [int]$Port = 4173
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$rootFull = [System.IO.Path]::GetFullPath($root).TrimEnd('\', '/')
$rootPrefix = $rootFull + [System.IO.Path]::DirectorySeparatorChar
$localUrl = "http://127.0.0.1:$Port/"

function Get-LanIPv4 {
  try {
    $ip = Get-NetIPAddress -AddressFamily IPv4 |
      Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' -and $_.InterfaceAlias -notlike '*Loopback*' -and $_.PrefixOrigin -ne 'WellKnown' } |
      Sort-Object InterfaceMetric |
      Select-Object -First 1 -ExpandProperty IPAddress
    return $ip
  } catch {
    return $null
  }
}

function Test-PortOpen([string]$hostName, [int]$p) {
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $iar = $client.BeginConnect($hostName, $p, $null, $null)
    if ($iar.AsyncWaitHandle.WaitOne(250, $false)) {
      $client.EndConnect($iar)
      return $true
    }
    return $false
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Test-StudyForgeHealth([int]$p) {
  try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$p/manifest.webmanifest" -UseBasicParsing -TimeoutSec 2
    if ($resp.StatusCode -ne 200) { return $false }
    $body = if ($resp.Content -is [byte[]]) { [System.Text.Encoding]::UTF8.GetString($resp.Content) } else { [string]$resp.Content }
    return ($body -match 'Study\s?Forge')
  } catch {
    return $false
  }
}

function Test-StudyForgeCloud([int]$p) {
  try {
    $resp = Invoke-WebRequest -Uri "http://127.0.0.1:$p/sf-cloud?mode=status" -UseBasicParsing -TimeoutSec 2
    if ($resp.StatusCode -ne 200) { return $false }
    $body = if ($resp.Content -is [byte[]]) { [System.Text.Encoding]::UTF8.GetString($resp.Content) } else { [string]$resp.Content }
    return ($body -match '"mode"\s*:\s*"status"')
  } catch {
    return $false
  }
}

function Open-StudyForgeBrowser([string]$targetUrl) {
  $chromePaths = @(
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe",
    "$env:LocalAppData\Google\Chrome\Application\chrome.exe"
  )
  foreach ($cp in $chromePaths) {
    if ($cp -and (Test-Path $cp)) {
      Start-Process $cp -ArgumentList "--app=$targetUrl"
      return
    }
  }
  Start-Process $targetUrl
}

$lanIp = Get-LanIPv4
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (Test-PortOpen '127.0.0.1' $Port) {
  if (Test-StudyForgeHealth $Port) {
    if ($nodeCmd -and -not (Test-StudyForgeCloud $Port)) {
      Write-Error "StudyForge is running on port $Port without /sf-cloud. Stop that server and re-run this launcher so cloud sync can start."
      exit 1
    }
    Write-Host "StudyForge server is already running and healthy at $localUrl"
    if ($Lan -and $lanIp) { Write-Host "LAN hint: http://${lanIp}:$Port/ (only reachable if existing server was started with -Lan)" }
    Open-StudyForgeBrowser $localUrl
    exit 0
  } else {
    Write-Error "Port $Port is already occupied by another process (not StudyForge). Stop it or re-run with -Port <other>."
    exit 1
  }
}

if ($nodeCmd) {
  $serve = Join-Path $PSScriptRoot 'sf-serve.mjs'
  $env:SF_PORT = [string]$Port
  $env:SF_HOST = if ($Lan) { '0.0.0.0' } else { '127.0.0.1' }
  Write-Host "StudyForge v9 serving with local cloud:"
  Write-Host "  Local: $localUrl"
  if ($Lan -and $lanIp) {
    Write-Host "  LAN (-Lan enabled, same Wi-Fi): http://${lanIp}:$Port/"
  } else {
    Write-Host "  Mode: Loopback-only (pass -Lan explicitly for same-Wi-Fi iPad access)."
  }
  Write-Host "Keep this window open while using StudyForge. Press Ctrl+C to stop."
  $proc = Start-Process -FilePath $nodeCmd.Source -ArgumentList $serve -WorkingDirectory $rootFull -PassThru -NoNewWindow
  $ready = $false
  for ($i = 0; $i -lt 20; $i++) {
    if (Test-StudyForgeHealth $Port -and (Test-StudyForgeCloud $Port)) { $ready = $true; break }
    Start-Sleep -Milliseconds 250
  }
  if (-not $ready) {
    try { if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force } } catch {}
    Write-Error "StudyForge cloud server failed to respond on $localUrl"
    exit 1
  }
  Open-StudyForgeBrowser $localUrl
  try {
    Wait-Process -Id $proc.Id
  } finally {
    try { if ($proc -and -not $proc.HasExited) { Stop-Process -Id $proc.Id -Force } } catch {}
  }
  exit 0
}

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.js' = 'application/javascript; charset=utf-8'
  '.css' = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.svg' = 'image/svg+xml'
  '.png' = 'image/png'
  '.jpg' = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.ico' = 'image/x-icon'
  '.icns' = 'image/icns'
  '.woff2' = 'font/woff2'
  '.glb' = 'model/gltf-binary'
  '.gltf' = 'model/gltf+json'
}

$csp = (Get-Content -Raw (Join-Path $PSScriptRoot 'csp-policy.json') | ConvertFrom-Json).csp

$bindAddr = if ($Lan) { [System.Net.IPAddress]::Any } else { [System.Net.IPAddress]::Loopback }
$listener = New-Object System.Net.Sockets.TcpListener($bindAddr, $Port)
$listener.Start()

Write-Host "StudyForge v9 serving:"
Write-Host "  Local: $localUrl"
if ($Lan -and $lanIp) {
  Write-Host "  LAN (-Lan enabled, same Wi-Fi): http://${lanIp}:$Port/"
  Write-Host "  Security note: No wildcard CORS header is sent; stop when finished."
} else {
  Write-Host "  Mode: Loopback-only (pass -Lan explicitly for same-Wi-Fi iPad access)."
}
Write-Host "Keep this window open while using StudyForge. Press Ctrl+C to stop."

Open-StudyForgeBrowser $localUrl

$ascii = [System.Text.Encoding]::ASCII
try {
  while ($true) {
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 3000
      $client.SendTimeout = 5000
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, $ascii, $false, 4096, $true)
      $reqLine = $reader.ReadLine()
      if (-not $reqLine) { $client.Close(); continue }
      while ($true) {
        $hline = $reader.ReadLine()
        if ([string]::IsNullOrEmpty($hline)) { break }
      }
      $parts = $reqLine -split ' '
      $method = if ($parts.Length -ge 1) { $parts[0] } else { 'GET' }
      $rawPath = if ($parts.Length -ge 2) { $parts[1] } else { '/' }
      $pathOnly = ($rawPath -split '\?')[0]
      $rel = [Uri]::UnescapeDataString($pathOnly).TrimStart('/')
      if (-not $rel) { $rel = 'index.html' }
      $full = [System.IO.Path]::GetFullPath((Join-Path $rootFull ($rel -replace '/', '\')))

      if (-not $full.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $full -PathType Leaf)) {
        $statusLine = if (-not $full.StartsWith($rootPrefix, [System.StringComparison]::OrdinalIgnoreCase)) { '403 Forbidden' } else { '404 Not Found' }
        $body = $ascii.GetBytes($statusLine)
        $hdr = $ascii.GetBytes("HTTP/1.1 $statusLine`r`nContent-Type: text/plain`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n")
        $stream.Write($hdr, 0, $hdr.Length)
        if ($method -ne 'HEAD') { $stream.Write($body, 0, $body.Length) }
        $client.Close()
        continue
      }

      $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
      $ctype = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
      $bytes = [System.IO.File]::ReadAllBytes($full)
      $extraCsp = if ($ext -eq '.html') { "Content-Security-Policy: $csp`r`n" } else { '' }
      $hdrText = "HTTP/1.1 200 OK`r`nContent-Type: $ctype`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nX-Content-Type-Options: nosniff`r`nX-Frame-Options: SAMEORIGIN`r`nReferrer-Policy: no-referrer`r`n$extraCsp" + "Connection: close`r`n`r`n"
      $hdr = $ascii.GetBytes($hdrText)
      $stream.Write($hdr, 0, $hdr.Length)
      if ($method -ne 'HEAD') { $stream.Write($bytes, 0, $bytes.Length) }
      $stream.Flush()
    } catch {
      try {
        $err = $ascii.GetBytes("HTTP/1.1 500 Internal Server Error`r`nContent-Length: 0`r`nConnection: close`r`n`r`n")
        $client.GetStream().Write($err, 0, $err.Length)
      } catch {}
    } finally {
      try { $client.Close() } catch {}
    }
  }
} finally {
  try { $listener.Stop() } catch {}
}
