# Read-only dependency audit. Does not apply upgrades or change the app environment.
param([string]$PipAuditPython = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$out = Join-Path $PSScriptRoot 'audit-reports'
New-Item -ItemType Directory -Force -Path $out | Out-Null
$results = @()
function Check-Npm([string]$folder, [string]$name, [string[]]$extra) {
    Push-Location $folder
    try {
        $report = Join-Path $out "$name.json"
        & npm.cmd audit --json @extra 2> (Join-Path $out "$name.stderr.txt") | Set-Content -Encoding UTF8 -LiteralPath $report
        $code = $LASTEXITCODE
        $data = $null
        try { $data = Get-Content -Raw -LiteralPath $report | ConvertFrom-Json } catch { Write-Warning "$name invalid audit JSON" }
        if ($data.error -or !$data.metadata.vulnerabilities) { Write-Warning "$name audit did not complete; inspect $report" }
        else { Write-Host "$name vulnerabilities:"; $data.metadata.vulnerabilities | Format-List | Out-Host }
        return [pscustomobject]@{Check=$name;ExitCode=$code;Report=$report}
    } finally { Pop-Location }
}
$results += Check-Npm $root 'root-all' @()
$results += Check-Npm $PSScriptRoot 'desktop-all' @()
$results += Check-Npm $PSScriptRoot 'desktop-production' @('--omit=dev')
if ($PipAuditPython) {
    $site = Join-Path $root '.venv\Lib\site-packages'
    $report = Join-Path $out 'python.json'
    & $PipAuditPython -m pip_audit --path $site --format json --output $report
    $results += [pscustomobject]@{Check='python';ExitCode=$LASTEXITCODE;Report=$report}
} else { Write-Warning 'Python audit not run. See desktop/README-RC2.md.' }
$results | Format-Table -AutoSize
Write-Host 'A nonzero audit exit can mean findings or a failed request. Inspect JSON. Electron is packaged even though listed as a devDependency. Review desktop-all, not only desktop-production.'
