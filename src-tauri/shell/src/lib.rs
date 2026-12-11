//! "Comprimir con Livi" en el menú del clic derecho de Windows 11.
//!
//! Windows carga esta DLL dentro del paquete (ver `windows.fileExplorerContextMenus`
//! en el manifiesto). Al elegir el ítem, abre Livi con los archivos y la orden de
//! comprimir; todo el trabajo lo hace la app.
#![cfg(windows)]

use std::ffi::c_void;
use std::path::PathBuf;
use std::sync::atomic::{AtomicIsize, Ordering};

use windows::Win32::Foundation::{
    CLASS_E_CLASSNOTAVAILABLE, CLASS_E_NOAGGREGATION, E_NOTIMPL, E_POINTER, HINSTANCE, S_FALSE,
};
use windows::Win32::Globalization::GetUserDefaultUILanguage;
use windows::Win32::System::Com::{CoTaskMemFree, IBindCtx, IClassFactory, IClassFactory_Impl};
use windows::Win32::System::LibraryLoader::GetModuleFileNameW;
use windows::Win32::System::SystemServices::DLL_PROCESS_ATTACH;
use windows::Win32::UI::Shell::{
    ECF_DEFAULT, ECS_ENABLED, IEnumExplorerCommand, IExplorerCommand, IExplorerCommand_Impl,
    IShellItemArray, SHStrDupW, SIGDN_FILESYSPATH,
};
use windows_core::{BOOL, GUID, HRESULT, HSTRING, IUnknown, Interface, PWSTR, Ref, implement};

/// El mismo valor va en `AppxManifest.xml` (com:Class y desktop5:Verb).
pub const CLSID_COMPRESS: GUID = GUID::from_u128(0xFC7F31C5_4570_4ED8_81EF_2D6833519CD2);

/// Orden que la app entiende: abrir los archivos y comprimirlos.
const COMPRESS_FLAG: &str = "--compress";

static MODULE: AtomicIsize = AtomicIsize::new(0);

#[unsafe(no_mangle)]
extern "system" fn DllMain(module: HINSTANCE, reason: u32, _: *mut c_void) -> BOOL {
    if reason == DLL_PROCESS_ATTACH {
        MODULE.store(module.0 as isize, Ordering::Relaxed);
    }
    true.into()
}

/// `livi.exe`, al lado de esta DLL en la carpeta del paquete.
fn app_path() -> Option<PathBuf> {
    let mut buffer = [0u16; 1024];
    let module = HINSTANCE(MODULE.load(Ordering::Relaxed) as *mut c_void);
    let length = unsafe { GetModuleFileNameW(Some(module.into()), &mut buffer) } as usize;
    if length == 0 {
        return None;
    }
    let dll = PathBuf::from(String::from_utf16_lossy(&buffer[..length]));
    Some(dll.with_file_name("livi.exe"))
}

fn spanish() -> bool {
    // El idioma principal está en los 10 bits bajos; 0x0A es español.
    let language = unsafe { GetUserDefaultUILanguage() };
    language & 0x3ff == 0x0a
}

fn shell_string(text: &str) -> windows_core::Result<PWSTR> {
    unsafe { SHStrDupW(&HSTRING::from(text)) }
}

fn paths_of(items: &IShellItemArray) -> windows_core::Result<Vec<String>> {
    let count = unsafe { items.GetCount()? };
    let mut paths = Vec::with_capacity(count as usize);
    for index in 0..count {
        let item = unsafe { items.GetItemAt(index)? };
        let name = unsafe { item.GetDisplayName(SIGDN_FILESYSPATH)? };
        let path = unsafe { name.to_string() }.unwrap_or_default();
        unsafe { CoTaskMemFree(Some(name.0 as *const c_void)) };
        if !path.is_empty() {
            paths.push(path);
        }
    }
    Ok(paths)
}

#[implement(IExplorerCommand)]
struct CompressCommand;

impl IExplorerCommand_Impl for CompressCommand_Impl {
    fn GetTitle(&self, _: Ref<IShellItemArray>) -> windows_core::Result<PWSTR> {
        shell_string(if spanish() {
            "Comprimir con Livi"
        } else {
            "Compress with Livi"
        })
    }

