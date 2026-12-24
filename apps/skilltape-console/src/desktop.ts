// The Swift and Electron hosts set the same flag before the UI boots.
export function nativeWorkspace() {
  return (window as Window & { __NATIVE_WORKSPACE__?: boolean }).__NATIVE_WORKSPACE__ === true
}

export function shortcut(key: string) {
  return (nativeWorkspace() && navigator.platform.startsWith('Mac') ? '⌘ ' : 'Ctrl ') + key
}
