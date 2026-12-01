# Build an offline-capable Windows x64 installer on the developer's PC.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
function Run-Checked {
    param([string]$Exe, [string[]]$Arguments)
    & $Exe @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Exe failed (exit $LASTEXITCODE)" }
}
if ($env:OS -ne 'Windows_NT' -or ![Environment]::Is64BitOperatingSystem) {
    throw 'Build on 64-bit Windows.'
}
$python = Join-Path $root '.venv\Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) { throw 'Missing .venv Python. Set up MathFlow first.' }
$config = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'package.json') | ConvertFrom-Json
$release = Join-Path $PSScriptRoot 'release'
$installer = Join-Path $release ("MathFlow-Setup-" + $config.version + '.exe')
$hashFile = "$installer.sha256"
$manifest = "$installer.update.json"
Run-Checked 'node.exe' @((Join-Path $PSScriptRoot 'release-sign.cjs'),'check')
# Do not report a stale executable as a successful new build.
foreach ($file in @($installer, $hashFile, $manifest)) {
    if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force }
}
Push-Location $root
try {
    Write-Host '[1/5] Building and testing web and Python code'
    if (Test-Path 'package-lock.json') { Run-Checked 'npm.cmd' @('ci') } else { Run-Checked 'npm.cmd' @('install') }
    Run-Checked 'npm.cmd' @('run','build')
    Run-Checked 'npm.cmd' @('test')
    Run-Checked $python @('-m','unittest','discover','-s','tests','-p','test_*.py')
    Write-Host '[2/5] Preparing and testing standalone Python'
    Run-Checked $python @('desktop/stage.py')
    Push-Location $PSScriptRoot
    try {
        Write-Host '[3/5] Building Windows installer'
        # npm install updates the lockfile to the RC version while preserving
        # compatible locked dependency versions where possible.
        Run-Checked 'npm.cmd' @('install')
        Run-Checked 'npm.cmd' @('run','dist')
        Write-Host '[4/5] Testing the actual packaged resources'
        $packed = Join-Path $release 'win-unpacked'
        foreach ($file in @((Join-Path $packed 'MathFlow.exe'), (Join-Path $packed 'resources\app.asar'), $installer)) {
            if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing build output: $file" }
        }
        Run-Checked $python @('stage.py','--verify',(Join-Path $packed 'resources'))
        Write-Host '[5/5] Generating installer SHA-256 and signed update metadata'
        $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $installer).Hash.ToLowerInvariant()
        $name = Split-Path -Leaf $installer
        Set-Content -LiteralPath $hashFile -Value "$hash  $name" -Encoding Ascii
        Run-Checked 'node.exe' @('release-sign.cjs','sign')
        Get-Item -LiteralPath $installer, $hashFile, $manifest | Select-Object FullName, Length
        Write-Host "SHA256: $hash"
        Write-Host 'Build checks passed. Test the installer on clean Windows before publishing.'
    } catch {
        # A failed packaging check must not leave a release candidate marked valid.
        foreach ($file in @($installer, $hashFile, $manifest)) {
            if (Test-Path -LiteralPath $file) { Remove-Item -LiteralPath $file -Force -ErrorAction SilentlyContinue }
        }
        throw
    } finally { Pop-Location }
} finally { Pop-Location }
