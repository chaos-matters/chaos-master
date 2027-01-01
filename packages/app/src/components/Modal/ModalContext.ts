import { createContext, createUniqueId, useContext } from 'solid-js'
import { useContextSafe } from '@/utils/useContextSafe'
import type { JSX } from 'solid-js'

export type ModalConfig<T> = {
  class?: string
  content: (props: { respond: (value: T) => void }) => JSX.Element
}

/** Helper function that allows typescript to infer the correct response type. */
export function defineModal<T>(modal: ModalConfig<T>) {
  return modal
}

export type RequestModalFn = <T = void>(config: ModalConfig<T>) => Promise<T>

export const ModalContext = createContext<RequestModalFn>()

/**
 * Says whether the dialog it is read in is the one on top. Several can be
 * open, one over another, and only the top one may answer a key.
 */
export const TopDialogContext = createContext<() => boolean>(() => true)

/** Takes the id of the element that names the dialog it is read in. */
export const DialogTitleContext = createContext<(id: string) => void>(() => {})

/** @returns the id to put on a dialog's title, which then names the dialog. */
export function useDialogTitle(): string {
  const id = createUniqueId()
  useContext(DialogTitleContext)(id)
  return id
}

export function useRequestModal() {
  return useContextSafe(ModalContext, 'useRequestModal', 'Modal')
}
