import { useLayoutEffect, useRef, type Ref, type TextareaHTMLAttributes } from 'react'

/**
 * A textarea that grows with its text (no scrollbar, no resize handle). Used for sidebar rows,
 * so long notes and group descriptions wrap instead of running off the edge.
 */
export function AutoTextarea({ ref, value, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  const own = useRef<HTMLTextAreaElement | null>(null)
  const fit = () => {
    const el = own.current
    if (!el) return
    el.style.height = '0px'
    el.style.height = `${el.scrollHeight}px`
  }
  useLayoutEffect(fit, [value, props.wrap, props.className])
  useLayoutEffect(() => {
    const el = own.current
    if (!el) return
    // Wrapped text changes height when the sidebar changes width.
    let width = el.clientWidth
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === width) return
      width = el.clientWidth
      fit()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <textarea
      {...props}
      ref={(el) => {
        own.current = el
        if (typeof ref === 'function') ref(el)
        else if (ref) ref.current = el
      }}
      value={value}
      rows={1}
      className={`block resize-none overflow-hidden ${props.className ?? ''}`}
    />
  )
}
