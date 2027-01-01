// Golden Nautilus: A crisp logarithmic chambered shell coiling inward in nacre
// turquoise and warm amber ribs framed by deep sapphire ocean currents.
import type { FlameDescriptor } from '../schema/flameSchema'

export const goldenNautilus = {
  version: '1.0',
  metadata: {
    author: 'Lumen Apeiron',
    name: 'Golden Nautilus',
    description:
      'A crisp logarithmic chambered shell coiling inward in nacre turquoise and warm amber ribs framed by deep sapphire ocean currents.',
  },
  renderSettings: {
    exposure: 1.48,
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
    vibrancy: 1.66,
    contrast: 0.4,
    gamma: 3.05,
    depthColorPower: 0,
    lightDirection: [-0.45, 0.55, -0.75],
    lightPower: 0,
    highlightPower: 0.92,
    densityEstimationQuality: 0.94,
    estimatorCurve: 0.55,
    paletteMode: 0,
    palettePhase: 0,
    paletteSpeed: 2.9,
    palette: {
      id: 'pal_nautilus',
      name: 'Abyssal Nacre & Amber',
      entries: [
        {
          id: 'pal_nautilus_s0',
          position: 0,
          a: -0.0247,
          b: -0.2689,
        },
        {
          id: 'pal_nautilus_s1',
          position: 0.18,
          a: -0.1335,
          b: -0.116,
        },
        {
          id: 'pal_nautilus_s2',
          position: 0.44,
          a: -0.169,
          b: -0.0759,
        },
        {
          id: 'pal_nautilus_s3',
          position: 0.64,
          a: 0.1148,
          b: 0.2053,
        },
        {
          id: 'pal_nautilus_s4',
          position: 0.92,
          a: -0.0083,
          b: 0.0979,
        },
      ],
    },
    backgroundColor: [0.004, 0.01, 0.018],
    camera: {
      zoom: 2.02,
      position: [0.22, 0.14],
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
    f07_t1_spiral: {
      probability: 0.6,
      preAffine: {
        a: 0.8626,
        b: -0.3311,
        c: 0.01,
        d: 0.3311,
        e: 0.8626,
        f: 0.01,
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
        x: -0.1546,
        y: -0.08,
      },
      colorSpeed: 0.28,
      visible: true,
      variations: {
        f07_v1_lin: {
          type: 'linearVar',
          weight: 0.94,
          visible: true,
        },
        f07_v1_curl: {
          type: 'curlVar',
          weight: 0.06,
          visible: true,
          params: {
            c1: 0.14,
            c2: 0,
          },
        },
      },
    },
    f07_t2_septa: {
      probability: 0.2,
      preAffine: {
        a: 0.4135,
        b: 0.1163,
        c: 0.68,
        d: -0.1505,
        e: 0.3195,
        f: 0.14,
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
        x: 0.12,
        y: 0.2145,
      },
      colorSpeed: 0.86,
      visible: true,
      variations: {
        f07_v2_bub: {
          type: 'bubbleVar',
          weight: 0.72,
          visible: true,
        },
        f07_v2_lin: {
          type: 'linearVar',
          weight: 0.28,
          visible: true,
        },
      },
    },
    f07_t3_nacre: {
      probability: 0.1,
      preAffine: {
        a: 0.4157,
        b: -0.24,
        c: -0.44,
        d: 0.24,
        e: 0.4157,
        f: 0.38,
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
        x: -0.1572,
        y: -0.1044,
      },
      colorSpeed: 0.72,
      visible: true,
      variations: {
        f07_v3_jn: {
          type: 'juliaNVar',
          weight: 0.72,
          visible: true,
          params: {
            power: 3,
            dist: 1,
          },
        },
        f07_v3_eye: {
          type: 'eyefishVar',
          weight: 0.28,
          visible: true,
        },
      },
    },
    f07_t4_current: {
      probability: 0.1,
      preAffine: {
        a: -0.875,
        b: -0.2472,
        c: -0.22,
        d: 0.2843,
        e: -0.7608,
        f: -0.18,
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
        x: -0.0307,
        y: -0.3255,
      },
      colorSpeed: 0.74,
      visible: true,
      variations: {
        f07_v4_eye: {
          type: 'eyefishVar',
          weight: 0.6,
          visible: true,
        },
        f07_v4_sw: {
          type: 'swirlVar',
          weight: 0.24,
          visible: true,
        },
        f07_v4_lin: {
          type: 'linearVar',
          weight: 0.2,
          visible: true,
        },
      },
    },
  },
  finalTransform: {
    a: 1.18,
    b: 0,
    c: 0,
    d: 0,
    e: 0.96,
    f: 0,
  },
} as FlameDescriptor
