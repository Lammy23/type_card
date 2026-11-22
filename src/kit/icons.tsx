// This program's icons are Lucide (lucide-react), as the Lammy 10K rules ask: no other set, none drawn by hand.
// One icon means one thing everywhere: a check is Done, a flag is Give up, a pencil is Edit, a bin is Delete.
import './icons.css'
import {
  ArrowDown,
  ArrowUp,
  Archive,
  Bookmark,
  Check,
  ChevronDown,
  ChevronRight,
  CornerUpLeft,
  Copy,
  FileText,
  Flag,
  type LucideIcon,
  ListTree,
  Maximize,
  Minus,
  PanelLeft,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Settings,
  Square,
  Ticket,
  Trash2,
  TextAlignStart,
  ArrowLeftRight,
  LogOut,
  X,
} from 'lucide-react'
import type { ButtonHTMLAttributes } from 'react'
import { Button } from './ui/button.tsx'

const ICONS = {
  pause: Pause,
  resume: Play,
  done: Check,
  giveUp: Flag,
  focus: Maximize,
  notes: FileText,
  edit: Pencil,
  park: Archive,
  bringBack: CornerUpLeft,
  delete: Trash2,
  bet: Plus,
  start: Play,
  keep: Bookmark,
  outline: ListTree,
  write: TextAlignStart,
  swap: ArrowLeftRight,
  search: Search,
  ticket: Ticket,
  handOver: LogOut,
  moveUp: ArrowUp,
  moveDown: ArrowDown,
  settings: Settings,
  more: Plus,
  fewer: Minus,
  minimise: Minus,
  maximise: Square,
  restore: Copy,
  close: X,
  sidebar: PanelLeft,
  fold: ChevronDown,
  unfold: ChevronRight,
} as const satisfies Record<string, LucideIcon>

export type IconName = keyof typeof ICONS

/** A Lucide icon at 16 pixels, in the text colour. */
export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  const Glyph = ICONS[name]
  return <Glyph className="icon" size={size} strokeWidth={1.5} aria-hidden="true" focusable="false" />
}

/**
 * A button that shows an icon in place of words. `label` is what it does,
 * and `keys` the key that does the same, shown with it under the pointer.
 */
export function IconButton({ icon, label, keys, className, ...rest }: { icon: IconName; label: string; keys?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'>) {
  return (
    <Button size="icon" className={className} aria-label={label} title={keys ? `${label} (${keys})` : label} {...rest}>
      <Icon name={icon} />
    </Button>
  )
}
