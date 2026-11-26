// From the Lammy 10K kit. Change it there, not here.
// The shadcn/ui Button, the kit's copy. It carries the house look through the
// program's tokens in its stylesheet (.btn and its variants) in place of Tailwind classes.
import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ButtonHTMLAttributes } from 'react'

export const buttonVariants = cva('', {
  variants: {
    variant: {
      default: 'btn',
      primary: 'btn btn-primary',
      quiet: 'btn btn-quiet',
      danger: 'btn btn-danger',
      /** Chrome such as the titlebar's icons: no border of its own, styled where it sits. */
      chrome: '',
    },
    size: {
      default: '',
      square: 'btn-square',
      icon: 'btn-icon',
    },
  },
  defaultVariants: { variant: 'default', size: 'default' },
})

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

export function Button({ className, variant, size, asChild = false, type = 'button', ...props }: ButtonProps) {
  const classes = [buttonVariants({ variant, size }), className].filter(Boolean).join(' ')
  return asChild ? <Slot className={classes} {...props} /> : <button type={type} className={classes} {...props} />
}
