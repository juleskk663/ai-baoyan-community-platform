param([ValidateSet('start','restart','stop')][string]$Action='start',[switch]$NoBrowser)
$ErrorActionPreference='Stop'
try {
 $projectDir=[System.IO.Path]::GetFullPath($PSScriptRoot)
 $scriptPath=Join-Path $projectDir 'preview.mjs'
 $runtimeDir=Join-Path $projectDir '.local'
 $pidPath=Join-Path $runtimeDir 'server.json'
 $siteUrl='http://127.0.0.1:4317'
 Set-Location -LiteralPath $projectDir
 $nodePath=Join-Path $projectDir '.runtime\node\node.exe'
 if(-not (Test-Path -LiteralPath $nodePath)){$nodePath=(Get-Command node -ErrorAction Stop).Source}
 $ownedProcess=$null
 if(Test-Path -LiteralPath $pidPath){
  $record=Get-Content -LiteralPath $pidPath -Raw -Encoding UTF8|ConvertFrom-Json
  $candidate=if([System.IO.Path]::GetFullPath($record.script) -eq $scriptPath){Get-CimInstance Win32_Process -Filter ('ProcessId = '+[int]$record.pid)}else{$null}
  if($candidate){
   if($candidate.Name -ne 'node.exe' -or -not $candidate.CommandLine.Contains($scriptPath)){throw 'Process ownership cannot be verified. No process was stopped.'}
   $ownedProcess=$candidate
  }
 }
 if($ownedProcess -and $Action -in @('stop','restart')){
  Stop-Process -Id $ownedProcess.ProcessId -ErrorAction Stop
  Wait-Process -Id $ownedProcess.ProcessId -Timeout 10 -ErrorAction SilentlyContinue
  $ownedProcess=$null
 }
 if($Action -eq 'stop'){Write-Host 'Campus website stopped. Your database and files are preserved.';exit 0}
 if(-not $ownedProcess){
  & $nodePath (Join-Path $projectDir 'build.mjs')
  if($LASTEXITCODE -ne 0){throw 'Build failed. Website was not started.'}
  New-Item -ItemType Directory -Path $runtimeDir -Force|Out-Null
  $child=Start-Process -FilePath $nodePath -ArgumentList @('"'+$scriptPath+'"') -WorkingDirectory $projectDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDir 'server-output.log') -RedirectStandardError (Join-Path $runtimeDir 'server-error.log') -PassThru
  $ready=$false
  for($attempt=0;$attempt -lt 20;$attempt++){
   Start-Sleep -Milliseconds 300
   $child.Refresh()
   if($child.HasExited){throw 'Website exited. Check .local/server-error.log; port 4317 may already be in use.'}
   try{if((Invoke-WebRequest -Uri $siteUrl -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200){$ready=$true;break}}catch{}
  }
  if(-not $ready){throw 'Website did not become ready. Check .local/server-error.log.'}
 }
 Write-Host ('Website ready: '+$siteUrl)
 if(-not $NoBrowser){Start-Process $siteUrl}
} catch {Write-Host $_.Exception.Message -ForegroundColor Red;exit 1}
