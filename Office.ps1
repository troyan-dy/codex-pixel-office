param([ValidateSet("start","stop","enable","disable","restart")][string]$Mode="start")
$ErrorActionPreference="Stop"
$server=Join-Path $PSScriptRoot "agents.py"
function Find-OfficePython {
    # Keep non-ASCII Windows paths intact across PowerShell console encodings.
    $probe='import base64,sys; print(base64.b64encode(sys.executable.encode()).decode() if sys.version_info >= (3,11) else 0)'
    foreach($name in @("python.exe","py.exe")){
        $cmd=Get-Command $name -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
        if (!$cmd) {continue}
        $params=@("-I","-B","-c",$probe)
        if ($name -eq "py.exe") {$params=@("-3")+$params}
        $encoded=& $cmd.Source @params
        if ($LASTEXITCODE -ne 0 -or !$encoded -or $encoded -eq "0") {continue}
        $path=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($encoded))
        $candidate=Join-Path (Split-Path -Parent $path) "pythonw.exe"
        if (Test-Path -LiteralPath $candidate -PathType Leaf){return $candidate}
    }
    throw "Python 3.11+ with pythonw.exe is required. Check python.exe or py.exe on PATH."
}
$arguments='-E -s -B "'+$server+'"'
$entry=Join-Path ([Environment]::GetFolderPath("Startup")) "Codex Pixel Office.lnk"
function Get-OfficeProcess {
    Get-CimInstance Win32_Process -Filter "Name='pythonw.exe'" | Where-Object {
        $_.CommandLine -and $_.CommandLine.EndsWith($arguments)
    }
}
if ($Mode -notin @("disable","stop")) {$python=Find-OfficePython}
if ($Mode -in @("enable","disable")){
    $shell=New-Object -ComObject WScript.Shell
    $link=$shell.CreateShortcut($entry)
    if ((Test-Path -LiteralPath $entry) -and ((Split-Path -Leaf $link.TargetPath) -ne "pythonw.exe" -or $link.Arguments -ne $arguments)){
        throw "Startup entry belongs to a different application."
    }
    if ($Mode -eq "disable"){
        if (Test-Path -LiteralPath $entry){Remove-Item -LiteralPath $entry}
    }else{
        if (!(Test-Path -LiteralPath $python)){throw "pythonw.exe not found"}
        $link.TargetPath=$python
        $link.Arguments=$arguments
        $link.WorkingDirectory=$PSScriptRoot
        $link.Description="Codex Pixel Office (127.0.0.1:47863)"
        $link.Save()
        $check=$shell.CreateShortcut($entry)
        if ($check.TargetPath -ne $python -or $check.Arguments -ne $arguments){throw "Shortcut verification failed"}
    }
}
if ($Mode -in @("stop","disable","restart")){
    foreach($item in Get-OfficeProcess){Stop-Process -Id $item.ProcessId -ErrorAction Stop}
    if ($Mode -ne "restart"){return}
    Start-Sleep -Milliseconds 500
}
if (!(Get-OfficeProcess)) {
    Start-Process -FilePath $python -ArgumentList $arguments -WindowStyle Hidden -WorkingDirectory $PSScriptRoot
}
