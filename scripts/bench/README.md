# pnpm bench

A before/after performance benchmark of the app. It builds two git refs for
production, serves each build on its own local port and drives Chrome through
both, alternating A and B with a fresh browser for every run. Every row of the
report says how far B moved from A, and whether the move is larger than the
difference between two groups of runs of one build.

## What it measures

| Suite     | Rows                                                                                               |
| --------- | -------------------------------------------------------------------------------------------------- |
| `wgsl`    | every shader module the app creates, A and B diffed, with the uniform layout rules WebKit enforces |
| `bundle`  | JS and CSS bytes per chunk, raw and gzip, and what `index.html` loads first                        |
| `startup` | navigation to the first flame frame, WebGPU setup, main-thread time, JS heap                       |
| `compile` | time the GPU process spends creating shader modules and pipelines, from Dawn's trace               |
| `lab`     | Benchmark Lab throughput per flame                                                                 |
| `gpu`     | canvas redraws and rAF jank at 1440p and 4K, and the debug panel's GPU numbers                     |
| `ui`      | a slider drag, the variation picker and browser, Home and back                                     |

`pnpm bench --help` lists every option.

## Run a comparison

    pnpm bench --a main --b my-branch --headless

It needs Google Chrome installed (the stable channel, which Playwright
drives) and a GPU that Chrome can use for WebGPU.

Reports land in `bench-out/<time>/` (`report.md`, `report.json`, the log and
the shaders). Builds are cached in `~/.cache/lumen-bench` by commit, so a rerun
only measures. Without `--headless` the runs open a Chrome window, which is
the default from a terminal.

Before the first comparison in a browser mode, give the same ref as A and B
(`--a main --b main`). That run stores the noise floor for that mode and
frame rate, and later comparisons judge their rows by it.

## Read a row

- **Delta**: (median B - median A) / median A.
- **p**: an exact rank-sum permutation test over the runs. With 5 runs a side
  the smallest p it can reach is 0.008.
- **Noise**: the floor, the 95th percentile delta between two groups of runs of
  one build, from an A-versus-A run in the same mode at the same frame rate.
- **Verdict**: `better` or `worse` (`higher` or `lower` for rows with no
  better side) only when p < 0.05 and the delta is larger than the floor.
  `inside the noise` when either fails. `unconfirmed (no floor)` when p < 0.05
  but no floor is stored for the row. `information only` for rows that cannot
  carry a verdict; the report says why.
- **Paced by**: what sets the number's resolution. rAF-paced rows move with the
  display's frame rate, so compare them only between runs at the same rate.

p alone is not enough: in one A-versus-A run, two groups of runs of the same
build differed in JS heap by 0.2% with p = 0.016.

## Which rows to trust

Floors from the headless A-versus-A runs on the one machine the harness was
tested on: three runs on two days, two for the rows added last. A row's floor
can move by up to three times between two such runs, and the latest run
replaces the stored floor of every row it measures, so read a difference just
over the floor as a hint, not a result.

- **Trust** (floor under 1% in every run): Benchmark Lab throughput (0.1 to
  0.7%), JS heap (0.4 to 0.5%), rAF interval p95 (0 to 0.6%; it moves in
  whole frames), and the exact rows: shader and pipeline counts, bundle bytes
  and the WGSL.
- **Use with care** (floors up to 15%): the first IFS pipeline (3 to 5%)
  and the gap before it (about 2%), the first flame frame (3 to 7%), first
  contentful paint (3 to 10%), the variation browser and the quick picker
  (2 to 10%), navigation to the adapter (7 to 9%), script and main-thread
  task time (6 to 14%), pipeline and shader module creation in the GPU
  process (4 to 12%) and its Tint share (5 to 15%), DOMContentLoaded (5 to
  14%), the first frame's GPU wait (7 to 15%), input to frame and handler
  time for the slider and the picker (0 to 13%), Home (7 to 15%). A change
  has to be large to show.
- **Information only**: the debug panel's GPU pass times and points per
  second (the panel soon holds one value for the rest of the sampling window,
  and its IFS time covers a pass whose iteration count changes from frame to
  frame), and long tasks (the API reports only tasks over 50 ms, so one task
  crossing the line flips the count, and their floors ran from 7 to 62% for
  the total and 0 to 100% for the count; read main-thread task time to first
  frame instead).
- **Do not trust**: the JavaScript time of `createShaderModule` and
  `create*Pipeline` (floors of 50 to 200%: under a millisecond, and compiling
  happens in the GPU process, which the `compile` suite measures), canvas
  redraws per second (13 to 67%: the editor redraws on its own schedule) and
  the way back to the editor (14 to 36%).

## Limits

- Only Linux has been tested. On Linux, Chrome gets Vulkan and Mesa's shader
  cache is turned off; elsewhere Chrome keeps its default backend and the
  driver keeps its cache.
- Compare inside one run. Two runs of one build made an hour apart differed by
  more than the floor in 12 of 42 rows.
- With about 50 rows, two or three reach p < 0.05 by chance in any
  comparison. A lone verdict with p close to 0.05 deserves a rerun.
- A headed window runs at the display's rate only while it is visible. A run
  more than 10% off the median rate is left out of the rAF-paced and
  main-thread rows.
- A run whose page threw or reported a WebGPU error still counts, and a side
  that fails can look fast. The errors are listed under "Notes".
- Without a terminal on standard input (a script or CI), pass `--headless`,
  `--headed` or `--window-class <name>`: the runner will not open a window
  nobody asked for.
- The runner stops everything, builds included, after `--deadline-min`
  minutes (default 120).
