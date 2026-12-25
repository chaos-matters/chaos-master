/**
 * Shared Vitest fixtures for the WebMCP and Arcade suites.
 *
 * Lives beside the tools rather than inside one test file because every
 * arcade/tool suite needs the same minimal flame and the same fake
 * CommandContext. Keeping one copy means a seam added to `CommandContext`
 * is mocked once.
 */

import { vi } from 'vitest'
import { editorModules } from '@/commands/editorModules'
import type { CommandContext, DirectorState } from '@/commands/types'
import type { FlameDescriptor } from '@/flame/schema/flameSchema'
import type { HistorySetter } from '@/utils/createStoreHistory'

/**
 * Minimal flame descriptor for testing, shaped like a flame the app holds:
 * registered variation types (`linearVar`, not the legacy `linear` that
 * `validateFlame` rewrites on load) under ids that are not type names.
 */
export function createTestFlame(): FlameDescriptor {
  return {
    transforms: {
      t1: {
        probability: 0.5,
        preAffine: { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 },
        postAffine: { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 },
        color: { x: 0.5, y: 0.5 },
        colorSpeed: 0.4,
        visible: true,
        variations: {
          v1: { type: 'linearVar', weight: 1 },
        },
      },
      t2: {
        probability: 0.5,
        preAffine: { a: 0.5, b: 0.3, c: 0.1, d: -0.3, e: 0.5, f: 0.2 },
        postAffine: { a: 1, b: 0, c: 0, d: 0, e: 1, f: 0 },
        color: { x: 0.8, y: 0.2 },
        colorSpeed: 0.6,
        visible: true,
        variations: {
          v2: { type: 'sinusoidalVar', weight: 0.7 },
        },
      },
    },
    renderSettings: {
      dimensions: 2,
      exposure: 0.25,
      skipIters: 20,
      drawMode: 'light',
      backgroundColor: [0, 0, 0],
      vibrancy: 0.5,
      contrast: 1,
      gamma: 2.2,
      camera: { zoom: 1, position: [0, 0], rotation: 0 },
    },
    metadata: {
      name: 'Test Flame',
      author: 'test',
      description: 'A test flame',
    },
  } as unknown as FlameDescriptor
}

/**
 * Minimal CommandContext mock.
 * Only the fields that the Tier 1 tools actually use.
 */
