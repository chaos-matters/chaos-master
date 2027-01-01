// Aurelian Loom: An infinite splits-elliptic cathedral of sapphire and
// peacock-teal arches laced with turning molten-gold juliascope rosettes.
import type { FlameDescriptor } from '../schema/flameSchema'

export const aurelianLoom = {
  version: '1.0',
  metadata: {
    author: 'Lumen Apeiron',
    name: 'Aurelian Loom',
    description:
      'An infinite splits-elliptic cathedral of sapphire and peacock-teal arches laced with turning molten-gold juliascope rosettes.',
  },
  renderSettings: {
    exposure: 1.92,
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
    vibrancy: 1.72,
    contrast: 0.48,
    gamma: 2.9,
    depthColorPower: 0,
    lightDirection: [-0.45, 0.55, -0.75],
    lightPower: 0,
    highlightPower: 0.9,
    densityEstimationQuality: 0.94,
    estimatorCurve: 0.55,
    paletteMode: 0,
    palettePhase: 0,
    paletteSpeed: 3.9,
    palette: {
      id: 'pal_aurelian',
      name: 'Aurelian Sapphire & Gold',
      entries: [
        {
          id: 'pal_aurelian_s0',
          position: 0,
          a: -0.0271,
          b: -0.3178,
        },
        {
          id: 'pal_aurelian_s1',
          position: 0.18,
          a: -0.099,
          b: -0.1528,
        },
        {
          id: 'pal_aurelian_s2',
          position: 0.44,
          a: -0.1968,
          b: -0.0062,
        },
        {
          id: 'pal_aurelian_s3',
          position: 0.72,
          a: 0.078,
          b: 0.2094,
        },
        {
          id: 'pal_aurelian_s4',
          position: 0.95,
          a: -0.0053,
          b: 0.0923,
        },
      ],
    },
    backgroundColor: [0.004, 0.008, 0.02],
    camera: {
      zoom: 1.24,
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
    f01_t1_splits: {
      probability: 0.44,
      preAffine: {
        a: 0.56,
        b: 0,
        c: 0,
        d: 0,
        e: 0.56,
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
        x: 0.08,
        y: 0.2167,
      },
      colorSpeed: 0.74,
      visible: true,
      variations: {
        f01_v1_spl: {
          type: 'splitsVar',
          weight: 1,
          visible: true,
          params: {
            x: 0.86,
            y: 0.16,
            lshear: 0.06,
            rshear: 0.06,
            ushear: 0,
            dshear: 0,
          },
        },
      },
    },
    f01_t2_elliptic: {
      probability: 0.38,
      preAffine: {
        a: 0,
        b: -0.9,
        c: 0,
        d: 0.9,
        e: 0,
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
        x: -0.0317,
        y: -0.3363,
      },
      colorSpeed: 0.68,
      visible: true,
      variations: {
        f01_v2_ell: {
          type: 'ellipticVar',
          weight: 1,
          visible: true,
          params: {
            mode: 1,
          },
        },
      },
    },
    f01_t3_rosette: {
      probability: 0.14,
      preAffine: {
        a: 0.7705,
        b: -0.2805,
        c: 0.14,
        d: 0.2805,
        e: 0.7705,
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
        x: -0.1946,
        y: -0.0132,
      },
      colorSpeed: 0.76,
      visible: true,
      variations: {
        f01_v3_js: {
          type: 'juliaScopeVar',
          weight: 0.96,
          visible: true,
          params: {
            power: 4,
            dist: 1.08,
          },
        },
      },
    },
    f01_t4_oculus: {
      probability: 0.04,
      preAffine: {
        a: 0.5989,
        b: 0.1605,
        c: 0,
        d: -0.1605,
        e: 0.5989,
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
        x: -0.013,
        y: 0.2206,
      },
      colorSpeed: 0.82,
      visible: true,
      variations: {
        f01_v4_bub: {
          type: 'bubbleVar',
          weight: 0.72,
          visible: true,
        },
        f01_v4_lin: {
          type: 'linearVar',
          weight: 0.3,
          visible: true,
        },
      },
    },
  },
} as FlameDescriptor
