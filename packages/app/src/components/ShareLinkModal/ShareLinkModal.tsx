import { createEffect, createMemo, createSignal, Show } from 'solid-js'
import { useToast } from '@/contexts/ToastContext'
import { exportFlameXml } from '@/flame/flameXml'
import { collectFlameCustomVariations } from '@/flame/variations/custom'
import { createCopyFeedback } from '@/utils/createCopyFeedback'
import { buildSharePayload } from '@/utils/jsonQueryParam'
import { deriveOgMeta, encodeShareUrl, shortenShareUrl, uploadOgPreview, userAudioWiring, } from '@/utils/shareLink'
import { Button } from '../Button/Button'
import { Checkbox } from '../Checkbox/Checkbox'
import { useRequestModal } from '../Modal/ModalContext'
import { ModalTitleBar } from '../Modal/ModalTitleBar'
import ui from './ShareLink.module.css'
import type { AudioMapping } from '@/flame/schema/audioWiring'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { HandOver } from '@/utils/createCopyFeedback'
import type { TimelineConfig, TimelineTrack } from '@/utils/timeline'

/**
 * Keep in sync with the Worker's `SHORTEN_TTL` (currently 60 days). Short `?s=`
 * links are stored in KV and evicted after this window; the full `?flame=` link
 * carries the data inline and never expires.
 */
const SHORT_LINK_TTL_DAYS = 60

type ShareLinkModalProps = {
  flameDescriptor: FlameDescriptor
  tracks: TimelineTrack[]
  config: TimelineConfig
  hasAnimation: boolean
  /** The workspace's audio wiring, offered to the link when the user made it
   *  (`userAudioWiring`): it has rows and is not the default. */
  audioWiring?: AudioMapping
  captureOgImage?: () => Promise<Blob | null>
  respond: () => void
}

