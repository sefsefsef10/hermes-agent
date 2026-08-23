import { describe, expect, it } from 'vitest'

import { closeToTrayEnabled, shouldHideMainWindowOnClose } from './close-to-tray'

describe('closeToTrayEnabled', () => {
  it('defaults to enabled when no preference has been saved', () => {
    expect(closeToTrayEnabled(undefined)).toBe(true)
    expect(closeToTrayEnabled(null)).toBe(true)
    expect(closeToTrayEnabled({})).toBe(true)
  })

  it('honors an explicitly disabled preference', () => {
    expect(closeToTrayEnabled({ enabled: false })).toBe(false)
    expect(closeToTrayEnabled({ enabled: true })).toBe(true)
  })
})

describe('shouldHideMainWindowOnClose', () => {
  it('hides a normal Windows close when the preference is enabled', () => {
    expect(
      shouldHideMainWindowOnClose({ appQuitting: false, enabled: true, platform: 'win32' })
    ).toBe(true)
  })

  it('allows the window to close during an explicit app quit', () => {
    expect(
      shouldHideMainWindowOnClose({ appQuitting: true, enabled: true, platform: 'win32' })
    ).toBe(false)
  })

  it('allows a normal close when the preference is disabled', () => {
    expect(
      shouldHideMainWindowOnClose({ appQuitting: false, enabled: false, platform: 'win32' })
    ).toBe(false)
  })

  it('leaves macOS close behavior unchanged', () => {
    expect(
      shouldHideMainWindowOnClose({ appQuitting: false, enabled: true, platform: 'darwin' })
    ).toBe(false)
  })
})
