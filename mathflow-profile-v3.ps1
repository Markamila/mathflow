param([switch]$Attach, [switch]$MeasureUnloaded, [string]$Exe = (Join-Path $env:LOCALAPPDATA 'Programs\MathFlow\MathFlow.exe'), [string]$OutputDir = (Join-Path (Get-Location) ('mathflow-profile-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))))
$ErrorActionPreference = 'Stop'
if (!(Test-Path -LiteralPath $Exe -PathType Leaf)) { throw 'MathFlow.exe not found. Pass -Exe with the installed executable path.' }

$Exe = (Resolve-Path -LiteralPath $Exe).Path
$null = New-Item -ItemType Directory -Path $OutputDir -Force
$OutputDir = (Resolve-Path -LiteralPath $OutputDir).Path
$version = (Get-Item -LiteralPath $Exe).VersionInfo.ProductVersion
Write-Host "Executable version: $version"
Write-Host "Executable: $Exe"
Write-Host 'Verify the version and resource mode in MathFlow. Use Plus-M, performance mode and the same test fraction for comparison.'
$rows = New-Object 'System.Collections.Generic.List[object]'
$details = New-Object 'System.Collections.Generic.List[object]'
$clock = [Diagnostics.Stopwatch]::StartNew()
function Get-AppRoots($All) {
    @($All | Where-Object { $_.Name -eq 'MathFlow.exe' -and $_.ExecutablePath -eq $Exe })
}
$existing = @(Get-AppRoots @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,ExecutablePath))
if ($Attach) {
    if ($existing.Count -eq 0) { throw 'Open the installed MathFlow first, or run without -Attach.' }
} else {
    if ($existing.Count -gt 0) { throw 'Close all installed MathFlow windows first, or use -Attach.' }
    $null = Start-Process -FilePath $Exe -PassThru
}
$clock.Restart()
function Take-Sample([string]$Phase) {
    $all = @(Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,ExecutablePath)
    $roots = @(Get-AppRoots $all)
    if ($roots.Count -eq 0) { return $null }
    $ids = New-Object 'System.Collections.Generic.HashSet[int]'
    foreach ($r in $roots) { [void]$ids.Add([int]$r.ProcessId) }
    do {
        $before = $ids.Count
        foreach ($p in $all) { if ($ids.Contains([int]$p.ParentProcessId)) { [void]$ids.Add([int]$p.ProcessId) } }
    } while ($ids.Count -ne $before)
    $live = @(Get-Process -Id @($ids) -ErrorAction SilentlyContinue)
    if ($live.Count -eq 0) { return $null }
    $t = [math]::Round($clock.Elapsed.TotalSeconds,2)
    $ws = 0L; $private = 0L
    foreach ($p in $live) {
        try {
            $w = $p.WorkingSet64; $b = $p.PrivateMemorySize64
            $ws += $w; $private += $b
            $details.Add([pscustomobject]@{phase=$Phase;seconds=$t;pid=$p.Id;name=$p.ProcessName;workingSetMiB=[math]::Round($w/1MB,2);privateCommitMiB=[math]::Round($b/1MB,2);cpuSeconds=[math]::Round($p.CPU,3)})
        } catch { }
    }
    $rows.Add([pscustomobject]@{phase=$Phase;seconds=$t;processes=$live.Count;workingSetMiB=[math]::Round($ws/1MB,2);privateCommitMiB=[math]::Round($private/1MB,2)})
    $workspace = @($live | Where-Object { $_.ProcessName -eq 'MathFlow' -and $_.MainWindowTitle -like '*рабочее пространство*' }).Count -gt 0
    return [pscustomobject]@{ workspace=$workspace; seconds=$t }
}
function Sample-For([string]$Phase,[int]$Seconds) {
    $end = $clock.Elapsed.TotalSeconds + $Seconds
    $misses = 0
    while ($clock.Elapsed.TotalSeconds -lt $end) {
        $sample = Take-Sample $Phase
        if ($null -eq $sample) {
            $misses++
            if ($misses -ge 3) {
                throw 'Installed MathFlow processes not found in three consecutive samples. Check whether the app closed or restarted.'
            }
        } else { $misses = 0 }
        Start-Sleep -Milliseconds 750
    }
}
$startupSeconds = $null
$notes = ''
try {
    if (!$Attach) {
        Write-Host 'Starting MathFlow. Do not draw yet.'
        while ($clock.Elapsed.TotalSeconds -lt 240) {
            $sample = Take-Sample 'startup'
            if ($null -ne $sample -and $sample.workspace) {
                $startupSeconds = $sample.seconds
                break
            }
            Start-Sleep -Milliseconds 750
        }
        if ($null -eq $startupSeconds) { throw 'Workspace title not detected within 240 seconds. Check the app window.' }
        Write-Host "Workspace title detected: $startupSeconds s. Return to this terminal."
    } else {
        Write-Host 'Attached to installed MathFlow. Startup is intentionally not measured.'
    }
    $null = Read-Host 'When recognition is available and no dialog is open, press Enter. Keep the app idle for 15 seconds'
    Sample-For 'idle' 15
    Write-Host 'Switch to MathFlow, draw the test fraction and turn off auto-recognition. Do not recognize it yet.'
    $null = Read-Host 'Return here and press Enter, then switch to MathFlow and click Recognize three times (one at a time) during the next 45 seconds'
    Sample-For 'recognition-window' 45
    $notes = Read-Host 'Enter selected model and recognition durations shown by MathFlow (or unknown)'
    if ($MeasureUnloaded) {
        Write-Host 'In MathFlow choose Recognition > Release memory now. Wait for the model to be unloaded. Do not close MathFlow.'
        $null = Read-Host 'Return here and press Enter; keep the app idle for 15 seconds'
        Sample-For 'unloaded-idle' 15
    }
} catch {
    $notes = "Incomplete: $($_.Exception.Message); $notes"
    Write-Warning $notes
} finally {
    if ($rows.Count -gt 0) {
        $rows | Export-Csv -NoTypeInformation -Encoding UTF8 -Path (Join-Path $OutputDir 'samples.csv')
        $details | Export-Csv -NoTypeInformation -Encoding UTF8 -Path (Join-Path $OutputDir 'processes.csv')
        $summary = @($rows | Group-Object phase | ForEach-Object {
            [pscustomobject]@{phase=$_.Name;samples=$_.Count;meanWorkingSetMiB=[math]::Round(($_.Group | Measure-Object workingSetMiB -Average).Average,1);peakWorkingSetMiB=($_.Group | Measure-Object workingSetMiB -Maximum).Maximum;meanPrivateCommitMiB=[math]::Round(($_.Group | Measure-Object privateCommitMiB -Average).Average,1);peakPrivateCommitMiB=($_.Group | Measure-Object privateCommitMiB -Maximum).Maximum}
        })
        $system = Get-CimInstance Win32_ComputerSystem -Property TotalPhysicalMemory,NumberOfLogicalProcessors
        $text = @("Version: $version", "Executable: $Exe", "Attach mode: $Attach", "Measure unloaded: $MeasureUnloaded", "RAM MiB: $([math]::Round($system.TotalPhysicalMemory/1MB))", "Logical CPUs: $($system.NumberOfLogicalProcessors)", "Workspace title detected (seconds): $startupSeconds", "Model and observed times: $notes", '', 'Working set is summed across processes and may double-count shared pages. Private commit is not physical RAM.', 'Recognition-window includes switching and idle time; peak is sampled, not exact.', ($summary | Format-Table -AutoSize | Out-String -Width 200))
        $text | Set-Content -Encoding UTF8 -Path (Join-Path $OutputDir 'summary.txt')
        $text | Write-Host
        Write-Host "Saved: $OutputDir"
    }
}
