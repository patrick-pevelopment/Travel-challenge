<#
.SYNOPSIS
    Deployt das Travel Quest RPG FastAPI Backend auf Google Cloud Run im bestehenden talumi-dev Projekt.
    Verwendet die bestehende Cloud SQL Instanz 'talumi-db' mit eigener logischer Datenbank 'travel_quest'.

.EXAMPLE
    .\deploy.ps1
    .\deploy.ps1 -SkipBuild
#>
[CmdletBinding()]
param(
    [string]$ProjectId = "talumi-dev",
    [string]$Region = "europe-west3",
    [string]$ServiceName = "travel-quest-backend",
    [string]$RepositoryName = "talumi-repo",
    [string]$CloudSqlInstance = "talumi-dev:europe-west3:talumi-db",
    [string]$Memory = "1Gi",
    [string]$Cpu = "1",
    [string]$Tag = "",
    [switch]$SkipBuild,
    [string]$EnvFile = ""
)

$ErrorActionPreference = "Continue"

if ([string]::IsNullOrWhiteSpace($Tag)) {
    $Tag = Get-Date -Format "yyyyMMdd-HHmmss"
}

$ImageUri = "$Region-docker.pkg.dev/$ProjectId/$RepositoryName/${ServiceName}:$Tag"
$LatestUri = "$Region-docker.pkg.dev/$ProjectId/$RepositoryName/${ServiceName}:latest"
$BackendDir = Join-Path $PSScriptRoot "backend"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  Travel Quest RPG - Cloud Run Deployment ($ProjectId)    " -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "Service:    $ServiceName" -ForegroundColor Green
Write-Host "Region:     $Region" -ForegroundColor Green
Write-Host "Cloud SQL:  $CloudSqlInstance (DB: travel_quest)" -ForegroundColor Green
Write-Host "Image:      $ImageUri" -ForegroundColor Green

if (-not $SkipBuild) {
    Write-Host "`n[1/2] Baue Docker-Image via Google Cloud Build..." -ForegroundColor Yellow
    gcloud builds submit $BackendDir `
        --project $ProjectId `
        --tag $ImageUri
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
} else {
    $ImageUri = $LatestUri
}

Write-Host "`n[2/2] Deploye Service auf Google Cloud Run..." -ForegroundColor Yellow
$deployArgs = @(
    "run", "deploy", $ServiceName,
    "--project", $ProjectId,
    "--region", $Region,
    "--image", $ImageUri,
    "--platform", "managed",
    "--allow-unauthenticated",
    "--add-cloudsql-instances", $CloudSqlInstance,
    "--memory", $Memory,
    "--cpu", $Cpu,
    "--min-instances", "0",
    "--max-instances", "5",
    "--timeout", "120"
)

if (-not [string]::IsNullOrWhiteSpace($EnvFile) -and (Test-Path $EnvFile)) {
    $deployArgs += @("--env-vars-file", $EnvFile)
}

gcloud @deployArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "`nDeployment abgeschlossen!" -ForegroundColor Green
Write-Host "Hinweis (einmalig): Logische DB 'travel_quest' auf talumi-db anlegen via:" -ForegroundColor DarkGray
Write-Host "  gcloud sql databases create travel_quest --instance=talumi-db --project=talumi-dev" -ForegroundColor DarkGray
