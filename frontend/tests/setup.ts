import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach, vi } from 'vitest'

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (media: string) => ({
    media, matches: false, addEventListener() {}, removeEventListener() {},
  }),
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  sessionStorage.clear()
  vi.unstubAllGlobals()
})

Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
  writable: true,
  value(this: HTMLDialogElement) { this.setAttribute('open', '') },
})

// jsdom does not lay out text. CodeMirror still queries range geometry.
Object.assign(Range.prototype, {
  getClientRects: () => [],
  getBoundingClientRect: () => new DOMRect(),
})
