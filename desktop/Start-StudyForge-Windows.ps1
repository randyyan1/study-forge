$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$port = 4173
$localUrl = "http://127.0.0.1:$port/"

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
if (Test-PortOpen '127.0.0.1' $port) {
  Write-Host "StudyForge server is already running at $localUrl"
  if ($lanIp) { Write-Host "iPad (same Wi-Fi): http://${lanIp}:$port/" }
  Open-StudyForgeBrowser $localUrl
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
  '.ico' = 'image/x-icon'
  '.icns' = 'image/icns'
  '.woff2' = 'font/woff2'
}

$listener = $null
$boundAll = $false
try {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Any, $port)
  $listener.Start()
  $boundAll = $true
} catch {
  $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $port)
  $listener.Start()
}

Write-Host "StudyForge v8 serving:"
Write-Host "  Laptop: $localUrl"
if ($boundAll -and $lanIp) {
  Write-Host "  iPad (same Wi-Fi): http://${lanIp}:$port/"
} else {
  Write-Host "  Note: Bound to localhost only (run or check firewall for LAN iPad access)."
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
      # Drain remaining request headers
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
      $full = [System.IO.Path]::GetFullPath((Join-Path $root ($rel -replace '/', '\')))

      if (-not $full.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $full -PathType Leaf)) {
        $body = $ascii.GetBytes('Not Found')
        $hdr = $ascii.GetBytes("HTTP/1.1 404 Not Found`r`nContent-Type: text/plain`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n")
        $stream.Write($hdr, 0, $hdr.Length)
        if ($method -ne 'HEAD') { $stream.Write($body, 0, $body.Length) }
        $client.Close()
        continue
      }

      $ext = [System.IO.Path]::GetExtension($full).ToLower()
      $ctype = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
      $bytes = [System.IO.File]::ReadAllBytes($full)
      $hdrText = "HTTP/1.1 200 OK`r`nContent-Type: $ctype`r`nContent-Length: $($bytes.Length)`r`nCache-Control: no-store`r`nAccess-Control-Allow-Origin: *`r`nConnection: close`r`n`r`n"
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
