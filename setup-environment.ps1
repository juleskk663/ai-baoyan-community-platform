param([switch]$NoLaunch)
$ErrorActionPreference='Stop'
try {
 $root=[System.IO.Path]::GetFullPath($PSScriptRoot)
 Set-Location -LiteralPath $root
 $arch=if($env:PROCESSOR_ARCHITECTURE -eq 'ARM64' -or $env:PROCESSOR_ARCHITEW6432 -eq 'ARM64'){'arm64'}else{'x64'}
 $portableDir=Join-Path $root '.runtime\node'
 $portableNode=Join-Path $portableDir 'node.exe'
 function Test-Node([string]$path){
  if(-not $path -or -not (Test-Path -LiteralPath $path)){return $false}
  try{$v= & $path -p "JSON.stringify({major:Number(process.versions.node.split('.')[0]),arch:process.arch})" 2>$null|ConvertFrom-Json;return $LASTEXITCODE -eq 0 -and $v.major -ge 24 -and $v.arch -eq $arch}catch{return $false}
 }
 $nodePath=$null
 if(Test-Node $portableNode){$nodePath=$portableNode}
 if(-not $nodePath){$systemNode=Get-Command node -ErrorAction SilentlyContinue;if($systemNode -and (Test-Node $systemNode.Source)){$nodePath=$systemNode.Source}}
 if(-not $nodePath){
  Write-Host 'Downloading the official Node.js 24 portable runtime. Internet is required for this step.'
  [Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12
  $downloadDir=Join-Path $root '.runtime\downloads'
  New-Item -ItemType Directory -Path $downloadDir -Force|Out-Null
  $base='https://nodejs.org/dist/latest-v24.x/'
  $sums=(Invoke-WebRequest -Uri ($base+'SHASUMS256.txt') -UseBasicParsing -TimeoutSec 60).Content
  $entry=$sums -split "`n"|Where-Object {$_ -match ('^[a-fA-F0-9]{64}\s+node-v24\.\d+\.\d+-win-'+$arch+'\.zip\s*$')}|Select-Object -First 1
  if(-not $entry){throw 'No matching official Windows runtime was found.'}
  $parts=$entry.Trim() -split '\s+';$expected=$parts[0];$filename=$parts[1]
  $archive=Join-Path $downloadDir $filename
  Invoke-WebRequest -Uri ($base+$filename) -OutFile $archive -UseBasicParsing -TimeoutSec 300
  if((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $expected){throw 'Node.js download failed SHA256 verification. Nothing was installed.'}
  $extract=Join-Path $downloadDir ([IO.Path]::GetFileNameWithoutExtension($filename))
  Expand-Archive -LiteralPath $archive -DestinationPath $extract -Force
  $package=Join-Path $extract ([IO.Path]::GetFileNameWithoutExtension($filename))
  New-Item -ItemType Directory -Path $portableDir -Force|Out-Null
  Copy-Item -LiteralPath (Join-Path $package 'node.exe') -Destination $portableNode -Force
  if(Test-Path -LiteralPath (Join-Path $package 'LICENSE')){Copy-Item -LiteralPath (Join-Path $package 'LICENSE') -Destination (Join-Path $portableDir 'LICENSE') -Force}
  if(-not (Test-Node $portableNode)){throw 'The portable runtime could not be started on this computer.'}
  $nodePath=$portableNode
 }
 Write-Host ('Runtime ready: '+$nodePath)
 & $nodePath --version
 & $nodePath -e "require('node:sqlite'); console.log('SQLite ready')"
 if($LASTEXITCODE -ne 0){throw 'SQLite support is unavailable.'}
 if(-not (Test-Path -LiteralPath '.env')){Copy-Item -LiteralPath '.env.example' -Destination '.env'}
 if(-not $NoLaunch){ & (Join-Path $root 'website.ps1') -Action start;if($LASTEXITCODE -ne 0){exit $LASTEXITCODE} }
 exit 0
}catch{Write-Host $_.Exception.Message -ForegroundColor Red;Write-Host 'Check Internet access, Windows version, and whether the ZIP was fully extracted.';exit 1}