export function createMockCommandContext(): CommandContext {
  let flame = createTestFlame()
  const undoStack: FlameDescriptor[] = []
  const redoStack: FlameDescriptor[] = []
  let directorOpen = false
  let directorState: DirectorState | null = null

  // Honours the real `HistorySetter` contract: the recipe receives a draft,
  // usually mutates it and returns nothing. The old mock passed the live
  // object straight in and assigned the return value, so every mutating
  // command left `flame` undefined.
  const setFlameDescriptor: HistorySetter<FlameDescriptor> = (fn) => {
    undoStack.push(flame)
    const draft = JSON.parse(JSON.stringify(flame)) as FlameDescriptor
    const result = fn(draft)
    flame = result ?? draft
    redoStack.length = 0
  }

  return {
    ...editorModules(),
    beforeCommand: vi.fn(),
    flameDescriptor: () => flame,
    setFlameDescriptor: vi.fn(setFlameDescriptor),
    zoom: () => 1,
    setZoom: vi.fn(),
    position: () =>
      ({
        x: 0,
        y: 0,
      }) as any /* eslint-disable-line @typescript-eslint/no-explicit-any */,
    setPosition: vi.fn(),
    blendFlame: () => undefined,
    setBlendFlame: vi.fn(),
    blendWeight: () => 0,
    setBlendWeight: vi.fn(),
    pixelRatio: () => 1,
    setPixelRatio: vi.fn(),
    paletteRestoreColors: undefined,
    sidebar: {
      open: () => true,
      setOpen: vi.fn(),
    },
    arena: {
      open: () => false,
      setOpen: vi.fn(),
      player1Stats: () => null,
      setPlayer1Stats: vi.fn(),
      player2Stats: () => null,
      setPlayer2Stats: vi.fn(),
      selectFighter: vi.fn(),
      commentary: () => null,
      setCommentary: vi.fn(),
      eventBanner: () => null,
      setEventBanner: vi.fn(),
      stance: () => 'balanced',
      setStance: vi.fn(),
      startClash: vi
        .fn()
        .mockResolvedValue({ winner: 'A', finalScore: { A: 2, B: 1 } }),
      gameState: () => 'idle',
    },
    camera: {
      center: vi.fn(),
    },
    // Present so commands whose normalizeArgs expands a boolean into the
    // bounded snapshot replay needs can be exercised without a workspace.
    sonification: {
      snapshot: () => ({
        version: 1 as const,
        enabled: false,
        config: {
          model: 'orchestral' as const,
          volume: 0.3,
          updateRate: 20,
          scale: 'pentatonicMajor' as const,
          voiceCount: 8,
          harmonicDensity: 1,
          triggerRate: 4,
          spatialSpread: 0.7,
          reverbMix: 0.3,
        },
      }),
      setConfig: vi.fn(),
      setEnabled: vi.fn(),
    },
    audio: {
      snapshot: vi.fn(() => ({
        mapping: { preset: 'custom' as const, mappings: [] },
        enabled: false,
        source: 'file' as const,
        trackName: 'Ember Drift',
      })),
      canEnable: vi.fn(() => true),
      setMapping: vi.fn(),
      setEnabled: vi.fn(),
      setSource: vi.fn(),
      loadBundledTrack: vi.fn(() => Promise.resolve()),
    },
    director: {
      open: () => directorOpen,
      setOpen: vi.fn((open: boolean | ((prev: boolean) => boolean)) => {
        directorOpen = typeof open === 'function' ? open(directorOpen) : open
        return directorOpen
      }),
      state: () => directorState,
      setState: vi.fn(
        (
          s:
            | DirectorState
            | null
            | ((prev: DirectorState | null) => DirectorState | null),
        ) => {
          directorState = typeof s === 'function' ? s(directorState) : s
        },
      ),
      selectCandidate: vi.fn((index: number) => {
        if (directorState && directorState.candidates[index]?.flame) {
          flame = directorState.candidates[index].flame
          directorState.lastFeedback = {
            selectedIndex: index,
            candidates: directorState.candidates.map((c, i) => ({
              index: i,
              reaction: c.reaction ?? null,
              tags: c.tags ?? [],
              rationale: c.rationale,
            })),
          }
        }
      }),
    },
    modal: {
      open: vi.fn(),
    },
    timeline: {
      tracks: () => [],
      setTracks: vi.fn(),
      animationEnabled: () => false,
      setAnimationEnabled: vi.fn(),
      duration: () => 90,
      setDuration: vi.fn(),
      currentFrame: () => 0,
      setCurrentFrame: vi.fn(),
      play: vi.fn(),
      setLoop: vi.fn(),
      edit: {
        snapshot: vi.fn(() => ({
          config: {
            fps: 30,
            timeScale: 1,
            startFrame: 0,
            endFrame: 90,
            loop: true,
          },
          tracks: [],
        })),
        load: vi.fn(),
      },
      timelineStore: {
        state: {} as unknown,
        set: vi.fn(),
      },
    } as unknown as CommandContext['timeline'],
    recorder: {
      isRecording: vi.fn(() => false),
      start: vi.fn(() => ({ ok: true }) as const),
      stop: vi.fn(() => undefined),
      cancel: vi.fn(),
      save: vi.fn(async () => {}),
      openReplay: vi.fn(),
      actionCount: vi.fn(() => 0),
    },
    arcade: {
      openHub: vi.fn(),
      closeHub: vi.fn(),
      toast: vi.fn(),
      qualityPreset: vi.fn(() => 'mid'),
    },
    history: {
      undo: vi.fn(() => {
        const prev = undoStack.pop()
        if (prev) {
          redoStack.push(flame)
          flame = prev
        }
      }),
      redo: vi.fn(() => {
        const next = redoStack.pop()
        if (next) {
          undoStack.push(flame)
          flame = next
        }
      }),
      peekUndoTarget: () =>
        undoStack.length > 0
          ? { system: 'flame' as const, seq: undoStack.length }
          : undefined,
      peekRedoTarget: () =>
        redoStack.length > 0
          ? { system: 'flame' as const, seq: redoStack.length }
          : undefined,
    },
  }
}
