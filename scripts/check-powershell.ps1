# check-powershell.ps1: every ```powershell (or ```pwsh, ```ps1) block in the repo's Markdown must parse.
# It only parses; it runs nothing. check.sh step "powershell" calls it; CI runs it on Windows.
#   pwsh -NoProfile -File scripts/check-powershell.ps1
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$files = git ls-files -co --exclude-standard -- '*.md' | Where-Object { Test-Path -LiteralPath $_ }
$blocks = 0
$bad = 0
foreach ($file in $files) {
  $lines = Get-Content -LiteralPath $file
  $inBlock = $false
  $fence = ''
  $start = 0
  $code = @()
  for ($i = 0; $i -lt $lines.Count; $i++) {
    $line = $lines[$i]
    if (-not $inBlock) {
      if ($line -match '^\s*(```+|~~~+)\s*(powershell|pwsh|ps1)\s*$') {
        $inBlock = $true
        $fence = $Matches[1]
        $start = $i + 1
        $code = @()
      }
      continue
    }
    if ($line -match ('^\s*' + [regex]::Escape($fence) + '\s*$')) {
      $inBlock = $false
      $blocks++
      $tokens = $null
      $errors = $null
      [void][System.Management.Automation.Language.Parser]::ParseInput(($code -join "`n"), [ref]$tokens, [ref]$errors)
      foreach ($e in $errors) {
        $bad++
        $at = $start + $e.Extent.StartLineNumber
        Write-Host "FAIL: ${file}:${at}: $($e.Message)"
      }
      continue
    }
    $code += $line
  }
}
if ($bad -gt 0) {
  Write-Host "FAIL: $bad PowerShell parse errors in $blocks blocks (above)"
  exit 1
}
Write-Host "ok: $blocks PowerShell blocks parse"
