# The flame atlas at /flame-atlas

A page of its own with five 3D flame worlds in one fullscreen scene. The
selected world is drawn live by the app's own TypeGPU/WebGPU renderer; the
others are pictures of their recipes. A perspective camera flies between them.
The page starts no WebXR session and has no headset mode.

## Using it

Open `/flame-atlas`, or **Flame atlas** in the desktop version menu
or in the touch layouts' More menu. Like the
Benchmark Lab and the explorer, the menu item asks first at a full Recents and
while a take records.

- Pick a world in the scene or in the row at the bottom. The flight takes 1.6
  seconds and can be interrupted.
- Drag the large world to orbit and scroll to zoom; two fingers anywhere on
  the scene zoom it too. With its canvas focused the
  arrow keys and `+`/`-` do the same. The info button beside the name opens the
  details: zoom, reset, hiding the other worlds, and keeping the world.
- **Guided journey** leaves for the next world at once and moves on nine seconds
  after each arrival. Pressing it again, picking a world or steering ends it.
- A hidden tab suspends the flight, the flame and the journey. With reduced
  motion a change of world is immediate.
- **Keep this discovery** stores the world's id in localStorage on this device.
  The fragment, such as `#verdant`, reopens a world.

## How it is built

- `orbPresets.ts` holds the five flame recipes and their descriptions.
- `atlasCamera.ts` holds the world positions, the projection and the camera's
  path. `ImmersiveAtlas.tsx` draws the worlds, 1,300 stars and the orbital
  paths with that one projection, only when the camera or the viewport changes.
- `FlameOrb.tsx` owns a GPU root, a compute gate, the one live canvas and its
  camera. It refines up to its quality budget and stops when hidden.
- A world's picture stays up until its live flame has 8 million points, so
  shader construction never falls into a flight. Once it is steered, the first
  batch is enough.
- Without WebGPU the pictures, the navigation and the kept worlds still work.
- Where the pictures come from is in
  [the asset notes](../../../packages/app/src/pages/FlameAtlas/assets/README.md).

## Not tested

Physical phones and tablets, a headset's browser, frame times and GPU memory.
