import { useEffect, useRef } from 'react'
import { cueHint } from '../../core/answers/cue.ts'
import type { PlayingSnapshot } from '../../core/study/session.ts'

/** What has been typed, a caret, and whatever the stage shows of the answer. */
export function AnswerLine({ snapshot }: { snapshot: PlayingSnapshot }) {
  const { mode, stage, buffer, target, rejections } = snapshot
  const ref = useRef<HTMLDivElement>(null)

  // A blocked key gives the line a short shake.
  useEffect(() => {
    if (rejections === 0) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    ref.current?.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(-5px)' },
        { transform: 'translateX(5px)' },
        { transform: 'translateX(0)' },
      ],
      { duration: 160 },
    )
  }, [rejections])

  const guided = mode === 'copy' || mode === 'fix'
  let ghost = ''
  if (guided) ghost = target.slice(buffer.length)
  else if (stage === 'cue') ghost = cueHint(target, Array.from(buffer).length)

  return (
    <div ref={ref} className="answer" data-mode={mode}>
      <span className="typed">{buffer}</span>
      <span className="caret" />
      {ghost && <span className="ghost">{ghost}</span>}
      {!guided && stage === 'recall' && !buffer && <span className="ghost ghost-small">type the answer</span>}
    </div>
  )
}
