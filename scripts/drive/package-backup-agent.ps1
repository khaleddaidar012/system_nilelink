$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$agent = Join-Path $root 'backup-agent'
$version = (Get-Content -LiteralPath (Join-Path $agent 'package.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid version' }
$parent = Join-Path $root 'artifacts\drive'
$stage = [IO.Path]::GetFullPath((Join-Path $parent ('nilelink-backup-agent-' + $version)))
$zip = $stage + '.zip'
if (-not $stage.StartsWith($parent + '\')) { throw 'Invalid package target' }
if ((Test-Path -LiteralPath $stage) -or (Test-Path -LiteralPath $zip)) { throw 'Review package already exists' }
New-Item -ItemType Directory -Path $stage -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $agent 'dist') -Destination $stage -Recurse
New-Item -ItemType Directory -Path (Join-Path $stage 'deploy') | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stage 'scripts') | Out-Null
foreach ($name in @('package.json','package-lock.json')) { Copy-Item -LiteralPath (Join-Path $agent $name) -Destination $stage }
foreach ($name in @('update-agent.ps1','DEPLOY.md')) { Copy-Item -LiteralPath (Join-Path $agent ('deploy\' + $name)) -Destination (Join-Path $stage 'deploy') }
Copy-Item -LiteralPath (Join-Path $agent 'scripts\probe-agent.mjs') -Destination (Join-Path $stage 'scripts')
Copy-Item -LiteralPath (Join-Path $root 'docs\drive\backup-monitoring.md') -Destination (Join-Path $stage 'DRIVE-MONITORING.md')
$checks = foreach ($file in Get-ChildItem -LiteralPath $stage -File -Recurse) { @{path=$file.FullName.Substring($stage.Length+1).Replace('\','/');sha256=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()} }
[IO.File]::WriteAllText((Join-Path $stage 'checksums.json'), ($checks | ConvertTo-Json -Depth 3))
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zip
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText(($zip + '.sha256'), ($hash + '  ' + [IO.Path]::GetFileName($zip)))
Write-Output $zip
Write-Output $hash
