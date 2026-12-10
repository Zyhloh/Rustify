use crate::{App, Player};
use slint::{ComponentHandle, winit_030::WinitWindowAccessor};
use std::{cell::RefCell, ffi::c_void, sync::OnceLock};
use windows_sys::{
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        Graphics::Gdi::{CreateBitmap, DeleteObject},
        System::Com::{CLSCTX_INPROC_SERVER, CoCreateInstance},
        UI::{
            Shell::{DefSubclassProc, SetWindowSubclass},
            WindowsAndMessaging::{CreateIconIndirect, GetSystemMetrics, HICON, ICONINFO, RegisterWindowMessageW, SM_CXSMICON, WM_COMMAND},
        },
    },
    core::GUID,
};

const TASKBAR_LIST: GUID = GUID { data1: 0x56FDF344, data2: 0xFD6D, data3: 0x11D0, data4: [0x95, 0x8A, 0x00, 0x60, 0x97, 0xC9, 0xA0, 0x90] };
const TASKBAR_LIST3: GUID = GUID { data1: 0xEA1AFB91, data2: 0x9E28, data3: 0x4B86, data4: [0x90, 0xE9, 0x9E, 0x9F, 0x8A, 0x5E, 0xEF, 0xAF] };

const HR_INIT: usize = 3;
const ADD_BUTTONS: usize = 15;
const UPDATE_BUTTONS: usize = 16;

const THB_ICON: u32 = 2;
const THB_TOOLTIP: u32 = 4;
const THB_FLAGS: u32 = 8;
const THBF_DISABLED: u32 = 1;
const THBN_CLICKED: usize = 0x1800;

const PREV: u32 = 1;
const TOGGLE: u32 = 2;
const NEXT: u32 = 3;

type Init = unsafe extern "system" fn(*mut c_void) -> i32;
type SetButtons = unsafe extern "system" fn(*mut c_void, HWND, u32, *const ThumbButton) -> i32;

#[repr(C)]
struct ThumbButton {
    mask: u32,
    id: u32,
    bitmap: u32,
    icon: HICON,
    tip: [u16; 260],
    flags: u32,
}

struct Icons {
    prev: HICON,
    play: HICON,
    pause: HICON,
    next: HICON,
}

struct Bar {
    hwnd: HWND,
    list: *mut c_void,
    icons: Icons,
    added: bool,
    shown: Option<(bool, bool)>,
}

thread_local! {
    static BAR: RefCell<Option<Bar>> = const { RefCell::new(None) };
}

static APP: OnceLock<slint::Weak<App>> = OnceLock::new();
static CREATED: OnceLock<u32> = OnceLock::new();

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}

unsafe fn method<T: Copy>(object: *mut c_void, index: usize) -> T {
    unsafe {
        let table = *(object as *const *const *const c_void);
        std::mem::transmute_copy(&*table.add(index))
    }
}

fn light_taskbar() -> bool {
    winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER)
        .open_subkey("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize")
        .and_then(|key| key.get_value::<u32, _>("SystemUsesLightTheme"))
        .is_ok_and(|value| value == 1)
}

fn in_triangle(x: f32, y: f32, tip: f32, base: f32) -> bool {
    let along = (x - base) / (tip - base);
    (0.0..=1.0).contains(&along) && (y - 0.5).abs() <= 0.25 * (1.0 - along)
}

fn in_bar(x: f32, y: f32, left: f32, right: f32) -> bool {
    x >= left && x <= right && (y - 0.5).abs() <= 0.25
}

fn play(x: f32, y: f32) -> bool {
    in_triangle(x, y, 0.78, 0.32)
}

fn pause(x: f32, y: f32) -> bool {
    in_bar(x, y, 0.30, 0.43) || in_bar(x, y, 0.57, 0.70)
}

fn next(x: f32, y: f32) -> bool {
    in_triangle(x, y, 0.64, 0.26) || in_bar(x, y, 0.66, 0.75)
}

fn prev(x: f32, y: f32) -> bool {
    next(1.0 - x, y)
}

fn icon(size: i32, shade: u8, shape: fn(f32, f32) -> bool) -> HICON {
    const SAMPLES: i32 = 4;
    let mut pixels = Vec::with_capacity((size * size * 4) as usize);
    for py in 0..size {
        for px in 0..size {
            let mut hits = 0;
            for sy in 0..SAMPLES {
                for sx in 0..SAMPLES {
                    let x = (px as f32 + (sx as f32 + 0.5) / SAMPLES as f32) / size as f32;
                    let y = (py as f32 + (sy as f32 + 0.5) / SAMPLES as f32) / size as f32;
                    hits += shape(x, y) as i32;
                }
            }
            let alpha = (hits * 255 / (SAMPLES * SAMPLES)) as u32;
            let level = (shade as u32 * alpha / 255) as u8;
            pixels.extend_from_slice(&[level, level, level, alpha as u8]);
        }
    }
    let mask = vec![0u8; (((size + 15) / 16) * 2 * size) as usize];
    unsafe {
        let color = CreateBitmap(size, size, 1, 32, pixels.as_ptr().cast());
        let mono = CreateBitmap(size, size, 1, 1, mask.as_ptr().cast());
        let info = ICONINFO { fIcon: 1, xHotspot: 0, yHotspot: 0, hbmMask: mono, hbmColor: color };
        let icon = CreateIconIndirect(&info);
        DeleteObject(color);
        DeleteObject(mono);
        icon
    }
}

