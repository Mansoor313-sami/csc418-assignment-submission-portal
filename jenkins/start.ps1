# Starts Jenkins, the webhook relay and the tunnel, then points the GitHub
# webhook at the new tunnel address. Run it again whenever the tunnel restarts.
param([string]$Repository = 'Mansoor313-sami/csc418-assignment-submission-portal')
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$envFile = Join-Path $PSScriptRoot '.env'
$composeFile = Join-Path $PSScriptRoot 'compose.yaml'
$job = 'http://localhost:8082/job/csc418-assignment-portal'

function New-Secret {
  $bytes = New-Object byte[] 24
  $random = [Security.Cryptography.RandomNumberGenerator]::Create()
  $random.GetBytes($bytes)
  $random.Dispose()
  return -join ($bytes | ForEach-Object { $_.ToString('x2') })
}

& docker info --format '{{.ServerVersion}}' | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Docker is not running. Start Docker Desktop and run this again.' }

if (!(Test-Path -LiteralPath $envFile)) {
  Write-Host 'Docker Hub is only needed for the image registry bonus. Press Enter to skip it.'
  $hubUser = (Read-Host 'Docker Hub username').Trim()
  $hubToken = ''
  if ($hubUser) {
    $secure = Read-Host 'Docker Hub access token (Read & Write)' -AsSecureString
    $hubToken = (New-Object Net.NetworkCredential('', $secure)).Password.Trim()
  }
  $lines = @("JENKINS_ADMIN_PASSWORD=$(New-Secret)", "WEBHOOK_SECRET=$(New-Secret)", "DOCKERHUB_USER=$hubUser", "DOCKERHUB_TOKEN=$hubToken")
  [IO.File]::WriteAllText($envFile, ($lines -join "`n") + "`n")
  Write-Host 'Created jenkins/.env. It is ignored by Git.'
}
$settings = @{}
foreach ($line in Get-Content -LiteralPath $envFile) { if ($line -match '^([A-Z_]+)=(.*)$') { $settings[$Matches[1]] = $Matches[2] } }

Write-Host 'Starting Jenkins. The first run downloads images and plugins and takes several minutes.'
& docker compose -f $composeFile up -d --build
if ($LASTEXITCODE -ne 0) { throw 'Docker Compose could not start Jenkins.' }

$auth = @{ Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes('admin:' + $settings.JENKINS_ADMIN_PASSWORD)) }
$ready = $false
for ($i = 0; $i -lt 100 -and !$ready; $i++) {
  try { Invoke-RestMethod "$job/api/json" -Headers $auth -TimeoutSec 10 | Out-Null; $ready = $true } catch { Start-Sleep -Seconds 3 }
}
if (!$ready) { throw "Jenkins did not start. Check: docker compose -f $composeFile logs jenkins" }
Write-Host 'Jenkins is ready at http://localhost:8082 (user admin, password in jenkins/.env).'

# cloudflared prints its address to stderr. cmd.exe merges it as plain text.
$tunnel = $null
for ($i = 0; $i -lt 40 -and !$tunnel; $i++) {
  $started = & docker compose -f $composeFile ps -q tunnel
  $since = & docker inspect -f '{{.State.StartedAt}}' $started
  $log = (& cmd.exe /c "docker logs --since $since $started 2>&1") -join "`n"
  $found = [regex]::Matches($log, 'https://[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com')
  if ($found.Count) { $tunnel = $found[$found.Count - 1].Value } else { Start-Sleep -Seconds 2 }
}
if (!$tunnel) { throw 'The tunnel did not give an address. Run this script again.' }

# Uses the GitHub sign-in already stored by Git on this computer.
$token = $null
foreach ($line in ("protocol=https`nhost=github.com`n`n" | git credential fill)) { if ($line.StartsWith('password=')) { $token = $line.Substring(9) } }
if (!$token) { throw 'Sign in to GitHub with Git first.' }
$github = @{ Authorization = "Bearer $token"; Accept = 'application/vnd.github+json'; 'User-Agent' = 'csc418-portal' }
$api = "https://api.github.com/repos/$Repository/hooks"
$config = @{ url = "$tunnel/github-webhook/"; content_type = 'json'; secret = $settings.WEBHOOK_SECRET; insecure_ssl = '0' }
$hook = Invoke-RestMethod $api -Headers $github | ForEach-Object { $_ } | Where-Object { $_.config.url -like '*/github-webhook/' } | Select-Object -First 1
if ($hook) {
  Invoke-RestMethod "$api/$($hook.id)" -Method Patch -Headers $github -ContentType 'application/json' -Body (@{ active = $true; events = @('push'); config = $config } | ConvertTo-Json) | Out-Null
} else {
  Invoke-RestMethod $api -Method Post -Headers $github -ContentType 'application/json' -Body (@{ name = 'web'; active = $true; events = @('push'); config = $config } | ConvertTo-Json) | Out-Null
}
Write-Host "GitHub webhook now points to $tunnel/github-webhook/"

# Jenkins learns which repository a pipeline uses from its first build. After
# that one build, pushes start every build.
$info = Invoke-RestMethod "$job/api/json" -Headers $auth
if (!$info.lastBuild) {
  $crumb = Invoke-RestMethod 'http://localhost:8082/crumbIssuer/api/json' -Headers $auth -SessionVariable web
  $post = $auth.Clone(); $post[$crumb.crumbRequestField] = $crumb.crumb
  Invoke-WebRequest "$job/build" -Method Post -Headers $post -WebSession $web -UseBasicParsing | Out-Null
  Write-Host 'Started build 1 to register the repository with Jenkins.'
}
Write-Host "Job: $job"
