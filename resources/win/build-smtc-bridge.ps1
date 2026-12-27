# Compiles the Windows SMTC bridge with the compiler that ships with
# .NET Framework, so no Visual Studio or Windows SDK is required.
# Output: smtc-bridge.exe next to this script.
$ErrorActionPreference = "Stop"

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$csc = Join-Path $env:SystemRoot "Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if (-not (Test-Path $csc)) {
    $csc = Join-Path $env:SystemRoot "Microsoft.NET\Framework\v4.0.30319\csc.exe"
}
$winmd = Join-Path $env:SystemRoot "System32\WinMetadata"

$out = Join-Path $here "smtc-bridge.exe"
& $csc /nologo /optimize+ /out:$out `
    /r:System.Runtime.dll `
    /r:System.Runtime.WindowsRuntime.dll `
    /r:System.Runtime.InteropServices.WindowsRuntime.dll `
    /r:System.Web.Extensions.dll `
    /r:"$winmd\Windows.Media.winmd" `
    /r:"$winmd\Windows.Foundation.winmd" `
    /r:"$winmd\Windows.Storage.winmd" `
    (Join-Path $here "smtc-bridge.cs")

if ($LASTEXITCODE -ne 0) { throw "smtc-bridge.exe could not be compiled" }
Write-Output "Built $out"
