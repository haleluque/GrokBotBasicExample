$ErrorActionPreference = 'Stop'

$rootEnv = Join-Path $env:ROOT_WORKTREE_PATH '.env'
if (Test-Path -LiteralPath $rootEnv) {
    Copy-Item -LiteralPath $rootEnv -Destination '.env'
}

npm --prefix frontend ci
if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }

Write-Host 'Worktree setup complete.'
