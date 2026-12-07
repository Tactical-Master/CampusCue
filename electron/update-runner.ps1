$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$ready = $false
$lock = $null
$directoryLocks = [Collections.Generic.List[Microsoft.Win32.SafeHandles.SafeFileHandle]]::new()

function Assert-PlainPath([string]$name) {
  for ($item = [IO.Path]::GetFullPath($name); $item; $item = [IO.Path]::GetDirectoryName($item)) {
    if ((Test-Path -LiteralPath $item) -and ([IO.File]::GetAttributes($item) -band [IO.FileAttributes]::ReparsePoint)) {
      throw 'A path redirects to another location.'
    }
  }
}

function Assert-InstallTarget([string]$target) {
  $key = 'Software\1bc3611e-eb1b-51bc-93b5-c3354f29b3de'
  $registered = Get-ItemPropertyValue -LiteralPath "HKCU:\$key" -Name InstallLocation
  $machine = Get-ItemPropertyValue -LiteralPath "HKLM:\$key" -Name InstallLocation -ErrorAction SilentlyContinue
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = [Security.Principal.WindowsPrincipal]::new($identity)
  if ($machine -or $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator) -or
      [IO.Path]::GetFullPath($registered).TrimEnd('\') -ne $target) { throw 'The installation scope or location changed.' }
  Assert-PlainPath $target
  foreach ($entry in (ConvertFrom-Json -InputObject $env:CAMPUSCUE_UPDATE_PROTECTED)) {
    Assert-PlainPath $entry
    $other = [IO.Path]::GetFullPath($entry).TrimEnd('\') + '\'
    $install = $target + '\'
    if ($other.StartsWith($install, [StringComparison]::OrdinalIgnoreCase) -or $install.StartsWith($other, [StringComparison]::OrdinalIgnoreCase)) {
      throw 'The installation overlaps local data.'
    }
  }
  $stack = [Collections.Generic.Stack[string]]::new()
  $stack.Push($target)
  while ($stack.Count -gt 0) {
    foreach ($entry in [IO.Directory]::EnumerateFileSystemEntries($stack.Pop())) {
      $flags = [IO.File]::GetAttributes($entry)
      if ($flags -band [IO.FileAttributes]::ReparsePoint) { throw 'The installation contains a linked file or directory.' }
      if ($flags -band [IO.FileAttributes]::Directory) { $stack.Push($entry) }
    }
  }
}

try {
  $parent = [Diagnostics.Process]::GetProcessById([int]$env:CAMPUSCUE_UPDATE_PARENT)
  $null = $parent.Handle
  $file = [IO.Path]::GetFullPath($env:CAMPUSCUE_UPDATE_FILE)
  $exe = [IO.Path]::GetFullPath($env:CAMPUSCUE_UPDATE_EXE)
  $version = $env:CAMPUSCUE_UPDATE_VERSION
  if ([IO.Path]::GetFileName($exe) -ne 'CampusCue.exe' -or $version -notmatch '^\d+\.\d+\.\d+\.\d+$') { throw 'Invalid update target.' }
  $target = [IO.Path]::GetDirectoryName($exe)
  Assert-InstallTarget $target
  Assert-PlainPath $file
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class CampusCueUpdatePaths {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr security, uint disposition, uint flags, IntPtr template);
}
'@
  # Hold directory handles from the volume root down, with no delete sharing.
  $ancestors = [Collections.Generic.Stack[string]]::new()
  for ($dir = [IO.Path]::GetDirectoryName($file); $dir; $dir = [IO.Path]::GetDirectoryName($dir)) { $ancestors.Push($dir) }
  while ($ancestors.Count -gt 0) {
    $dir = $ancestors.Pop()
    Assert-PlainPath $dir
    $handle = [CampusCueUpdatePaths]::CreateFileW($dir, 0x80, 3, [IntPtr]::Zero, 3, 0x02200000, [IntPtr]::Zero)
    if ($handle.IsInvalid) { $handle.Dispose(); throw 'Unable to protect the download directory.' }
    $directoryLocks.Add($handle)
    Assert-PlainPath $dir
  }
  Assert-PlainPath $file
  $lock = [IO.File]::Open($file, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::Read)
  if ($lock.Length -ne [long]$env:CAMPUSCUE_UPDATE_SIZE) { throw 'Size verification failed.' }
  $sha = [Security.Cryptography.SHA256]::Create()
  try { $digest = [BitConverter]::ToString($sha.ComputeHash($lock)).Replace('-', '') }
  finally { $sha.Dispose() }
  if ($digest -ne $env:CAMPUSCUE_UPDATE_SHA256) { throw 'Hash verification failed.' }
  [Console]::WriteLine('READY')
  [Console]::Out.Flush()
  $ready = $true
  if (-not $parent.WaitForExit(30000)) { throw 'The current application did not close.' }
  Assert-InstallTarget $target

  # Keep the verified file open with no write or delete sharing through launch and installation.
  $options = [Diagnostics.ProcessStartInfo]::new()
  $options.FileName = $file
  $options.WorkingDirectory = [IO.Path]::GetDirectoryName($file)
  # NSIS requires /D to be the last argument, without quotes even for paths with spaces.
  $options.Arguments = '/S --updated /currentuser /D=' + $target
  $options.UseShellExecute = $false
  foreach ($key in @('FILE', 'PARENT', 'SIZE', 'SHA256', 'EXE', 'VERSION', 'PROTECTED')) {
    $options.EnvironmentVariables.Remove('CAMPUSCUE_UPDATE_' + $key)
  }
  $installer = [Diagnostics.Process]::Start($options)
  try {
    if (-not $installer.WaitForExit(300000)) { throw 'The installer did not finish in time.' }
    if ($installer.ExitCode -ne 0) { throw ('The installer returned exit code ' + $installer.ExitCode) }
  } finally { $installer.Dispose() }

  Assert-InstallTarget $target
  $packageFile = Join-Path $target 'resources\app\package.json'
  $metadata = Get-Content -LiteralPath $packageFile -Raw -Encoding UTF8 | ConvertFrom-Json
  $versionInfo = [Diagnostics.FileVersionInfo]::GetVersionInfo($exe)
  $installedVersion = '{0}.{1}.{2}.{3}' -f $versionInfo.ProductMajorPart, $versionInfo.ProductMinorPart, $versionInfo.ProductBuildPart, $versionInfo.ProductPrivatePart
  if ($metadata.name -ne 'campuscue' -or $metadata.displayVersion -ne $version -or
      $installedVersion -ne $version) { throw 'The installed version is not the expected version.' }
  $options.FileName = $exe
  $options.WorkingDirectory = $target
  $options.Arguments = '--updated'
  $updated = [Diagnostics.Process]::Start($options)
  try {
    if ($updated.WaitForExit(4000)) { throw 'The updated app closed during startup.' }
  } finally { $updated.Dispose() }
} catch {
  if ($ready) {
    # After the old app has exited, report failure from this independent process.
    $message = -join [char[]]@(0x66F4,0x65B0,0x672A,0x5B8C,0x6210,0x3002,0x8BF7,0x4ECE,0x53D1,0x5E03,0x9875,0x91CD,0x65B0,0x4E0B,0x8F7D,0x5B89,0x88C5,0x5305,0x3002)
    Add-Type -AssemblyName System.Windows.Forms
    [void][Windows.Forms.MessageBox]::Show($message, 'CampusCue', 'OK', 'Warning')
  }
  exit 1
} finally {
  if ($lock) { $lock.Dispose() }
  foreach ($directoryLock in $directoryLocks) { $directoryLock.Dispose() }
}