fn button(id: u32, icon: HICON, tip: &str, enabled: bool) -> ThumbButton {
    let mut text = [0u16; 260];
    for (slot, unit) in text.iter_mut().zip(tip.encode_utf16().take(259)) {
        *slot = unit;
    }
    ThumbButton { mask: THB_ICON | THB_TOOLTIP | THB_FLAGS, id, bitmap: 0, icon, tip: text, flags: if enabled { 0 } else { THBF_DISABLED } }
}

fn created_message() -> u32 {
    *CREATED.get_or_init(|| unsafe { RegisterWindowMessageW(wide("TaskbarButtonCreated").as_ptr()) })
}

fn press(id: u32) {
    let Some(weak) = APP.get() else { return };
    let _ = weak.upgrade_in_event_loop(move |app| {
        let player = app.global::<Player>();
        match id {
            PREV => player.invoke_prev(),
            TOGGLE => player.invoke_toggle(),
            NEXT => player.invoke_next(),
            _ => {}
        }
    });
}

unsafe extern "system" fn hook(hwnd: HWND, message: u32, wparam: WPARAM, lparam: LPARAM, _id: usize, _data: usize) -> LRESULT {
    if message == WM_COMMAND && (wparam >> 16) & 0xffff == THBN_CLICKED {
        press((wparam & 0xffff) as u32);
        return 0;
    }
    if message == created_message() {
        BAR.with(|bar| {
            if let Ok(mut bar) = bar.try_borrow_mut()
                && let Some(bar) = bar.as_mut()
            {
                bar.added = false;
                bar.shown = None;
            }
        });
    }
    unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
}

fn handle(app: &App) -> Option<HWND> {
    use slint::winit_030::winit::raw_window_handle::{HasWindowHandle, RawWindowHandle};
    app.window()
        .with_winit_window(|window| match window.window_handle().map(|handle| handle.as_raw()) {
            Ok(RawWindowHandle::Win32(win)) => Some(win.hwnd.get() as HWND),
            _ => None,
        })
        .flatten()
}

fn attach(app: &App) -> Option<Bar> {
    let hwnd = handle(app)?;
    let mut list = std::ptr::null_mut();
    unsafe {
        if CoCreateInstance(&TASKBAR_LIST, std::ptr::null_mut(), CLSCTX_INPROC_SERVER, &TASKBAR_LIST3, &mut list) < 0 || list.is_null() {
            return None;
        }
        if method::<Init>(list, HR_INIT)(list) < 0 {
            return None;
        }
        created_message();
        SetWindowSubclass(hwnd, Some(hook), 1, 0);
    }
    let _ = APP.set(app.as_weak());
    let size = unsafe { GetSystemMetrics(SM_CXSMICON) }.max(16);
    let shade = if light_taskbar() { 0x1f } else { 0xff };
    let icons = Icons { prev: icon(size, shade, prev), play: icon(size, shade, play), pause: icon(size, shade, pause), next: icon(size, shade, next) };
    Some(Bar { hwnd, list, icons, added: false, shown: None })
}

pub fn sync(app: &App) {
    BAR.with(|slot| {
        let Ok(mut slot) = slot.try_borrow_mut() else { return };
        if slot.is_none() {
            if !app.window().is_visible() {
                return;
            }
            *slot = attach(app);
        }
        let Some(bar) = slot.as_mut() else { return };
        let player = app.global::<Player>();
        let state = (player.get_playing(), player.get_has_track());
        if bar.added && bar.shown == Some(state) {
            return;
        }
        let (playing, enabled) = state;
        let buttons = [
            button(PREV, bar.icons.prev, "Previous", enabled),
            button(TOGGLE, if playing { bar.icons.pause } else { bar.icons.play }, if playing { "Pause" } else { "Play" }, enabled),
            button(NEXT, bar.icons.next, "Next", enabled),
        ];
        let index = if bar.added { UPDATE_BUTTONS } else { ADD_BUTTONS };
        let result = unsafe { method::<SetButtons>(bar.list, index)(bar.list, bar.hwnd, buttons.len() as u32, buttons.as_ptr()) };
        if result >= 0 {
            bar.added = true;
            bar.shown = Some(state);
        } else if !bar.added {
            bar.added = unsafe { method::<SetButtons>(bar.list, UPDATE_BUTTONS)(bar.list, bar.hwnd, buttons.len() as u32, buttons.as_ptr()) } >= 0;
            bar.shown = bar.added.then_some(state);
        }
    });
}
