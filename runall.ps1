<#
  Job Application Tracker - one-command deploy for Windows (PowerShell).

    .\runall.ps1            build + start every service in Docker and wait until healthy
    .\runall.ps1 status     health of every service
    .\runall.ps1 logs [svc] follow logs (api, worker, web, nlp, db, redis)
    .\runall.ps1 restart    rebuild + restart
    .\runall.ps1 down       stop (data kept)
    .\runall.ps1 reset      stop and DELETE all data volumes
    .\runall.ps1 test       API + NLP tests (needs Node and Python locally)

  If scripts are blocked:  powershell -ExecutionPolicy Bypass -File .\runall.ps1
  Or just double-click runall.cmd
#>
param([string]$Command = "up", [string]$Service = "")
$ErrorActionPreference = "Continue"
Set-Location $PSScriptRoot

function Info($m) { Write-Host "> $m" -ForegroundColor Cyan }
function Ok($m)   { Write-Host "  OK  $m" -ForegroundColor Green }
function Warn($m) { Write-Host "  !   $m" -ForegroundColor Yellow }
function Die($m)  { Write-Host "ERROR: $m" -ForegroundColor Red; exit 1 }

function Need-Docker {
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Die "Docker Desktop is not installed: https://docs.docker.com/desktop/install/windows-install/" }
  docker info *> $null; if ($LASTEXITCODE -ne 0) { Die "Docker Desktop is not running. Start it and retry." }
  docker compose version *> $null; if ($LASTEXITCODE -ne 0) { Die "Docker Compose v2 not found." }
}

function Ensure-Env {
  if (-not (Test-Path .env)) {
    $secret = -join ((1..48) | ForEach-Object { '{0:x}' -f (Get-Random -Maximum 16) })
    (Get-Content .env.example) -replace '^JWT_SECRET=.*', "JWT_SECRET=$secret" | Set-Content .env -Encoding ascii
    Ok "created .env with a random JWT_SECRET"
  }
}

function Dc { docker compose -f infra/docker-compose.yml --env-file .env -p jobtracker @args; if ($LASTEXITCODE -ne 0) { Die "docker compose $args failed" } }

function Wait-Http($name, $url, $timeout = 180) {
  Write-Host ("  {0,-8} " -f $name) -NoNewline
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($true) {
    try { Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 3 | Out-Null; break } catch {}
    if ($sw.Elapsed.TotalSeconds -gt $timeout) { Write-Host "timeout (.\runall.ps1 logs $name)" -ForegroundColor Red; return $false }
    Write-Host "." -NoNewline; Start-Sleep 2
  }
  Write-Host " up  $url" -ForegroundColor Green; return $true
}

function Wait-Healthy($svc, $timeout = 120) {
  Write-Host ("  {0,-8} " -f $svc) -NoNewline
  $sw = [Diagnostics.Stopwatch]::StartNew()
  while ($true) {
    $id = docker compose -f infra/docker-compose.yml --env-file .env -p jobtracker ps -q $svc
    $state = if ($id) { docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $id } else { "starting" }
    if ($state -eq "healthy" -or $state -eq "running") { break }
    if ($sw.Elapsed.TotalSeconds -gt $timeout) { Write-Host $state -ForegroundColor Red; return $false }
    Write-Host "." -NoNewline; Start-Sleep 2
  }
  Write-Host " $state" -ForegroundColor Green; return $true
}

function Summary {
  Write-Host ""
  Write-Host "All pipelines are up." -ForegroundColor Green
  Write-Host "  Web app        http://localhost:3000   (demo: demo@jobtracker.dev / demo1234)"
  Write-Host "  API            http://localhost:3001/health"
  Write-Host "  NLP service    http://localhost:8000/docs"
  Write-Host "  Postgres       localhost:5432   Redis localhost:6379"
}

function Up {
  Need-Docker; Ensure-Env
  Info "Building images (first run takes a few minutes)..."
  Dc build
  Info "Starting infrastructure: postgres, redis"
  Dc up -d db redis
  foreach ($s in "db", "redis") { if (-not (Wait-Healthy $s)) { Die "$s failed to start" } }
  Info "Starting services: nlp -> api (schema sync + seed) -> worker -> web"
  Dc up -d nlp api worker web
  if (-not (Wait-Http nlp "http://localhost:8000/health" 120)) { Die "NLP failed" }
  if (-not (Wait-Http api "http://localhost:3001/health" 240)) { Dc logs --tail 40 api; Die "API failed" }
  if (-not (Wait-Healthy worker 60)) { Dc logs --tail 40 worker; Die "worker failed" }
  if (-not (Wait-Http web "http://localhost:3000/login" 240)) { Dc logs --tail 40 web; Die "Web failed" }
  Summary
}

switch ($Command) {
  { $_ -in "up", "start", "deploy" } { Up }
  "status" {
    Need-Docker; Ensure-Env; Dc ps
    foreach ($p in @(@("nlp", "http://localhost:8000/health"), @("api", "http://localhost:3001/health"), @("web", "http://localhost:3000/login"))) {
      try { Invoke-WebRequest $p[1] -UseBasicParsing -TimeoutSec 3 | Out-Null; Ok "$($p[0])  $($p[1])" } catch { Warn "$($p[0])  $($p[1]) (not responding)" }
    }
  }
  "logs"    { Need-Docker; Ensure-Env; if ($Service) { Dc logs -f --tail 100 $Service } else { Dc logs -f --tail 100 } }
  "restart" { Need-Docker; Ensure-Env; Dc down; Up }
  { $_ -in "down", "stop" } { Need-Docker; Ensure-Env; Dc down; Ok "stopped (data kept)" }
  "reset" {
    Need-Docker; Ensure-Env
    if ((Read-Host "Delete ALL data (database, files, queue)? [y/N]") -match '^[Yy]$') { Dc down -v --remove-orphans; Ok "all data removed" }
  }
  "test" {
    Info "API unit tests (Jest)"; Push-Location apps/api; if (-not (Test-Path node_modules)) { npm install }; npx jest; Pop-Location
    Info "NLP tests (pytest)";    Push-Location apps/nlp; python -m pytest -q; Pop-Location
  }
  default { Get-Help $PSCommandPath; }
}
