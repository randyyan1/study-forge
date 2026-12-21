$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$port = 4173
$url = "http://127.0.0.1:$port/"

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

if (Test-PortOpen '127.0.0.1' $port) {
  Write-Host "StudyForge server is already running at $url"
  Open-StudyForgeBrowser $url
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

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
$listener.Start()
Write-Host "StudyForge v8 serving at $url"
Write-Host "Keep this window open while using StudyForge. Press Ctrl+C to stop."

Open-StudyForgeBrowser $url

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    try {
      $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if (-not $rel) { $rel = 'index.html' }
      $full = [System.IO.Path]::GetFullPath((Join-Path $root ($rel -replace '/', '\')))
      if (-not $full.StartsWith($root) -or -not (Test-Path $full -PathType Leaf)) {
        $ctx.Response.StatusCode = 404
        $ctx.Response.Close()
        continue
      }
      $ext = [System.IO.Path]::GetExtension($full).ToLower()
      $bytes = [System.IO.File]::ReadAllBytes($full)
      $ctx.Response.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
      $ctx.Response.AddHeader('Cache-Control', 'no-store')
      $ctx.Response.ContentLength64 = $bytes.Length
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      $ctx.Response.Close()
    } catch {
      try { $ctx.Response.StatusCode = 500; $ctx.Response.Close() } catch {}
    }
  }
} finally {
  try { $listener.Stop(); $listener.Close() } catch {}
}
