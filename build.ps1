param([switch]$BackendOnly)

$ErrorActionPreference = 'Stop'

if (-not $BackendOnly) {
    Push-Location -LiteralPath (Join-Path $PSScriptRoot 'cointracker-frontend')
    try {
        npm.cmd ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed' }
        npm.cmd run lint
        if ($LASTEXITCODE -ne 0) { throw 'Lint failed' }
        npm.cmd test
        if ($LASTEXITCODE -ne 0) { throw 'Frontend tests failed' }
        npm.cmd run build
        if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
    } finally {
        Pop-Location
    }
}

Push-Location -LiteralPath (Join-Path $PSScriptRoot 'cointracker-backend')
try {
    $maven = if (Get-Command mvn.cmd -ErrorAction SilentlyContinue) { 'mvn.cmd' } else { '.\mvnw.cmd' }
    & $maven clean package
    if ($LASTEXITCODE -ne 0) { throw 'Backend tests or packaging failed' }
    Get-Item -LiteralPath .\target\cointracker.jar | Select-Object FullName, Length
} finally {
    Pop-Location
}
