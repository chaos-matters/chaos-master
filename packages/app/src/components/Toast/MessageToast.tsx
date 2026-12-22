import { createEffect } from 'solid-js'
import { useToast } from '@/contexts/ToastContext'

/** Shows a message once it is set. Lives inside the ToastProvider, which is
 *  why it is a component rather than a call in Wrappers' body. */
export function MessageToast(props: { message: string | null }) {
  const { showToast } = useToast()
  createEffect(() => {
    if (props.message) {
      showToast(props.message)
    }
  })
  return null
}
