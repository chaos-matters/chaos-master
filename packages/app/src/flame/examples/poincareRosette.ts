// Poincare Rosette: A conformal bipolar hyperbolic tiling interlocked with a
// sixfold amaranth and champagne-gold cathedral rose window.
import type { FlameDescriptor } from '../schema/flameSchema'

export const poincareRosette = {
  version: '1.0',
  metadata: {
    author: 'Lumen Apeiron',
    name: 'Poincare Rosette',
    description:
      'A conformal bipolar hyperbolic tiling interlocked with a sixfold amaranth and champagne-gold cathedral rose window.',
  },
  renderSettings: {
    exposure: 1.8,
    skipIters: 20,
    plotsPerChain: 16,
    autoExposure3D: false,
    autoExposure3DStrength: 1,
    autoExposure3DRefRadius: 5,
    autoExposure3DBase: 0,
    dimensions: 2,
    drawMode: 'light',
    colorInitMode: 'colorInitZero',
    pointInitMode: 'pointInitUnitDisk',
    vibrancy: 1.56,
    contrast: 0.82,
    gamma: 2.65,
    depthColorPower: 0,
    lightDirection: [-0.45, 0.55, -0.75],
    lightPower: 0,
    highlightPower: 0.88,
    densityEstimationQuality: 0.94,
    estimatorCurve: 0.55,
    paletteMode: 0,
    palettePhase: 0.02,
    paletteSpeed: 3.5,
    palette: {
      id: 'pal_poincare',
      name: 'Obsidian Amaranth & Gold',
      entries: [
        {
          id: 'pal_poincare_s0',
          position: 0,
          a: 0.1349,
          b: -0.1014,
        },
        {
          id: 'pal_poincare_s1',
          position: 0.18,
          a: 0.2826,
          b: 0.048,
        },
        {
          id: 'pal_poincare_s2',
          position: 0.44,
          a: 0.1613,
          b: -0.255,
        },
        {
          id: 'pal_poincare_s3',
          position: 0.72,
          a: 0.0238,
          b: 0.2092,
        },
        {
          id: 'pal_poincare_s4',
          position: 0.95,
          a: -0.1102,
          b: -0.0655,
        },
      ],
    },
    backgroundColor: [0.012, 0.005, 0.014],
    camera: {
      zoom: 0.98,
      position: [0, 0],
      rotation: 0,
    },
    camera3D: {
      theta: 0,
      phi: 1.5707963267948966,
      radius: 5,
      target: [0, 0, 0],
      fov: 55,
      roll: 0,
    },
  },
  transforms: {
    f04_t1_btrans: {
      probability: 0.52,
      preAffine: {
        a: 0.9195,
        b: -0.1954,
        c: 0,
        d: 0.1954,
        e: 0.9195,
        f: 0,
      },
      postAffine: {
        a: 1,
        b: 0,
        c: 0,
        d: 0,
        e: 1,
        f: 0,
      },
      color: {
        x: 0.2829,
        y: 0.0416,
      },
      colorSpeed: 0.62,
      visible: true,
      variations: {
        f04_v1_bt: {
          type: 'bTransformVar',
          weight: 1,
          visible: true,
          params: {
            rotate: 0.38,
            power: 3,
            offset: 0.1,
            split: 0.08,
          },
        },
      },
    },
    f04_t2_rose: {
      probability: 0.28,
      preAffine: {
        a: 0.7727,
        b: -0.2071,
        c: 0.24,
        d: 0.2071,
        e: 0.7727,
        f: 0,
      },
      postAffine: {
        a: 1,
        b: 0,
        c: 0,
        d: 0,
        e: 1,
        f: 0,
      },
      color: {
        x: 0.0235,
        y: 0.2141,
      },
      colorSpeed: 0.74,
      visible: true,
      variations: {
        f04_v2_js: {
          type: 'juliaScopeVar',
          weight: 1,
          visible: true,
          params: {
            power: 6,
            dist: 1.04,
          },
        },
      },
    },
    f04_t3_arc: {
      probability: 0.13,
      preAffine: {
        a: 0.6471,
        b: 0.3156,
        c: -0.22,
        d: -0.3156,
        e: 0.6471,
        f: 0.08,
      },
      postAffine: {
        a: 1,
        b: 0,
        c: 0,
        d: 0,
        e: 1,
        f: 0,
      },
      color: {
        x: 0.1401,
        y: -0.2624,
      },
      colorSpeed: 0.66,
      visible: true,
      variations: {
        f04_v3_lin: {
          type: 'linearVar',
          weight: 0.72,
          visible: true,
        },
        f04_v3_bub: {
          type: 'bubbleVar',
          weight: 0.3,
          visible: true,
        },
      },
    },
    f04_t4_sym: {
      probability: 0.07,
      preAffine: {
        a: -0.92,
        b: 0,
        c: 0,
        d: 0,
        e: -0.92,
        f: 0,
      },
      postAffine: {
        a: 1,
        b: 0,
        c: 0,
        d: 0,
        e: 1,
        f: 0,
      },
      color: {
        x: -0.1208,
        y: -0.098,
      },
      colorSpeed: 0.74,
      visible: true,
      variations: {
        f04_v4_bub: {
          type: 'bubbleVar',
          weight: 0.44,
          visible: true,
        },
        f04_v4_lin: {
          type: 'linearVar',
          weight: 0.56,
          visible: true,
        },
      },
    },
  },
} as FlameDescriptor
