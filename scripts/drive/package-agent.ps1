[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
$agent = Join-Path $root 'file-agent'
$version = (Get-Content -LiteralPath (Join-Path $agent 'package.json') -Raw | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid release version' }
$parent = Join-Path $root 'artifacts\drive'
$stage = [IO.Path]::GetFullPath((Join-Path $parent ('nilelink-file-agent-' + $version)))
$archive = [IO.Path]::GetFullPath((Join-Path $parent ('nilelink-file-agent-' + $version + '.zip')))
if (-not $stage.StartsWith($parent + '\') -or -not $archive.StartsWith($parent + '\')) { throw 'Package escaped workspace' }
if ((Test-Path -LiteralPath $stage) -or (Test-Path -LiteralPath $archive)) { throw 'Release already exists; inspect it before choosing a new version' }
if (-not (Test-Path -LiteralPath (Join-Path $agent 'dist\src\v2.js'))) { throw 'Build and test the agent first' }
New-Item -ItemType Directory -Path $stage -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stage 'dist') | Out-Null
Copy-Item -LiteralPath (Join-Path $agent 'dist\src') -Destination (Join-Path $stage 'dist') -Recurse
foreach ($name in @('src','deploy','tests')) { Copy-Item -LiteralPath (Join-Path $agent $name) -Destination $stage -Recurse }
foreach ($name in @('package.json','package-lock.json','tsconfig.json','.env.example','README.md')) { Copy-Item -LiteralPath (Join-Path $agent $name) -Destination $stage }
Copy-Item -LiteralPath (Join-Path $root 'docs\drive') -Destination (Join-Path $stage 'docs') -Recurse
$readme = (Get-Content -LiteralPath (Join-Path $stage 'README.md') -Raw).Replace('../docs/drive/', 'docs/')
[IO.File]::WriteAllText((Join-Path $stage 'README.md'), $readme)
$release = @{version=$version; nodeMajor=24; sourceOnlySecrets=$false; serviceId='NileLinkFileAgent'; updateExistingService=$true; storageFormat='immutable-v1-with-v2-ready-markers'; previousAgentCanServeV2=$false; productionApproved=$false}
[IO.File]::WriteAllText((Join-Path $stage 'release.json'), ($release | ConvertTo-Json))
$files = Get-ChildItem -LiteralPath $stage -File -Recurse
$manifest = foreach ($file in $files) { @{path=$file.FullName.Substring($stage.Length+1).Replace('\','/'); bytes=$file.Length; sha256=(Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()} }
[IO.File]::WriteAllText((Join-Path $stage 'checksums.json'), ($manifest | ConvertTo-Json -Depth 4))
Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $archive -CompressionLevel Optimal
$hash = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText(($archive + '.sha256'), ($hash + '  ' + [IO.Path]::GetFileName($archive) + [Environment]::NewLine))
Write-Output $archive
Write-Output $hash