function ShareLinkModal(props: ShareLinkModalProps) {
  const { showToast } = useToast()
  const [includeAnimation, setIncludeAnimation] = createSignal(
    props.hasAnimation,
  )
  // Custom (user-authored) variations the flame references. Included by default
  // so the shared link actually renders — without them the recipient would see
  // the flame with those variations silently dropped.
  const customVariations = createMemo(() =>
    collectFlameCustomVariations(props.flameDescriptor),
  )
  const hasCustomVariations = () => customVariations().length > 0
  const [includeCustomVariations, setIncludeCustomVariations] =
    createSignal(true)
  const sharedCustomVariations = () =>
    includeCustomVariations() && hasCustomVariations()
      ? customVariations()
      : undefined
  // Wiring the user made goes along by default: it is rows, not audio, and
  // the recipient's audio stays off until they switch it on. The untouched
  // default is not offered at all.
  const ownWiring = createMemo(() => userAudioWiring(props.audioWiring))
  const wiringRows = () => ownWiring()?.mappings.length ?? 0
  const [includeAudioWiring, setIncludeAudioWiring] = createSignal(true)
  const sharedAudioWiring = () =>
    includeAudioWiring() ? ownWiring() : undefined
  // The full, self-contained `?flame=` link (carries all data, never expires)
  // and the optional shortened `?s=` link (nicer to share, but expires).
  const [longUrl, setLongUrl] = createSignal('')
  const [shortUrl, setShortUrl] = createSignal('')
  const { copied, copy } = createCopyFeedback()
  // The text this dialog last put on the clipboard: the note says the short
  // link is copied only while it is.
  const [onClipboard, setOnClipboard] = createSignal('')
  let linkBox: HTMLTextAreaElement | undefined

  // Prefer the short link for display/auto-copy; fall back to the full link
  // when the shortener is unavailable.
  const primaryUrl = () => shortUrl() || longUrl()
  const hasShortLink = () => shortUrl() !== ''

  async function copyToClipboard(text: string, how: HandOver) {
    if (await copy(text, how)) setOnClipboard(text)
  }

  // One short link and one card per payload while the dialog is open: each
  // short link is kept for 60 days, so toggling back reuses the answer. An
  // answer for a payload that is no longer the current one is kept for that
  // reuse and changes nothing on screen.
  const shortLinks = new Map<string, Promise<string>>()
  const cards = new Set<string>()
  let currentRun = 0

  function shortLinkFor(encoded: string) {
    let request = shortLinks.get(encoded)
    if (!request) {
      request = shortenShareUrl(encoded).catch(() => '')
      shortLinks.set(encoded, request)
      // No link was made, so a later toggle may ask again.
      void request.then((short) => {
        if (!short) shortLinks.delete(encoded)
      })
    }
    return request
  }

  // One picture for every card: the toggles change what a link carries, not
  // what the canvas shows, and the canvas has room for one capture at a time
  // (captureFinalFrame). None came: the next card asks again.
  let picture: Promise<Blob | null> | undefined

  async function cardPicture() {
    const taken = (picture ??= props.captureOgImage?.())
    const blob = await taken
    if (!blob && picture === taken) picture = undefined
    return blob
  }

  // Upload the preview keyed by content hash, whether or not the shortener
  // answers, so the ?flame= fallback link gets the same card.
  async function uploadCardFor(encoded: string) {
    if (cards.has(encoded) || !props.captureOgImage) return
    cards.add(encoded)
    const { title, description } = deriveOgMeta(props.flameDescriptor)
    const blob = await cardPicture()
    const sent =
      blob && (await uploadOgPreview({ encoded, blob, title, description }))
    // No card was made, so a later toggle may try again.
    if (!sent) cards.delete(encoded)
  }

  createEffect(() => {
    const include = includeAnimation()
    const customVars = sharedCustomVariations()
    const audio = sharedAudioWiring()
    const run = ++currentRun
    void (async () => {
      const { encoded, longUrl } = await encodeShareUrl({
        flame: props.flameDescriptor,
        animation:
          include && props.tracks.length > 0
            ? { tracks: props.tracks, config: props.config }
            : undefined,
        customVariations: customVars,
        audio,
      })

      if (run !== currentRun) return
      // Surface the full link immediately so there's always something to copy,
      // even while the shortener request is in flight or if it fails.
      setLongUrl(longUrl)
      setShortUrl('')

      const short = shortLinkFor(encoded)
      void uploadCardFor(encoded)
      const answer = await short
      if (run !== currentRun) return
      setShortUrl(answer)

      // Nobody tapped for this copy: a refusal only selects the link.
      await copyToClipboard(primaryUrl(), { select: linkBox, auto: true })
    })()
  })

  return (
    <>
      <ModalTitleBar
        onClose={() => {
          props.respond()
        }}
      >
        Share Link
      </ModalTitleBar>
      <div class={ui.content}>
        <label
          class={ui.toggleField}
          classList={{ [ui.toggleDisabled as string]: !props.hasAnimation }}
        >
          <Checkbox
            checked={includeAnimation()}
            onChange={setIncludeAnimation}
          />
          <span>Include Animation</span>
        </label>
        <Show when={hasCustomVariations()}>
          <label class={ui.toggleField}>
            <Checkbox
              checked={includeCustomVariations()}
              onChange={setIncludeCustomVariations}
            />
            <span>
              Include {customVariations().length} custom variation
              {customVariations().length === 1 ? '' : 's'}
            </span>
          </label>
        </Show>
        <Show when={wiringRows() > 0}>
          <label class={ui.toggleField}>
            <Checkbox
              checked={includeAudioWiring()}
              onChange={setIncludeAudioWiring}
            />
            <span>
              Include audio wiring ({wiringRows()} row
              {wiringRows() === 1 ? '' : 's'})
            </span>
          </label>
        </Show>
        <textarea
          ref={linkBox}
          class={ui.textarea}
          value={primaryUrl()}
          readOnly
          title="Click to copy"
          rows={primaryUrl().length > 100 ? 4 : 1}
          onClick={(e) => {
            e.currentTarget.select()
            void copyToClipboard(primaryUrl(), { select: e.currentTarget })
          }}
        />
        <p class={ui.note}>
          <Show
            when={hasShortLink()}
            fallback={
              <>
                This full link carries the flame data inline, so it never
                expires.
              </>
            }
          >
            {onClipboard() === shortUrl()
              ? 'Short link copied. It expires'
              : 'This short link expires'}{' '}
            after {SHORT_LINK_TTL_DAYS} days. For a permanent link use{' '}
            <strong>Copy full link</strong> (it carries the flame data inline).
          </Show>
        </p>
        <Show when={copied()}>
          <div class={ui.copiedMsg}>Copied to clipboard!</div>
        </Show>
      </div>
      <footer class={ui.footer}>
        <Button
          onClick={() => {
            props.respond()
          }}
        >
          Close
        </Button>
        <Show when={hasShortLink()}>
          <Button
            onClick={() =>
              void copyToClipboard(longUrl(), { title: 'Copy this link' })
            }
          >
            Copy full link
          </Button>
        </Show>
        <Button
          onClick={async () => {
            const payload = buildSharePayload(
              props.flameDescriptor,
              includeAnimation()
                ? { tracks: props.tracks, config: props.config }
                : undefined,
              sharedCustomVariations(),
              sharedAudioWiring(),
            )
            // With nothing alongside it the flame copies bare, as before.
            const bare = Object.keys(payload).length === 1
            await copyToClipboard(
              JSON.stringify(bare ? payload.flame : payload),
              { title: 'Copy this JSON' },
            )
          }}
        >
          Copy JSON
        </Button>
        <Show
          when={(props.flameDescriptor.renderSettings.dimensions ?? 2) === 2}
        >
          <Button
            onClick={() => {
              // flam3/Apophysis interop: export the (2D) flame as a .flame XML
              // so it can be opened in Apophysis/flam3. Animation is omitted —
              // the .flame format carries a single static flame.
              void copyToClipboard(
                exportFlameXml(
                  props.flameDescriptor,
                  props.flameDescriptor.metadata?.name,
                ),
                { title: 'Copy this flam3 XML' },
              )
              // Custom variations can't be represented in .flame — let the user
              // know they were left out of the export.
              const n = customVariations().length
              if (n > 0) {
                showToast(
                  `${n} custom variation${n === 1 ? '' : 's'} omitted from the flam3 XML — no Apophysis/flam3 equivalent.`,
                )
              }
            }}
          >
            Copy flam3 XML
          </Button>
        </Show>
      </footer>
    </>
  )
}

export function createShareLinkModal(
  flameDescriptor: FlameDescriptor,
  getTracks: () => TimelineTrack[],
  getConfig: () => TimelineConfig,
  captureOgImage?: () => Promise<Blob | null>,
  getAudioWiring?: () => AudioMapping,
) {
  const requestModal = useRequestModal()

  async function showShareLinkModal() {
    const tracks = getTracks()
    const config = getConfig()
    const hasAnimation = tracks.length > 0
    const audioWiring = getAudioWiring?.()

    await requestModal({
      class: ui.container,
      content: ({ respond }) => (
        <ShareLinkModal
          flameDescriptor={flameDescriptor}
          tracks={tracks}
          config={config}
          hasAnimation={hasAnimation}
          audioWiring={audioWiring}
          captureOgImage={captureOgImage}
          respond={respond}
        />
      ),
    })
  }

  return { showShareLinkModal }
}
