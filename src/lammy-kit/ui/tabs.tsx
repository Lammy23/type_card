// From the Lammy 10K kit. Change it there, not here.
// The shadcn/ui Tabs (Radix), the kit's copy, drawn with the program's .tabs and .tab rules.
import * as TabsPrimitive from '@radix-ui/react-tabs'
import type { ComponentProps } from 'react'

export const Tabs = TabsPrimitive.Root

export function TabsList({ className, ...props }: ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={['tabs', className].filter(Boolean).join(' ')} {...props} />
}

export function TabsTrigger({ className, ...props }: ComponentProps<typeof TabsPrimitive.Trigger>) {
  return <TabsPrimitive.Trigger className={['tab', className].filter(Boolean).join(' ')} {...props} />
}

export function TabsContent({ className, ...props }: ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={className} {...props} />
}
