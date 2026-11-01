# ============================================
#  Local static server (built-in Windows PowerShell - no install needed)
#  Run via start.bat, or directly:
#      powershell -ExecutionPolicy Bypass -File server.ps1
#  Serves this folder at http://localhost:5173 and opens the browser.
# ============================================

$ErrorActionPreference = 'Stop'
$port = if ($env:APP_PORT) { [int]$env:APP_PORT } else { 5173 }
$root = $PSScriptRoot
$url  = "http://localhost:$port/"

$mime = @{
  '.html'='text/html; charset=utf-8'; '.css'='text/css; charset=utf-8';
  '.js'='application/javascript; charset=utf-8'; '.json'='application/json; charset=utf-8';
  '.png'='image/png'; '.jpg'='image/jpeg'; '.jpeg'='image/jpeg'; '.svg'='image/svg+xml';
  '.ico'='image/x-icon'; '.map'='application/json'; '.woff'='font/woff'; '.woff2'='font/woff2'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add($url)
try {
  $listener.Start()
} catch {
  Write-Host "Port $port is in use - server may already be running. Opening browser."
  if (-not $env:APP_NO_OPEN) { Start-Process $url }
  exit
}

Write-Host "============================================"
Write-Host "  Macro_with_frontend server running"
Write-Host "  $url"
Write-Host "  Close this window to stop."
Write-Host "============================================"
if (-not $env:APP_NO_OPEN) { Start-Process $url }

while ($listener.IsListening) {
  try {
    $ctx = $listener.GetContext()
    $rel = [System.Uri]::UnescapeDataString($ctx.Request.Url.LocalPath)
    if ($rel -eq '/') { $rel = '/index.html' }
    $file = Join-Path $root ($rel.TrimStart('/').Replace('/', '\'))
    $full = [System.IO.Path]::GetFullPath($file)

    if (($full.StartsWith($root)) -and (Test-Path $full -PathType Leaf)) {
      $bytes = [System.IO.File]::ReadAllBytes($full)
      $ext = [System.IO.Path]::GetExtension($full).ToLower()
      $ct = $mime[$ext]; if (-not $ct) { $ct = 'application/octet-stream' }
      $ctx.Response.ContentType = $ct
      $ctx.Response.Headers.Add('Cache-Control', 'no-store')
      $ctx.Response.ContentLength64 = $bytes.Length
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
      $b = [System.Text.Encoding]::UTF8.GetBytes('not found')
      $ctx.Response.OutputStream.Write($b, 0, $b.Length)
    }
    $ctx.Response.Close()
  } catch {
    # ignore per-request errors and keep serving
  }
}
