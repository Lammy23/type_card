// From the Lammy 10K kit. Change it there, not here.
// The shadcn/ui Input, the kit's copy. Fields are drawn by the .field and .setting rules in the stylesheets.
import type { ComponentProps } from 'react'

export function Input({ type = 'text', ...props }: ComponentProps<'input'>) {
  return <input type={type} {...props} />
}
