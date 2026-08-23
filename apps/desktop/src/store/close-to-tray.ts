/** Device-local preference for hiding the primary window in the system tray. */

import { atom } from 'nanostores'

import { persistBoolean, storedBoolean } from '@/lib/storage'

const KEY = 'hermes.desktop.closeToTray.v1'

export function initialCloseToTrayPreference(mainPreference: boolean | undefined, storedPreference: boolean): boolean {
  return mainPreference ?? storedPreference
}

export const $closeToTray = atom<boolean>(
  typeof window === 'undefined'
    ? true
    : initialCloseToTrayPreference(window.hermesDesktop?.closeToTrayEnabled, storedBoolean(KEY, true))
)

export function setCloseToTray(on: boolean): void {
  $closeToTray.set(on)
}

if (typeof window !== 'undefined') {
  $closeToTray.subscribe(on => {
    persistBoolean(KEY, on)
    window.hermesDesktop?.setCloseToTray?.(on)
  })
}
