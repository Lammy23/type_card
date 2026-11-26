// From the Lammy 10K kit. Change it there, not here.
// Adapted from shadcn/ui Slider to the desktop theme tokens.
import * as SliderPrimitive from '@radix-ui/react-slider'
import type { ComponentProps } from 'react'

export function Slider({ id, 'aria-valuetext': valueText, 'aria-label': label, ...props }: ComponentProps<typeof SliderPrimitive.Root> & { id: string; 'aria-valuetext'?: string; 'aria-label': string }) {
  return (
    <SliderPrimitive.Root className="slider" {...props}>
      <SliderPrimitive.Track className="slider-track"><SliderPrimitive.Range className="slider-range" /></SliderPrimitive.Track>
      <SliderPrimitive.Thumb id={id} aria-label={label} aria-valuetext={valueText} className="slider-thumb" />
    </SliderPrimitive.Root>
  )
}
