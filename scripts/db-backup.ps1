# Backup do banco (Postgres/Supabase) em formato custom, com timestamp.
# Uso:
#   $env:SUPABASE_DB_URL = "postgresql://postgres:SENHA@db.<ref>.supabase.co:5432/postgres"
#   ./scripts/db-backup.ps1
#
# Requer pg_dump no PATH.

$ErrorActionPreference = 'Stop'

if (-not $env:SUPABASE_DB_URL) {
    Write-Error "Defina `$env:SUPABASE_DB_URL com a connection string do banco."
    exit 1
}

$backupDir = Join-Path $PSScriptRoot '..\backups'
if (-not (Test-Path $backupDir)) {
    New-Item -ItemType Directory -Path $backupDir | Out-Null
}

$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$out = Join-Path $backupDir "backup_$stamp.dump"

Write-Host "Gerando backup em $out ..." -ForegroundColor Cyan
& pg_dump $env:SUPABASE_DB_URL --format=custom --no-owner --no-privileges -f $out

if ($LASTEXITCODE -ne 0) {
    Write-Error "pg_dump falhou (exit $LASTEXITCODE)."
    exit $LASTEXITCODE
}

$sizeMb = [math]::Round((Get-Item $out).Length / 1MB, 2)
Write-Host "OK: backup criado ($sizeMb MB)." -ForegroundColor Green
Write-Host "Guarde uma copia OFF-SITE (fora do Supabase)." -ForegroundColor Yellow
