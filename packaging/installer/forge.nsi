; FORGE per-user installer (no administrator rights). Build:
; Build with packaging/build-installer.sh to generate the uninstall file manifest.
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
!include "FileFunc.nsh"
!include "${UNINSTALL_FILES}"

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
!define MUI_DIRECTORYPAGE_TEXT_TOP "Оберіть нову або порожню теку з назвою FORGE."
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Ukrainian"

Function .onInit
  ReadRegStr $0 HKCU "Software\FORGE" "InstallDir"
  ${If} $0 == ""
    Return
  ${EndIf}

  ; A stale registry key is safe to replace only when no files remain.
  ${DirState} "$0" $1
  ${If} $1 == 1
    ${If} ${FileExists} "$0\Uninstall.exe"
      MessageBox MB_OK|MB_ICONSTOP "Спочатку закрийте FORGE та видаліть попередню версію." /SD IDOK
    ${Else}
      MessageBox MB_OK|MB_ICONSTOP "У теці попередньої версії залишилися файли: $0. Скористайтеся розділом відновлення в інструкції з пакування." /SD IDOK
    ${EndIf}
    SetErrorLevel 1
    Abort
  ${EndIf}
FunctionEnd

Function .onVerifyInstDir
  StrCpy $0 $INSTDIR 6 -6
  ${If} $0 != "\FORGE"
    Abort
  ${EndIf}
  ; A new folder or an existing empty one is accepted; a folder with any content is not.
  ${DirState} "$INSTDIR" $1
  ${If} $1 == 1
    Abort
  ${EndIf}
FunctionEnd

Function RollbackNewInstall
  SetOutPath "$TEMP"
  !insertmacro ForgeRemovePayloadFiles
  !insertmacro ForgeRemoveEmptyPayloadDirectories
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  MessageBox MB_OK|MB_ICONSTOP "Не вдалося записати файли FORGE." /SD IDOK
  SetErrorLevel 1
  Abort
FunctionEnd

Function un.onInit
  ReadRegStr $0 HKCU "Software\FORGE" "InstallDir"
  ${If} $0 == ""
  ${OrIf} $0 != $INSTDIR
    MessageBox MB_OK|MB_ICONSTOP "Невірна тека встановлення: $INSTDIR"
    Abort
  ${EndIf}

  nsExec::ExecToStack /TIMEOUT=5000 '"$SYSDIR\tasklist.exe" /FI "IMAGENAME eq FORGE.exe" /FO CSV /NH'
  Pop $0
  Pop $1
  StrCpy $1 $1 11
  ; If tasklist cannot run, continue: a locked file makes the uninstall stop and keep itself registered (see below).
  ${If} $0 == "0"
  ${AndIf} $1 == '"FORGE.exe"'
    MessageBox MB_OK|MB_ICONSTOP "Закрийте FORGE перед видаленням і спробуйте ще раз." /SD IDOK
    SetErrorLevel 1
    Abort
  ${EndIf}
FunctionEnd

Section "FORGE"
  ; The directory page can be skipped or the installer can be run silently.
  Call .onVerifyInstDir
  ClearErrors
  SetOverwrite try
  SetOutPath "$INSTDIR"
  ${If} ${Errors}
    Call RollbackNewInstall
  ${EndIf}
  File /r "${STAGE}/*"
  ${If} ${Errors}
    Call RollbackNewInstall
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  ${If} ${Errors}
    Call RollbackNewInstall
  ${EndIf}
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
  ClearErrors
  !insertmacro ForgeRemovePayloadFiles
  IfErrors uninstall_failed
  Delete "$INSTDIR\Uninstall.exe"
  IfErrors uninstall_failed
  !insertmacro ForgeRemoveEmptyPayloadDirectories
  RMDir "$INSTDIR"
  Delete "$DESKTOP\FORGE.lnk"
  Delete "$SMPROGRAMS\FORGE\FORGE.lnk"
  Delete "$SMPROGRAMS\FORGE\Видалити FORGE.lnk"
  RMDir "$SMPROGRAMS\FORGE"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FORGE"
  DeleteRegKey HKCU "Software\FORGE"
  Goto uninstall_done

  uninstall_failed:
    MessageBox MB_OK|MB_ICONSTOP "Не вдалося видалити файли FORGE. Закрийте програми, які їх використовують, і повторіть видалення." /SD IDOK
    SetErrorLevel 1
    Abort
  uninstall_done:
SectionEnd
