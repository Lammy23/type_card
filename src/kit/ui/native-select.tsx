// Adapted from shadcn/ui Native Select for the existing desktop field styles.
import type { ComponentProps } from 'react'

export function NativeSelect(props: ComponentProps<'select'>) {
  return <select data-slot="native-select" {...props} />
}
