; SPDX-License-Identifier: GPL-3.0-or-later
; Copyright 2026 Alevi Peña
; Instalador de Liza para Windows (NSIS 3).
; makensis -DVERSION=0.2.0 -DORIGEN=ruta\Liza-win32-x64 -DSALIDA=Liza-Instalador.exe instalador.nsi
; Instala solo para el usuario actual: no pide permisos de administrador.
Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"

!define CLAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\Liza"

Name "Liza"
OutFile "${SALIDA}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "Liza ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Liza"
VIAddVersionKey "FileDescription" "Instalador de Liza"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "Alevi Peña"

!define MUI_ICON "icono.ico"
!define MUI_UNICON "icono.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Instalar Liza ${VERSION}"
!define MUI_WELCOMEPAGE_TEXT "Torneos de motores de ajedrez.$\r$\n$\r$\nSi ya tienes Liza instalada, se actualizará. Tus motores, torneos y partidas se conservan."
!define MUI_COMPONENTSPAGE_NODESC
!define MUI_FINISHPAGE_RUN "$INSTDIR\Liza.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir Liza"
!define MUI_UNCONFIRMPAGE_TEXT_TOP "Se quitará Liza de este equipo. Tus torneos y partidas no se borran."

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Spanish"

; Un .exe en uso no se puede abrir para escritura.
!macro EsperarCierre
  ${Do}
    ${IfNot} ${FileExists} "$INSTDIR\Liza.exe"
      ${ExitDo}
    ${EndIf}
    ClearErrors
    FileOpen $0 "$INSTDIR\Liza.exe" a
    ${IfNot} ${Errors}
      FileClose $0
      ${ExitDo}
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Liza está abierta. Ciérrala y presiona Reintentar." /SD IDCANCEL IDRETRY +2
    Abort
  ${Loop}
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "Liza necesita Windows de 64 bits." /SD IDOK
    Abort
  ${EndIf}
  ; Carpeta fija, para que actualizar y desinstalar nunca borren otra cosa.
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\Liza"
FunctionEnd

Section "Liza (obligatorio)"
  SectionIn RO
  !insertmacro EsperarCierre
  RMDir /r "$INSTDIR"
  SetOutPath "$INSTDIR"
  File /r "${ORIGEN}/*.*"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  CreateShortcut "$SMPROGRAMS\Liza.lnk" "$INSTDIR\Liza.exe"
  WriteRegStr HKCU "${CLAVE}" "DisplayName" "Liza"
  WriteRegStr HKCU "${CLAVE}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${CLAVE}" "Publisher" "Alevi Peña"
  WriteRegStr HKCU "${CLAVE}" "DisplayIcon" "$INSTDIR\Liza.exe"
  WriteRegStr HKCU "${CLAVE}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${CLAVE}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegStr HKCU "${CLAVE}" "QuietUninstallString" '"$INSTDIR\Desinstalar.exe" /S'
  WriteRegDWORD HKCU "${CLAVE}" "NoModify" 1
  WriteRegDWORD HKCU "${CLAVE}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${CLAVE}" "EstimatedSize" "$0"
SectionEnd

Section "Acceso directo en el escritorio"
  CreateShortcut "$DESKTOP\Liza.lnk" "$INSTDIR\Liza.exe"
SectionEnd

Section "Uninstall"
  !insertmacro EsperarCierre
  ${If} ${FileExists} "$INSTDIR\resources\app.asar"
    RMDir /r "$INSTDIR"
  ${EndIf}
  Delete "$SMPROGRAMS\Liza.lnk"
  Delete "$DESKTOP\Liza.lnk"
  DeleteRegKey HKCU "${CLAVE}"
SectionEnd
