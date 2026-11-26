// From the Lammy 10K kit. Change it there, not here.
/** macOS draws its own three window buttons, at the left. Everywhere else the program draws them, at the right. */
export const isMac = typeof navigator !== 'undefined' && /Macintosh|Mac OS X/.test(navigator.userAgent)
