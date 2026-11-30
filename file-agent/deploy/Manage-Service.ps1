# Run only on the intended Windows server, from an elevated PowerShell.
# No secrets are accepted on the command line; Node reads the restricted env file.
[CmdletBinding()]
param(
  [Parameter(Mandatory)][ValidateSet('Install','Update','Rollback')][string]$Action,
  [Parameter(Mandatory)][string]$InstallRoot,
  [string]$ReleaseDirectory,
  [string]$EnvironmentFile,
  [string]$NodeExecutable,
  [string]$WinSWBinary,
  [string]$WinSWSha256
)
$ErrorActionPreference = 'Stop'
$ServiceId = 'NileLinkFileAgent'
$ServiceSid = "NT SERVICE\$ServiceId"
function Assert-LocalPath([string]$Value) {
  if (-not [IO.Path]::IsPathRooted($Value) -or $Value.StartsWith('\\')) { throw 'Absolute local path required' }
  $full = [IO.Path]::GetFullPath($Value).TrimEnd('\')
  if ($full -eq [IO.Path]::GetPathRoot($full).TrimEnd('\')) { throw 'A dedicated directory is required' }
  $cursor = $full
  while ($cursor) {
    if (Test-Path -LiteralPath $cursor) {
      if ((Get-Item -LiteralPath $cursor -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Reparse points are not allowed' }
    }
    $parent = Split-Path -Parent $cursor
    if ($parent -eq $cursor) { break }; $cursor = $parent
  }
  return $full
}
function Run-Checked([string]$Exe, [string[]]$Arguments) {
  & $Exe @Arguments | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Service operation failed; inspect restricted wrapper logs' }
}
function Stop-Agent {
  $service = Get-Service -Name $ServiceId
  if ($service.Status -ne 'Stopped') {
    Stop-Service -Name $ServiceId
    $service.WaitForStatus('Stopped', [TimeSpan]::FromSeconds(75))
  }
}
function Start-Agent {
  Start-Service -Name $ServiceId
  (Get-Service -Name $ServiceId).WaitForStatus('Running', [TimeSpan]::FromSeconds(45))
}
function Probe([string]$Node, [string]$EnvPath, [string]$Release) {
  for ($attempt = 0; $attempt -lt 10; $attempt++) {
    & $Node "--env-file=$EnvPath" (Join-Path $Release 'dist\src\probe.js') *> $null
    if ($LASTEXITCODE -eq 0) { return }
    Start-Sleep -Seconds 2
  }
  throw 'Authenticated Online health check did not pass'
}
if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw 'Elevated PowerShell required' }
$InstallRoot = Assert-LocalPath $InstallRoot
$wrapper = Join-Path $InstallRoot "$ServiceId.exe"
$xmlPath = Join-Path $InstallRoot "$ServiceId.xml"
$statePath = Join-Path $InstallRoot 'deployment.json'
$priorPath = Join-Path $InstallRoot 'previous-deployment.json'
$installed = Get-Service -Name $ServiceId -ErrorAction SilentlyContinue
if ($Action -eq 'Install') {
  if ($installed -or (Test-Path -LiteralPath $InstallRoot)) { throw 'Install requires a new empty installation location and no existing service' }
} elseif (-not $installed -or -not (Test-Path -LiteralPath $statePath)) { throw 'Managed installation not found' }

if ($Action -eq 'Rollback') {
  if (-not (Test-Path -LiteralPath $priorPath)) { throw 'No previous deployment' }
  $previous = Get-Content -LiteralPath $priorPath -Raw | ConvertFrom-Json
  $current = Get-Content -LiteralPath $statePath -Raw
  [void](Assert-LocalPath $previous.release)
  if (-not $previous.release.StartsWith((Join-Path $InstallRoot 'releases') + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Rollback release escaped installation' }
  Stop-Agent
  [IO.File]::WriteAllText($xmlPath, $previous.xml)
  Start-Agent
  try { Probe $previous.node $previous.env $previous.release }
  catch {
    Stop-Agent; $failed = $current | ConvertFrom-Json
    [IO.File]::WriteAllText($xmlPath, $failed.xml); Start-Agent; throw
  }
  Copy-Item -LiteralPath $priorPath -Destination $statePath -Force
  [IO.File]::WriteAllText($priorPath, $current)
  Write-Host 'Previous release restored and Online health verified'; exit
}
$ReleaseDirectory = Assert-LocalPath $ReleaseDirectory
$EnvironmentFile = Assert-LocalPath $EnvironmentFile
if (-not $NodeExecutable) { $NodeExecutable = (Get-Command node.exe).Source }
$NodeExecutable = Assert-LocalPath $NodeExecutable
if ($Action -eq 'Update') {
  $existingDeployment = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json
  if ($existingDeployment.env -ne $EnvironmentFile -or $existingDeployment.node -ne $NodeExecutable -or
      $existingDeployment.environmentSha256 -ne (Get-FileHash -LiteralPath $EnvironmentFile -Algorithm SHA256).Hash) {
    throw 'An update must preserve the approved environment file contents and Node executable; plan configuration changes separately'
  }
}
if (-not (Test-Path -LiteralPath (Join-Path $ReleaseDirectory 'dist\src\index.js'))) { throw 'Build the file-agent package before installation' }
Get-ChildItem -LiteralPath (Join-Path $ReleaseDirectory 'dist\src') -Recurse -Force | ForEach-Object {
  if ($_.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Release payload contains a reparse point' }
}
if ($EnvironmentFile.StartsWith($InstallRoot + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Keep the environment file outside replaceable releases/installation' }
$major = (& $NodeExecutable --version).Substring(1).Split([char]46)[0]
if ($major -ne '24') { throw 'Node.js 24 LTS is required' }
# Read only nonsecret directory values. Node parses the env file; no hand-written dotenv parser.
$configJson = & $NodeExecutable "--env-file=$EnvironmentFile" --input-type=module -e "import {loadConfig} from '$(([Uri](Join-Path $ReleaseDirectory 'dist/src/config.js')).AbsoluteUri)'; const c=loadConfig(); console.log(JSON.stringify([c.storageRoot,c.quarantineRoot,c.logRoot]));"
if ($LASTEXITCODE -ne 0) { throw 'Invalid agent environment configuration' }
$roots = $configJson | ConvertFrom-Json
foreach ($root in $roots) {
  $checked = Assert-LocalPath $root
  if ($checked.StartsWith($InstallRoot + '\', [StringComparison]::OrdinalIgnoreCase) -or $InstallRoot.StartsWith($checked + '\', [StringComparison]::OrdinalIgnoreCase) -or $checked -eq $InstallRoot) { throw 'Storage/log paths must be separate from the installation' }
  if (-not (Test-Path -LiteralPath $checked -PathType Container)) { throw 'Pre-create dedicated storage, quarantine and log directories' }
}
if ($Action -eq 'Install') {
  $WinSWBinary = Assert-LocalPath $WinSWBinary
  if ($WinSWSha256 -notmatch '^[a-fA-F0-9]{64}$' -or (Get-FileHash -LiteralPath $WinSWBinary -Algorithm SHA256).Hash -ne $WinSWSha256) { throw 'WinSW SHA256 does not match the independently approved wrapper release' }
  New-Item -ItemType Directory -Path $InstallRoot | Out-Null
  Run-Checked icacls.exe @($InstallRoot, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)(F)', '*S-1-5-32-544:(OI)(CI)(F)')
  Copy-Item -LiteralPath $WinSWBinary -Destination $wrapper
}
$version = Get-Date -Format 'yyyyMMddHHmmssfff'
$release = Join-Path $InstallRoot "releases\$version"
New-Item -ItemType Directory -Path (Join-Path $release 'dist') -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $ReleaseDirectory 'dist\src') -Destination (Join-Path $release 'dist') -Recurse
$escape = { param($s) [Security.SecurityElement]::Escape($s) }
$node = & $escape $NodeExecutable; $envPath = & $escape $EnvironmentFile; $entry = & $escape (Join-Path $release 'dist\src\index.js'); $probe = & $escape (Join-Path $release 'dist\src\probe.js')
$xml = @"
<service>
  <id>$ServiceId</id><name>NileLink File Agent</name>
  <description>Private quarantined company file storage. Loopback only.</description>
  <executable>$node</executable>
  <startarguments>--env-file=&quot;$envPath&quot; &quot;$entry&quot;</startarguments>
  <stopexecutable>$node</stopexecutable>
  <stoparguments>--env-file=&quot;$envPath&quot; &quot;$probe&quot; --stop</stoparguments>
  <workingdirectory>$(& $escape $release)</workingdirectory>
  <startmode>Automatic</startmode><stoptimeout>70 sec</stoptimeout>
  <serviceaccount><username>NT AUTHORITY\LocalService</username></serviceaccount>
  <onfailure action="restart" delay="10 sec"/>
  <logpath>$(& $escape $roots[2])</logpath>
  <log mode="roll-by-size"><sizeThreshold>5120</sizeThreshold><keepFiles>5</keepFiles></log>
</service>
"@
$oldState = if (Test-Path -LiteralPath $statePath) { Get-Content -LiteralPath $statePath -Raw } else { $null }
if ($Action -eq 'Update') { Stop-Agent }
try {
  [IO.File]::WriteAllText($xmlPath, $xml)
  if ($Action -eq 'Install') {
    Run-Checked $wrapper @('install')
    Run-Checked sc.exe @('sidtype', $ServiceId, 'unrestricted')
    Run-Checked icacls.exe @($InstallRoot, '/grant', "${ServiceSid}:(OI)(CI)(RX)")
    # The env directory must already allow directory traversal to this service SID.
    Run-Checked icacls.exe @($EnvironmentFile, '/inheritance:r', '/grant:r', '*S-1-5-18:(F)', '*S-1-5-32-544:(F)', "${ServiceSid}:(R)")
    foreach ($root in $roots) {
      Run-Checked icacls.exe @($root, '/inheritance:r', '/grant:r', '*S-1-5-18:(OI)(CI)(F)', '*S-1-5-32-544:(OI)(CI)(F)', "${ServiceSid}:(OI)(CI)(M)")
    }
    foreach ($root in @($roots[0], $roots[1])) {
      Run-Checked icacls.exe @($root, '/deny', "${ServiceSid}:(OI)(IO)(X)")
    }
  }
  Start-Agent
  Probe $NodeExecutable $EnvironmentFile $release
  if ($oldState) { [IO.File]::WriteAllText($priorPath, $oldState) }
  [IO.File]::WriteAllText($statePath, (@{release=$release; node=$NodeExecutable; env=$EnvironmentFile; xml=$xml; environmentSha256=(Get-FileHash -LiteralPath $EnvironmentFile -Algorithm SHA256).Hash} | ConvertTo-Json))
  Write-Host 'Service started automatically under LocalService; authenticated Online health verified'
} catch {
  if ($oldState) {
    Stop-Agent; $old = $oldState | ConvertFrom-Json
    [IO.File]::WriteAllText($xmlPath, $old.xml); Start-Agent
    Probe $old.node $old.env $old.release
  } else { Write-Warning 'Initial installation failed; inspect the dedicated service and restricted logs. No data was deleted.' }
  throw
}
