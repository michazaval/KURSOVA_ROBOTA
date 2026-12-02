; FORGE per-user installer (no administrator rights). Build:
;   makensis -DSTAGE=<dir with FORGE.exe, jre/, api/, resources/> -DVERSION=0.1-preview -DOUTFILE=FORGE-Setup.exe forge.nsi
Unicode true
!ifndef STAGE
  !error "pass -DSTAGE=<portable stage directory>"
!endif
!ifndef VERSION
  !define VERSION "0.0.0"
!endif
!ifndef OUTFILE
  !define OUTFILE "FORGE-Setup.exe"
!endif

!include "MUI2.nsh"
!include "LogicLib.nsh"

Name "FORGE"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\FORGE"
InstallDirRegKey HKCU "Software\FORGE" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "FORGE ${VERSION}"

!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\FORGE.exe"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Ukrainian"

; The uninstaller removes the whole install directory, so the directory must be a dedicated "...\FORGE" folder.
Function .onVerifyInstDir
  StrCpy $0 $INSTDIR 6 -6
  ${If} $0 != "\FORGE"
    Abort
  ${EndIf}
FunctionEnd

Function un.onInit
  StrCpy $0 $INSTDIR 6 -6
  ${If} $0 != "\FORGE"
    MessageBox MB_OK|MB_ICONSTOP "Невірна тека встановлення: $INSTDIR"
    Abort
  ${EndIf}
FunctionEnd

Section "FORGE"
  SetOutPath "$INSTDIR"
  File /r "${STAGE}/*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\FORGE.lnk" "$INSTDIR\FORGE.exe"
  CreateDirectory "$SMPROGRAMS\FORGE"
  CreateShortcut "$SMPROGRAMS\FORGE\FORGE.lnk" "$INSTDIR\FORGE.exe"
  CreateShortcut "$SMPROGRAMS\FORGE\Видалити FORGE.lnk" "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\FORGE" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FORGE" "DisplayName" "FORGE"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FORGE" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FORGE" "Publisher" "FORGE"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FORGE" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FORGE" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FORGE" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FORGE" "NoRepair" 1
SectionEnd

Section "Uninstall"
  ; User data (builds, imported prices) lives in %APPDATA%\forge and is intentionally kept.
  Delete "$DESKTOP\FORGE.lnk"
  Delete "$SMPROGRAMS\FORGE\FORGE.lnk"
  Delete "$SMPROGRAMS\FORGE\Видалити FORGE.lnk"
  RMDir "$SMPROGRAMS\FORGE"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FORGE"
  DeleteRegKey HKCU "Software\FORGE"
SectionEnd
