# Builds flb-scanner.exe, the Rust side car that reads the tags and writes
# the cover art of the library, and copies it next to smtc-bridge.exe.
#
# The machine only needs the MinGW gcc that winget installs (WinLibs); the
# MSVC toolchain and the Windows SDK are not required.
#
#   powershell -ExecutionPolicy Bypass -File native\scanner\build.ps1
$ErrorActionPreference = "Stop"

$cargo = Join-Path $env:USERPROFILE ".cargo\bin\cargo.exe"
if (-not (Test-Path $cargo)) {
    throw "cargo.exe not found. Install Rust first: https://rustup.rs"
}
$rustup = Join-Path $env:USERPROFILE ".cargo\bin\rustup.exe"

# The MinGW linker, either already on the PATH or installed by winget.
$gcc = Get-Command gcc -ErrorAction SilentlyContinue
if (-not $gcc) {
    $gcc = Get-ChildItem (Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages") `
        -Recurse -Filter "gcc.exe" -ErrorAction SilentlyContinue |
        Where-Object { $_.FullName -match "x86_64" } |
        Select-Object -First 1
}
if (-not $gcc) {
    throw "gcc.exe not found. Install it with: winget install BrechtSanders.WinLibs.POSIX.UCRT"
}
$gccPath = if ($gcc -is [System.Management.Automation.CommandInfo]) { $gcc.Source } else { $gcc.FullName }

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
# The GNU toolchain: the machine has no MSVC linker, and the build scripts of
# the dependencies are compiled for the host target, so the host has to be
# MinGW too.
$toolchain = "stable-x86_64-pc-windows-gnu"
$target = "x86_64-pc-windows-gnu"

& $rustup target add $target --toolchain $toolchain
if ($LASTEXITCODE -ne 0) { throw "the $target target could not be added" }

$env:CARGO_TARGET_X86_64_WINDOWS_GNU_LINKER = $gccPath
Push-Location $here
try {
    & $cargo "+$toolchain" build --release --target $target
    if ($LASTEXITCODE -ne 0) { throw "flb-scanner.exe could not be compiled" }
} finally {
    Pop-Location
}

$binary = Join-Path $here "target\$target\release\flb-scanner.exe"
$root = Split-Path -Parent (Split-Path -Parent $here)
$out = Join-Path $root "resources\win\flb-scanner.exe"
Copy-Item $binary $out -Force
Write-Output "Built $out"
