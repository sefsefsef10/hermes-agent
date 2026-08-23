export interface CloseToTrayPreference {
  enabled?: boolean
}

export interface CloseToTrayDecision {
  appQuitting: boolean
  enabled: boolean
  platform: NodeJS.Platform
}

/** Missing or malformed preferences retain the shipped enabled-by-default behavior. */
export function closeToTrayEnabled(preference: CloseToTrayPreference | null | undefined): boolean {
  return preference?.enabled !== false
}

/** macOS already keeps closed apps in the Dock; tray-close is for Windows/Linux. */
export function shouldHideMainWindowOnClose({ appQuitting, enabled, platform }: CloseToTrayDecision): boolean {
  return !appQuitting && enabled && platform !== 'darwin'
}
