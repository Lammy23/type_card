// From the Lammy 10K kit. Change it there, not here.
// Adapted from shadcn/ui Native Select for desktop field styles.
import type { ComponentProps } from 'react'

export function NativeSelect(props: ComponentProps<'select'>) {
  return <select data-slot="native-select" {...props} />
}
