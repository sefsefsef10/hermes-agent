import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { storedBoolean } from '@/lib/storage'

import { $closeToTray, initialCloseToTrayPreference, setCloseToTray } from './close-to-tray'

const KEY = 'hermes.desktop.closeToTray.v1'
const desktopWindow = window as unknown as { hermesDesktop?: Window['hermesDesktop'] }
const initialHermesDesktop = desktopWindow.hermesDesktop
const setCloseToTrayBridge = vi.fn()

beforeEach(() => {
  desktopWindow.hermesDesktop = { setCloseToTray: setCloseToTrayBridge } as unknown as Window['hermesDesktop']
  setCloseToTray(true)
  setCloseToTrayBridge.mockClear()
})

afterEach(() => {
  desktopWindow.hermesDesktop = initialHermesDesktop
})

describe('close-to-tray store', () => {
  it('uses the main-process preference over a stale renderer copy', () => {
    expect(initialCloseToTrayPreference(false, true)).toBe(false)
    expect(initialCloseToTrayPreference(true, false)).toBe(true)
    expect(initialCloseToTrayPreference(undefined, false)).toBe(false)
  })

  it('persists the preference and mirrors it to the main process', () => {
    setCloseToTray(false)
    expect($closeToTray.get()).toBe(false)
    expect(storedBoolean(KEY, true)).toBe(false)
    expect(setCloseToTrayBridge).toHaveBeenLastCalledWith(false)

    setCloseToTray(true)
    expect(storedBoolean(KEY, false)).toBe(true)
    expect(setCloseToTrayBridge).toHaveBeenLastCalledWith(true)
  })
})
