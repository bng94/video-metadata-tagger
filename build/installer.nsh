; Extra installer page: lets the user choose the desktop and Start menu shortcuts.
; electron-builder includes this file (package.json > build.nsis.include) and calls the macros below.
;
; electron-builder always creates both shortcuts; customInstall then deletes the ones the user
; unticked. A silent install (/S) never shows the page, so it keeps both, as before.

!include nsDialogs.nsh
!include LogicLib.nsh

; Shown after the "Choose install location" page. Only the installer has pages; the uninstaller never reaches this.
!macro customPageAfterChangeDir
  Var vmtDesktopBox
  Var vmtStartMenuBox
  ; "0" when unticked; empty (never shown) counts as ticked.
  Var vmtWantsDesktop
  Var vmtWantsStartMenu

  Page custom vmtShortcutsPageCreate vmtShortcutsPageLeave

  Function vmtShortcutsPageCreate
    ; An update keeps whatever shortcuts the user already has.
    ${if} ${isUpdated}
      Abort
    ${endIf}

    !insertmacro MUI_HEADER_TEXT "Shortcuts" "Choose where you want to open ${PRODUCT_NAME} from."
    nsDialogs::Create 1018
    Pop $0

    ${NSD_CreateCheckbox} 0 0 100% 12u "Create a desktop shortcut"
    Pop $vmtDesktopBox
    ${if} $vmtWantsDesktop != "0"
      ${NSD_Check} $vmtDesktopBox
    ${endIf}

    ${NSD_CreateCheckbox} 0 18u 100% 12u "Add to the Start menu"
    Pop $vmtStartMenuBox
    ${if} $vmtWantsStartMenu != "0"
      ${NSD_Check} $vmtStartMenuBox
    ${endIf}

    ${NSD_CreateLabel} 0 44u 100% 24u "Without either shortcut, you can still open the app from the install folder. Windows Settings > Apps can uninstall it either way."
    Pop $0

    nsDialogs::Show
  FunctionEnd

  Function vmtShortcutsPageLeave
    ${NSD_GetState} $vmtDesktopBox $0
    ${if} $0 == ${BST_CHECKED}
      StrCpy $vmtWantsDesktop "1"
    ${else}
      StrCpy $vmtWantsDesktop "0"
    ${endIf}
    ${NSD_GetState} $vmtStartMenuBox $0
    ${if} $0 == ${BST_CHECKED}
      StrCpy $vmtWantsStartMenu "1"
    ${else}
      StrCpy $vmtWantsStartMenu "0"
    ${endIf}
  FunctionEnd
!macroend

; Runs after the files and both shortcuts are in place.
!macro customInstall
  ${if} $vmtWantsDesktop == "0"
    WinShell::UninstShortcut "$newDesktopLink"
    Delete "$newDesktopLink"
  ${endIf}
  ${if} $vmtWantsStartMenu == "0"
    WinShell::UninstShortcut "$newStartMenuLink"
    Delete "$newStartMenuLink"
    ; "Run Video Metadata Tagger" on the last page opens the app through this; point it at the .exe instead.
    StrCpy $launchLink "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  ${endIf}
  System::Call 'Shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
!macroend
