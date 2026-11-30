$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
function Run-Checked { param([string]$Exe, [string[]]$Arguments); & $Exe @Arguments; if ($LASTEXITCODE -ne 0) { throw "$Exe failed (exit $LASTEXITCODE)" } }
Push-Location $root
try {
    $python = Join-Path $root '.venv\Scripts\python.exe'
    if (!(Test-Path $python)) { throw 'Missing .venv Python. Set up the original MathFlow project first.' }
    Run-Checked 'npm.cmd' @('install')
    Run-Checked 'npm.cmd' @('run','build')
    Run-Checked 'npm.cmd' @('test')
    Run-Checked $python @('-m','py_compile','recognition_worker.py')
    Run-Checked $python @('desktop/stage.py')
    Push-Location $PSScriptRoot
    try {
        if (Test-Path 'package-lock.json') { Run-Checked 'npm.cmd' @('ci') } else { Run-Checked 'npm.cmd' @('install') }
        Run-Checked 'npm.cmd' @('run','dist')
        Get-ChildItem (Join-Path $PSScriptRoot 'release') -Filter 'MathFlow-Setup-*.exe'
    } finally { Pop-Location }
} finally { Pop-Location }
