$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSVersion.Major -ne 5 -or $PSVersionTable.PSVersion.Minor -ne 1) { throw 'Run this check in Windows PowerShell 5.1' }
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\..'))
foreach ($relative in @('file-agent\deploy\Manage-Service.ps1','scripts\drive\package-agent.ps1')) {
  $parseTokens = $null
  $parseErrors = $null
  [void][Management.Automation.Language.Parser]::ParseFile((Join-Path $root $relative), [ref]$parseTokens, [ref]$parseErrors)
  if ($parseErrors.Count) { throw ($parseErrors | Out-String) }
}
$NodeExecutable = (Get-Command node.exe).Source
$major = (& $NodeExecutable --version).Substring(1).Split([char]46)[0]
if ($LASTEXITCODE -ne 0 -or $major -ne '24') { throw 'Node 24 compatibility check failed' }
Write-Output ('Windows PowerShell ' + $PSVersionTable.PSVersion.ToString() + ': parser and Node 24 version check passed. No service operation performed.')
