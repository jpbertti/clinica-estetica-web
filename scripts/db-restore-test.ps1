# Teste de restauração: restaura um dump num Postgres DESCARTÁVEL (Docker) e
# roda validações. Nunca toca em produção. Requer Docker + pg_restore + psql.
#
# Uso:
#   ./scripts/db-restore-test.ps1 -DumpFile backups/backup_20260605_120000.dump

param(
    [Parameter(Mandatory = $true)]
    [string]$DumpFile
)

$ErrorActionPreference = 'Stop'

if (-not (Test-Path $DumpFile)) {
    Write-Error "Arquivo de dump nao encontrado: $DumpFile"
    exit 1
}

$container = 'restore_test_pg'
$port = 5433
$pw = 'postgres'
$url = "postgresql://postgres:$pw@127.0.0.1:$port/postgres"

function Cleanup {
    Write-Host "Removendo container temporario..." -ForegroundColor DarkGray
    docker rm -f $container 2>$null | Out-Null
}

try {
    Cleanup
    Write-Host "Subindo Postgres temporario (porta $port)..." -ForegroundColor Cyan
    docker run -d --name $container -e POSTGRES_PASSWORD=$pw -p "$port`:5432" postgres:16 | Out-Null

    Write-Host "Aguardando o banco aceitar conexoes..." -ForegroundColor Cyan
    $ready = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Seconds 2
        docker exec $container pg_isready -U postgres 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) { $ready = $true; break }
    }
    if (-not $ready) { throw "Postgres temporario nao ficou pronto a tempo." }

    Write-Host "Restaurando o dump..." -ForegroundColor Cyan
    & pg_restore --no-owner --no-privileges -d $url $DumpFile
    # pg_restore pode retornar !=0 por avisos de role/owner; seguimos para validar.

    Write-Host "`n=== Validacoes ===" -ForegroundColor Cyan
    & psql $url -c "select count(*) as tabelas_public from information_schema.tables where table_schema='public';"
    & psql $url -c "select 'clinicas' t, count(*) from public.clinicas union all select 'perfis', count(*) from public.perfis union all select 'agendamentos', count(*) from public.agendamentos union all select 'servicos', count(*) from public.servicos;"
    & psql $url -c "select relname, relrowsecurity from pg_class where relname in ('agendamentos','perfis','pagamentos_config','consentimentos') order by relname;"

    Write-Host "`nOK: restore concluido. Revise os numeros acima no checklist do runbook." -ForegroundColor Green
}
finally {
    Cleanup
}
