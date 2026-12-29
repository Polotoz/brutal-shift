import { shallowRef } from 'vue'

interface KeyboardApi {
  getLayoutMap(): Promise<ReadonlyMap<string, string>>
}

const layout = shallowRef<ReadonlyMap<string, string>>(new Map())

// Chromium only: shows "Z" instead of "W" on AZERTY keyboards. Others get the physical name.
const { keyboard } = navigator as Navigator & { keyboard?: KeyboardApi }
keyboard
  ?.getLayoutMap()
  .then((map) => (layout.value = map))
  .catch((error: unknown) => console.warn('Keyboard layout unavailable.', error))

/** Readable name of a KeyboardEvent.code on the current keyboard. */
export function keyLabel(code: string): string {
  // AZERTY keyboards print "1" and "&" on the same key: the digit is the name players use.
  if (code.startsWith('Digit')) return code.slice(5)
  const printed = layout.value.get(code)
  if (printed) return printed.toUpperCase()
  if (code.startsWith('Mouse')) return `MOUSE ${Number(code.slice(5)) + 1}`
  return code
    .replace(/^Key/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .toUpperCase()
}
