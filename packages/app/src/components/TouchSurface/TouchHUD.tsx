import { createSignal, Show } from 'solid-js'
import { pageOverEditor } from '@/arcade/editorCover'
import { executeCommand } from '@/commands/registry'
import { GridIcon, MoreDots, Redo, Undo } from '@/icons'
import { createBackLayer } from '@/lib/backStack'
import { haptic } from '@/lib/haptics'
import { personTakeRunning } from '@/recorder/personTake'
import { MoreMenu } from '../Shell/MoreMenu'
import { buildMoreMenu } from '../Shell/moreMenuItems'
import { ShowModeButton } from '../ShowMode/ShowModeButton'
import { PlaybackButton } from './PlaybackButton'
import ui from './TouchSurface.module.css'
import type { Accessor } from 'solid-js'
import type { MoreMenuHandlers } from '../Shell/moreMenuItems'
import type { CommandContext } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'

/**
 * The More handlers are not restated here. They were, and the copy went out
 * of step the moment the list grew: Save for later reached the tablet's rail
 * and not the phone's bar, which is the layout the restore notice is written
 * for. One name for the list, one for what a host can offer it.
 */
export interface TouchHUDProps extends MoreMenuHandlers {
  ctx: CommandContext
  flame: Accessor<FlameDescriptor>
  canUndo?: Accessor<boolean>
  canRedo?: Accessor<boolean>
  onUndo?: () => void
  onRedo?: () => void
  onPickGallery?: () => void
}

export function TouchHUD(props: TouchHUDProps) {
  const [showTitleTooltip, setShowTitleTooltip] = createSignal(false)
  const [moreMenuOpen, setMoreMenuOpen] = createSignal(false)

  const dispatch = (id: string, ...args: unknown[]) => {
    executeCommand(id, props.ctx, ...args)
  }

  const flameName = () =>
    props.flame().metadata?.name?.trim() || 'Untitled flame'

  /**
   * The one More list (components/Shell/moreMenuItems.ts), so every surface that
   * offers More offers the same items. These props are named after its
   * handlers, so they go straight in; the Arcade defaults inside it.
   */
  const moreItems = () => buildMoreMenu(props)

  const closePopovers = () => {
    setShowTitleTooltip(false)
    setMoreMenuOpen(false)
  }

  // Both popovers are layers: back closes the open one before anything else
  // answers (lib/backStack.ts), the same as a tap on the backdrop. The More
  // list registers itself (Shell/MoreMenu.tsx).
  createBackLayer(
    showTitleTooltip,
    () => {
      setShowTitleTooltip(false)
    },
    'flame title',
  )

  return (
    <>
      {/* Outside the bar on purpose: the pill's backdrop-filter makes it the
          containing block for a fixed child, so `inset: 0` inside it
          measured the pill and a tap on the canvas never reached this. It
          sits under the bar and over everything else. */}
      <Show when={showTitleTooltip() || moreMenuOpen()}>
        <div
          class={ui.popoverBackdrop}
          data-testid="hud-popover-backdrop"
          onClick={closePopovers}
        />
      </Show>
      {/* Behind a page (arcade/editorCover.ts) while one is up: inert keeps the
          pill's five controls and the More list out of the tab order and
          off the screen reader without unmounting a thing. */}
      <header
        class={ui.hudFrame}
        role="banner"
        aria-label="Touch Navigation HUD"
        inert={pageOverEditor()}
      >
        <div class={ui.topHud} data-testid="hud-pill">
          <button
            type="button"
            class={ui.hudButton}
            onClick={() => {
              props.onPickGallery?.()
            }}
            // It opens the Flame Gallery. "Library" is the shell's way to
            // Home (Shell/destinations.ts), so the two shared a name and not
            // a place.
            title="Gallery"
            aria-label="Gallery"
          >
            <GridIcon class={ui.hudButtonIcon} />
          </button>

          <div class={ui.hudTitleWrapper}>
            <button
              type="button"
              class={ui.hudTitleBtn}
              onClick={() => {
                setShowTitleTooltip((prev) => !prev)
              }}
              title={flameName()}
              aria-label={`Flame title: ${flameName()}`}
            >
              <span class={ui.hudTitleText}>{flameName()}</span>
            </button>

            <Show when={showTitleTooltip()}>
              <div class={ui.titleTooltip} role="tooltip">
                <strong>{flameName()}</strong>
                <Show when={props.flame().metadata?.description}>
                  <div class={ui.titleTooltipBody}>
                    {props.flame().metadata?.description}
                  </div>
                </Show>
              </div>
            </Show>
          </div>

          <button
            type="button"
            class={ui.hudButton}
            title="Undo"
            aria-label="Undo"
            disabled={props.canUndo ? !props.canUndo() : false}
            onPointerDown={() => {
              haptic.impactLight()
            }}
            onClick={() => {
              if (props.onUndo) props.onUndo()
              else dispatch('history.undo')
            }}
          >
            <Undo class={ui.hudButtonIcon} />
          </button>

          <button
            type="button"
            class={ui.hudButton}
            title="Redo"
            aria-label="Redo"
            disabled={props.canRedo ? !props.canRedo() : false}
            onPointerDown={() => {
              haptic.impactLight()
            }}
            onClick={() => {
              if (props.onRedo) props.onRedo()
              else dispatch('history.redo')
            }}
          >
            <Redo class={ui.hudButtonIcon} />
          </button>

          <ShowModeButton class={ui.hudButton} iconClass={ui.hudButtonIcon} />

          {/* While a person's take records, More is where its Stop is, so
              the button says a take is running (hooks/useWorkspaceTake.tsx). */}
          <button
            type="button"
            class={ui.hudButton}
            classList={{
              [ui.hudButtonRecording as string]: personTakeRunning(),
            }}
            title={personTakeRunning() ? 'More (recording)' : 'More'}
            aria-label={personTakeRunning() ? 'More, recording' : 'More'}
            aria-expanded={moreMenuOpen()}
            onClick={() => setMoreMenuOpen((o) => !o)}
          >
            <MoreDots class={ui.hudButtonIcon} />
            <Show when={personTakeRunning()}>
              <span class={ui.recordingDot} aria-hidden="true" />
            </Show>
          </button>
        </div>

        {/* Under the pill, where the narrowest phone still has room for it.
            The popovers open over the same spot. */}
        <Show when={!moreMenuOpen() && !showTitleTooltip()}>
          <PlaybackButton
            class={ui.playbackButton}
            iconClass={ui.hudButtonIcon}
          />
        </Show>

        {/* Beside the pill, not in it: glass inside the pill's blur could
            only sample the pill, so the list would show no glass. The frame
            around both is neither glass nor transformed. */}
        <MoreMenu
          items={moreItems()}
          open={moreMenuOpen()}
          onClose={() => {
            setMoreMenuOpen(false)
          }}
          menuClass={ui.moreMenuPopover!}
        />
      </header>
    </>
  )
}
