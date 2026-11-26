// From the Lammy 10K kit. Change it there, not here.
// The shadcn/ui Switch (Radix), the kit's copy, drawn with the program's .switch rules.
import * as SwitchPrimitive from '@radix-ui/react-switch'
import type { ComponentProps } from 'react'

/** A switch with its state in words beside it, as the settings and the answer list show it. */
export function Switch({ checked, onCheckedChange, labels = ['Off', 'On'], className, ...props }: Omit<ComponentProps<typeof SwitchPrimitive.Root>, 'children'> & { labels?: [off: string, on: string] }) {
  return (
    <SwitchPrimitive.Root checked={checked} onCheckedChange={onCheckedChange} className={['switch', className].filter(Boolean).join(' ')} {...props}>
      <span className="switch-knob" />
      <span className="switch-label">{checked ? labels[1] : labels[0]}</span>
    </SwitchPrimitive.Root>
  )
}
