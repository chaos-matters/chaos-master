// Illuminated Dragon: The classic two-map Heighway dragon curve reborn with
// gilded curl calligraphy, fine scale ripples, and jewel filigree.
import type { FlameDescriptor } from '../schema/flameSchema'

export const illuminatedDragon = {
  version: '1.0',
  metadata: {
    author: 'Lumen Apeiron',
    name: 'Illuminated Dragon',
    description:
      'The classic two-map Heighway dragon curve reborn with gilded curl calligraphy, fine scale ripples, and jewel filigree.',
  },
  renderSettings: {
    exposure: 0.42,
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
    contrast: 0.72,
    gamma: 2.68,
    depthColorPower: 0,
    lightDirection: [-0.45, 0.55, -0.75],
    lightPower: 0,
    highlightPower: 0.9,
    densityEstimationQuality: 0.94,
    estimatorCurve: 0.55,
    paletteMode: 0,
    palettePhase: 0,
    paletteSpeed: 3.5,
    palette: {
      id: 'pal_illuminated',
      name: 'Lapis Gold & Vermilion',
      entries: [
        {
          id: 'pal_illuminated_s0',
          position: 0,
          a: -0.0207,
          b: -0.2704,
        },
        {
          id: 'pal_illuminated_s1',
          position: 0.18,
          a: -0.0485,
          b: -0.2508,
        },
        {
          id: 'pal_illuminated_s2',
          position: 0.46,
          a: 0.0569,
          b: 0.2035,
        },
        {
          id: 'pal_illuminated_s3',
          position: 0.72,
          a: 0.2766,
          b: 0.12,
        },
        {
          id: 'pal_illuminated_s4',
          position: 0.95,
          a: -0.0036,
          b: 0.0717,
        },
      ],
    },
    backgroundColor: [0.005, 0.008, 0.02],
    camera: {
      zoom: 2.42,
      position: [0.47, 0.14],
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
    f12_t1_dragon_a: {
      probability: 0.43,
      preAffine: {
        a: 0.5,
        b: -0.5,
        c: 0,
        d: 0.5,
        e: 0.5,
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
        x: -0.0311,
        y: -0.3148,
      },
      colorSpeed: 0.52,
      visible: true,
      variations: {
        f12_v1_lin: {
          type: 'linearVar',
          weight: 0.86,
          visible: true,
        },
        f12_v1_curl: {
          type: 'curlVar',
          weight: 0.14,
          visible: true,
          params: {
            c1: 0.26,
            c2: 0.04,
          },
        },
      },
    },
    f12_t2_dragon_b: {
      probability: 0.43,
      preAffine: {
        a: -0.5,
        b: -0.5,
        c: 1,
        d: 0.5,
        e: -0.5,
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
        x: 0.2797,
        y: 0.124,
      },
      colorSpeed: 0.58,
      visible: true,
      variations: {
        f12_v2_lin: {
          type: 'linearVar',
          weight: 0.84,
          visible: true,
        },
        f12_v2_w2: {
          type: 'waves2Var',
          weight: 0.16,
          visible: true,
          params: {
            scaleX: 0.12,
            scaleY: 0.12,
            freqX: 5.5,
            freqY: 5.5,
          },
        },
      },
    },
    f12_t3_filigree: {
      probability: 0.1,
      preAffine: {
        a: 0.4945,
        b: 0.1607,
        c: 0.24,
        d: -0.1607,
        e: 0.4945,
        f: 0.12,
      },
      postAffine: {
        a: 0.72,
        b: 0,
        c: 0.36,
        d: 0,
        e: 0.72,
        f: 0.14,
      },
      color: {
        x: 0.0422,
        y: 0.2202,
      },
      colorSpeed: 0.8,
      visible: true,
      variations: {
        f12_v3_js: {
          type: 'juliaScopeVar',
          weight: 0.68,
          visible: true,
          params: {
            power: 4,
            dist: 1.08,
          },
        },
        f12_v3_bub: {
          type: 'bubbleVar',
          weight: 0.34,
          visible: true,
        },
      },
    },
    f12_t4_halo: {
      probability: 0.04,
      preAffine: {
        a: 0.5749,
        b: -0.2323,
        c: -0.26,
        d: 0.2323,
        e: 0.5749,
        f: -0.1,
      },
      postAffine: {
        a: 0.92,
        b: 0,
        c: 0.42,
        d: 0,
        e: 0.92,
        f: 0.16,
      },
      color: {
        x: -0.1186,
        y: -0.1089,
      },
      colorSpeed: 0.76,
      visible: true,
      variations: {
        f12_v4_ell: {
          type: 'ellipticVar',
          weight: 0.62,
          visible: true,
          params: {
            mode: 1,
          },
        },
        f12_v4_lin: {
          type: 'linearVar',
          weight: 0.38,
          visible: true,
        },
      },
    },
  },
  finalTransform: {
    a: 1.076,
    b: 0.1954,
    c: 0,
    d: -0.2287,
    e: 0.9195,
    f: 0,
  },
} as FlameDescriptor
