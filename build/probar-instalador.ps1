# SPDX-License-Identifier: GPL-3.0-or-later
# Copyright 2026 Alevi Peña
# Instala, actualiza y desinstala en modo silencioso. -Anterior es el instalador de la 0.5.0, tal como se publicó. Solo en GitHub Actions: en un equipo real reemplazaría la Liza instalada.
param([string]$Anterior, [string]$Nuevo, [string]$Version)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true') { throw 'Solo se ejecuta en GitHub Actions.' }

$app = "$env:LOCALAPPDATA\Programs\Liza"
$datos = "$env:APPDATA\Liza"
$clave = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\Liza'
$menu = [Environment]::GetFolderPath('Programs'); $escritorio = [Environment]::GetFolderPath('Desktop')

function Assert($ok, $mensaje) { if (-not $ok) { throw "FALLA: $mensaje" }; Write-Host "  bien: $mensaje" }
function Invoke-Silent($exe) {
  $p = Start-Process $exe '/S' -PassThru
  if (-not $p.WaitForExit(120000)) { $p.Kill(); throw "$exe no terminó en 2 minutos" }
  $p.ExitCode
}
# La fecha se lee de cada archivo: en los listados, NTFS actualiza con retraso la de las carpetas.
function Get-DataState { Get-ChildItem $datos -Recurse -Force | Sort-Object FullName | ForEach-Object {
  '{0}|{1}|{2}' -f $_.FullName, [IO.File]::GetLastWriteTimeUtc($_.FullName).Ticks, $(if (-not $_.PSIsContainer) { (Get-FileHash $_.FullName).Hash }) } }
function Assert-Data {
  $cambios = Compare-Object $script:estado @(Get-DataState)
  if ($cambios) { $cambios | Format-Table -AutoSize -Wrap | Out-String | Write-Host }
  Assert (-not $cambios) '%APPDATA%\Liza sigue idéntica'
}
# Cada acceso, una sola vez y con el nombre que corresponde.
function Assert-Links($nombre, $enEscritorio) {
  Assert ((@(Get-ChildItem $menu -Recurse -Filter 'Liza*.lnk').Name -join ',') -eq "$nombre.lnk") "en el menú Inicio solo está «$nombre»"
  $espera = if ($enEscritorio) { "$nombre.lnk" } else { '' }
  Assert ((@(Get-ChildItem $escritorio -Filter 'Liza*.lnk').Name -join ',') -eq $espera) "en el escritorio: «$espera»"
  $destino = (New-Object -ComObject WScript.Shell).CreateShortcut("$menu\$nombre.lnk").TargetPath
  Assert ($destino -eq "$app\Liza.exe") 'el acceso abre Liza.exe'
}
function Assert-Installed($v) {
  Assert (Test-Path "$app\Liza.exe") 'Liza.exe está instalada'
  Assert ((Get-ItemProperty $clave).DisplayVersion -eq $v) "el registro indica la versión $v"
}

Assert (-not (Test-Path $app)) 'el equipo parte sin Liza'
Assert (-not (Test-Path $datos)) 'el equipo parte sin datos de Liza'
New-Item -ItemType Directory "$datos\personal\piezas" | Out-Null
Set-Content "$datos\liza.db" 'base de prueba'
Set-Content "$datos\personal\piezas\wK.svg" 'pieza de prueba'
$estado = @(Get-DataState)

Write-Host 'Instalar la versión anterior'
Assert ((Invoke-Silent $Anterior) -eq 0) 'el instalador termina con código 0'
Assert-Installed '0.5.0'
Assert-Links 'Liza' $true
Assert-Data
Set-Content "$app\sobrante.txt" 'archivo de la versión anterior'

Write-Host 'Actualizar'
Assert ((Invoke-Silent $Nuevo) -eq 0) 'el instalador termina con código 0'
Assert-Installed $Version
Assert-Links 'Liza Chess' $true
Assert ((Get-ItemProperty $clave).DisplayName -eq 'Liza Chess') 'el registro lleva el nombre nuevo'
Assert (-not (Test-Path "$app\sobrante.txt")) 'no quedan archivos de la versión anterior'
Assert ((Get-Item $Nuevo).VersionInfo.FileVersion -eq $Version) "el instalador lleva la versión $Version"
Assert-Data
node "$PSScriptRoot\verificar.js" $app
Assert ($LASTEXITCODE -eq 0) 'lo instalado pasa la verificación del paquete'
node "$PSScriptRoot\probar-arranque.js" "$app\Liza.exe"
Assert ($LASTEXITCODE -eq 0) 'la app instalada abre'
Assert-Data

Write-Host 'Quien no tiene el acceso en el escritorio sigue sin él'
Remove-Item "$escritorio\Liza Chess.lnk"
Assert ((Invoke-Silent $Nuevo) -eq 0) 'el instalador termina con código 0'
Assert-Links 'Liza Chess' $false
Assert ((Invoke-Silent $Anterior) -eq 0) 'vuelve la 0.5.0'
Remove-Item "$escritorio\Liza.lnk"
Assert ((Invoke-Silent $Nuevo) -eq 0) 'el instalador termina con código 0'
Assert-Links 'Liza Chess' $false
Assert-Data

Write-Host 'Con Liza abierta no debe cambiar nada'
$env:LIZA_DATA = "$env:RUNNER_TEMP\liza-abierta"
$liza = Start-Process "$app\Liza.exe" -PassThru
Start-Sleep 5
Assert (-not $liza.HasExited) 'Liza está abierta'
Assert ((Invoke-Silent $Nuevo) -ne 0) 'el instalador se niega'
Assert-Installed $Version
Start-Process "$app\Desinstalar.exe" '/S' -Wait
Start-Sleep 3
Assert (-not $liza.HasExited) 'Liza sigue abierta'
Assert-Installed $Version
taskkill /PID $liza.Id /T /F | Out-Null
Start-Sleep 3
Remove-Item Env:LIZA_DATA

Write-Host 'Desinstalar'
Invoke-Silent "$app\Desinstalar.exe" | Out-Null
# El desinstalador se copia a la carpeta temporal y sigue desde ahí.
for ($i = 0; $i -lt 60 -and ((Test-Path $app) -or (Test-Path $clave)); $i++) { Start-Sleep 1 }
Assert (-not (Test-Path $app)) 'se borró la carpeta de la app'
Assert (-not (Test-Path $clave)) 'se borró la entrada del registro'
Assert (-not (Get-ChildItem $menu, $escritorio -Recurse -Filter 'Liza*.lnk')) 'se borraron los accesos directos'
Assert-Data