    fn GetIcon(&self, _: Ref<IShellItemArray>) -> windows_core::Result<PWSTR> {
        let app = app_path().ok_or(E_NOTIMPL)?;
        shell_string(&format!("{},0", app.display()))
    }

    fn GetToolTip(&self, _: Ref<IShellItemArray>) -> windows_core::Result<PWSTR> {
        Err(E_NOTIMPL.into())
    }

    fn GetCanonicalName(&self) -> windows_core::Result<GUID> {
        Ok(CLSID_COMPRESS)
    }

    fn GetState(&self, _: Ref<IShellItemArray>, _: BOOL) -> windows_core::Result<u32> {
        Ok(ECS_ENABLED.0 as u32)
    }

    fn Invoke(&self, items: Ref<IShellItemArray>, _: Ref<IBindCtx>) -> windows_core::Result<()> {
        let items = items.ok()?;
        let paths = paths_of(items)?;
        let app = app_path().ok_or(E_NOTIMPL)?;
        // Livi es de instancia única: si ya está abierta, recibe los archivos ahí.
        std::process::Command::new(app)
            .arg(COMPRESS_FLAG)
            .args(paths)
            .spawn()
            .map(|_| ())
            .map_err(|_| E_NOTIMPL.into())
    }

    fn GetFlags(&self) -> windows_core::Result<u32> {
        Ok(ECF_DEFAULT.0 as u32)
    }

    fn EnumSubCommands(&self) -> windows_core::Result<IEnumExplorerCommand> {
        Err(E_NOTIMPL.into())
    }
}

#[implement(IClassFactory)]
struct Factory;

impl IClassFactory_Impl for Factory_Impl {
    fn CreateInstance(
        &self,
        outer: Ref<IUnknown>,
        riid: *const GUID,
        object: *mut *mut c_void,
    ) -> windows_core::Result<()> {
        if object.is_null() {
            return Err(E_POINTER.into());
        }
        unsafe { *object = std::ptr::null_mut() };
        if outer.is_some() {
            return Err(CLASS_E_NOAGGREGATION.into());
        }
        let command: IExplorerCommand = CompressCommand.into();
        unsafe { command.query(riid, object).ok() }
    }

    fn LockServer(&self, _: BOOL) -> windows_core::Result<()> {
        Ok(())
    }
}

/// # Safety
/// La llama COM con punteros válidos.
#[unsafe(no_mangle)]
pub unsafe extern "system" fn DllGetClassObject(
    class: *const GUID,
    riid: *const GUID,
    object: *mut *mut c_void,
) -> HRESULT {
    if class.is_null() || riid.is_null() || object.is_null() {
        return E_POINTER;
    }
    unsafe { *object = std::ptr::null_mut() };
    if unsafe { *class } != CLSID_COMPRESS {
        return CLASS_E_CLASSNOTAVAILABLE;
    }
    let factory: IClassFactory = Factory.into();
    unsafe { factory.query(riid, object) }
}

#[unsafe(no_mangle)]
pub extern "system" fn DllCanUnloadNow() -> HRESULT {
    // Que Windows decida cuándo descargarla: el ítem se usa seguido.
    S_FALSE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn factory_builds_the_command_and_it_has_a_title() {
        let mut object = std::ptr::null_mut();
        let status =
            unsafe { DllGetClassObject(&CLSID_COMPRESS, &IClassFactory::IID, &mut object) };
        assert!(status.is_ok());
        let factory = unsafe { IClassFactory::from_raw(object) };
        let command: IExplorerCommand = unsafe { factory.CreateInstance(None) }.unwrap();
        let title = unsafe { command.GetTitle(None) }.unwrap();
        let text = unsafe { title.to_string() }.unwrap();
        unsafe { CoTaskMemFree(Some(title.0 as *const c_void)) };
        assert!(text.ends_with("Livi"));
    }

    #[test]
    fn unknown_classes_are_refused() {
        let mut object = std::ptr::null_mut();
        let other = GUID::from_u128(1);
        let status = unsafe { DllGetClassObject(&other, &IClassFactory::IID, &mut object) };
        assert_eq!(status, CLASS_E_CLASSNOTAVAILABLE);
        assert!(object.is_null());
    }
}
