// What stands where the flame would be when drawing it threw. Show mode hides
// everything but the canvas, so it ends for this and stays off.
import { onCleanup } from 'solid-js'
import { Button } from '@/components/Button/Button'
import { blockShowMode } from '@/stores/showMode'

export function CanvasFailed(props: { error: unknown }) {
  onCleanup(blockShowMode(() => true))
  return (
    <div
      style={{
        color: 'red',
        display: 'flex',
        'align-items': 'center',
        'justify-content': 'center',
        height: '100%',
        'text-align': 'center',
        padding: '20px',
        'flex-direction': 'column',
        gap: '1rem',
      }}
    >
      <p>
        Failed to render flame. The flame or animation data might be invalid or
        incompatible.
      </p>
      <p>
        <code>{String(props.error)}</code>
      </p>
      <Button
        onClick={() => {
          window.location.reload()
        }}
      >
        Reload Page
      </Button>
    </div>
  )
}
