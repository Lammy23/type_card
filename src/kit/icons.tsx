// This program's own icon set, originally from the Lammy 10K kit's ui/icons.tsx. One icon means one thing everywhere: a check is Done, a flag is Give up, a pencil is Edit, a bin is Delete.
import './icons.css'
import type { ButtonHTMLAttributes, ReactNode } from 'react'

/**
 * Small line icons for buttons, drawn on a 16 pixel grid in the text colour.
 * A button that shows only an icon still says what it does: to a screen
 * reader through its label, and to the pointer through its title, with its key.
 */

const PATHS = {
  pause: <path d="M5.5 3.5v9M10.5 3.5v9" />,
  resume: <path d="M5 3.2v9.6L12.5 8z" strokeLinejoin="round" />,
  done: <path d="M3 8.5l3.2 3.2L13 4.8" strokeLinejoin="round" />,
  giveUp: <path d="M4 13.5V2.5M4 3h7.5l-1.8 2.75L11.5 8.5H4" strokeLinejoin="round" />,
  focus: <path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" />,
  notes: <path d="M4 2.5h5.5l2.5 2.5v8.5H4zM6.5 7.5h3M6.5 10h3" strokeLinejoin="round" />,
  edit: <path d="M10.5 2.8l2.7 2.7-7.7 7.7H2.8v-2.7z" strokeLinejoin="round" />,
  park: <path d="M2.5 5.5h11v8h-11zM2 2.5h12v3H2zM6.5 8.5h3" strokeLinejoin="round" />,
  bringBack: <path d="M6 3.5L2.5 7 6 10.5M2.5 7h7a3.25 3.25 0 0 1 0 6.5H8" strokeLinejoin="round" />,
  delete: <path d="M2.5 4h11M6 4V2.5h4V4M4 4l.7 9.5h6.6L12 4" strokeLinejoin="round" />,
  bet: <path d="M8 2.5v11M2.5 8h11" />,
  start: <path d="M5 3.2v9.6L12.5 8z" strokeLinejoin="round" />,
  keep: <path d="M4.5 2.5h7v11L8 10.5l-3.5 3z" strokeLinejoin="round" />,
  outline: <path d="M2.5 4h1M6 4h7.5M4.5 8h1M8 8h5.5M4.5 12h1M8 12h5.5" />,
  write: <path d="M2.5 4h11M2.5 8h11M2.5 12h7" />,
  swap: <path d="M3 5.5h9.5L10 3M13 10.5H3.5L6 13" strokeLinejoin="round" />,
  search: <path d="M7 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM10.6 10.6l3 3" />,
  ticket: <path d="M2.5 4.5h11v2a1.5 1.5 0 0 0 0 3v2h-11v-2a1.5 1.5 0 0 0 0-3zM6.5 4.5v7" strokeLinejoin="round" />,
  handOver: <path d="M2.5 8h8M8 5l3 3-3 3M13.5 3.5v9" strokeLinejoin="round" />,
  moveUp: <path d="M8 13V3M3.75 7.25 8 3l4.25 4.25" strokeLinejoin="round" />,
  moveDown: <path d="M8 3v10M3.75 8.75 8 13l4.25-4.25" strokeLinejoin="round" />,
  settings: <path d="M12.72 6.36L14.45 6.59V9.41L12.72 9.64L12.5 10.18L13.56 11.56L11.56 13.56L10.18 12.5L9.64 12.72L9.41 14.45H6.59L6.36 12.72L5.82 12.5L4.44 13.56L2.44 11.56L3.5 10.18L3.28 9.64L1.55 9.41V6.59L3.28 6.36L3.5 5.82L2.44 4.44L4.44 2.44L5.82 3.5L6.36 3.28L6.59 1.55H9.41L9.64 3.28L10.18 3.5L11.56 2.44L13.56 4.44L12.5 5.82zM8 10.1a2.1 2.1 0 1 0 0-4.2 2.1 2.1 0 0 0 0 4.2z" strokeLinejoin="round" />,
} as const satisfies Record<string, ReactNode>

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  )
}

/**
 * A button that shows an icon in place of words. `label` is what it does,
 * and `keys` the key that does the same, shown with it under the pointer.
 */
export function IconButton({ icon, label, keys, className = 'btn btn-icon', ...rest }: { icon: IconName; label: string; keys?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'>) {
  return (
    <button type="button" className={className} aria-label={label} title={keys ? `${label} (${keys})` : label} {...rest}>
      <Icon name={icon} />
    </button>
  )
}
