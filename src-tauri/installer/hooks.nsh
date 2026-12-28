; "Abrir con" y "Comprimir con Livi" en la versión que se instala desde GitHub.
; La de la Store declara lo mismo en su manifiesto y no pasa por acá.
; Las claves van en el registro del usuario que instala y se borran al desinstalar.
; No cambian con qué programa se abre cada tipo de archivo.
; Este archivo se incluye antes de que el instalador defina sus nombres: por eso
; ${MAINBINARYNAME} y ${PRODUCTNAME} solo se usan adentro de las macros.

!macro LIVI_OPEN_WITH EXT
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" "${EXT}" ""
!macroend

!macro LIVI_COMPRESS EXT
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXT}\shell\LiviCompress" "" "$R9"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXT}\shell\LiviCompress" "Icon" "$INSTDIR\${MAINBINARYNAME}.exe,0"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXT}\shell\LiviCompress" "MultiSelectModel" "Player"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\${EXT}\shell\LiviCompress\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" --compress "%1"'
  !insertmacro LIVI_OPEN_WITH "${EXT}"
!macroend

!macro LIVI_FORGET EXT
  DeleteRegKey SHCTX "Software\Classes\SystemFileAssociations\${EXT}\shell\LiviCompress"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Push $R9
  StrCpy $R9 "Compress with Livi"
  ; 1034 y 3082: español.
  StrCmp $LANGUAGE 1034 0 +2
    StrCpy $R9 "Comprimir con Livi"
  StrCmp $LANGUAGE 3082 0 +2
    StrCpy $R9 "Comprimir con Livi"

  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "${PRODUCTNAME}"
  ; Los archivos que se abren con Livi llevan una hoja con la marca, no el ícono de la app.
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\DefaultIcon" "" "$INSTDIR\livi-file.ico"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" '"$INSTDIR\${MAINBINARYNAME}.exe" "%1"'

  !insertmacro LIVI_COMPRESS ".pdf"
  !insertmacro LIVI_COMPRESS ".jpg"
  !insertmacro LIVI_COMPRESS ".jpeg"
  !insertmacro LIVI_COMPRESS ".jfif"
  !insertmacro LIVI_COMPRESS ".jpe"
  !insertmacro LIVI_COMPRESS ".png"
  !insertmacro LIVI_COMPRESS ".webp"
  !insertmacro LIVI_COMPRESS ".avif"
  !insertmacro LIVI_COMPRESS ".heic"
  !insertmacro LIVI_COMPRESS ".heif"
  !insertmacro LIVI_COMPRESS ".bmp"
  !insertmacro LIVI_COMPRESS ".gif"
  !insertmacro LIVI_COMPRESS ".tif"
  !insertmacro LIVI_COMPRESS ".tiff"
  !insertmacro LIVI_OPEN_WITH ".txt"
  !insertmacro LIVI_OPEN_WITH ".md"
  !insertmacro LIVI_OPEN_WITH ".csv"
  !insertmacro LIVI_OPEN_WITH ".tsv"
  Pop $R9
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegKey SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  !insertmacro LIVI_FORGET ".pdf"
  !insertmacro LIVI_FORGET ".jpg"
  !insertmacro LIVI_FORGET ".jpeg"
  !insertmacro LIVI_FORGET ".jfif"
  !insertmacro LIVI_FORGET ".jpe"
  !insertmacro LIVI_FORGET ".png"
  !insertmacro LIVI_FORGET ".webp"
  !insertmacro LIVI_FORGET ".avif"
  !insertmacro LIVI_FORGET ".heic"
  !insertmacro LIVI_FORGET ".heif"
  !insertmacro LIVI_FORGET ".bmp"
  !insertmacro LIVI_FORGET ".gif"
  !insertmacro LIVI_FORGET ".tif"
  !insertmacro LIVI_FORGET ".tiff"
!macroend
