# Pushes the demonstration defect or its fix. The tests are never changed.
param([Parameter(Mandatory = $true)][ValidateSet('defect', 'fix')][string]$Change)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$file = Join-Path $root 'web/portal.mjs'
$good = "if (typeof input[field] !== 'string' || !input[field].trim())"
$bad = "if (field !== 'registration' && (typeof input[field] !== 'string' || !input[field].trim()))"
if ($Change -eq 'defect') { $from = $good; $to = $bad; $message = 'Demo: skip registration validation' }
else { $from = $bad; $to = $good; $message = 'Fix: restore registration validation' }
$text = [IO.File]::ReadAllText($file)
if (!$text.Contains($from)) { throw "The $Change is already in place." }
[IO.File]::WriteAllText($file, $text.Replace($from, $to))
& git -C $root commit -m $message -- web/portal.mjs
if ($LASTEXITCODE -ne 0) { throw 'The commit failed.' }
& git -C $root push origin main
if ($LASTEXITCODE -ne 0) { throw 'The push failed.' }
