// The shadcn/ui Input, this program's own copy. Fields are drawn by the .field and .setting rules in the stylesheets.
import type { ComponentProps } from 'react'

export function Input({ type = 'text', ...props }: ComponentProps<'input'>) {
  return <input type={type} {...props} />
}
