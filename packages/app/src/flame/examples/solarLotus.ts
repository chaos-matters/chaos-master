// Solar Lotus: A crisp five-petaled ruby and apricot blossom with layered
// concentric petals, a radiant golden stamen core, and royal violet depth.
import type { FlameDescriptor } from '../schema/flameSchema'

export const solarLotus = {
  version: '1.0',
  metadata: {
    author: 'Lumen Apeiron',
    name: 'Solar Lotus',
    description:
      'A crisp five-petaled ruby and apricot blossom with layered concentric petals, a radiant golden stamen core, and royal violet depth.',
  },
  renderSettings: {
    exposure: 1.25,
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
    vibrancy: 1.52,
    contrast: 1.02,
    gamma: 2.5,
    depthColorPower: 0,
    lightDirection: [-0.45, 0.55, -0.75],
    lightPower: 0,
    highlightPower: 0.9,
    densityEstimationQuality: 0.94,
    estimatorCurve: 0.55,
    paletteMode: 0,
    palettePhase: 0,
    paletteSpeed: 3.3,
    palette: {
      id: 'pal_solar_lotus',
      name: 'Velvet Ruby & Pollen Gold',
      entries: [
        {
          id: 'pal_solar_lotus_s0',
          position: 0,
          a: 0.104,
          b: -0.2106,
        },
        {
          id: 'pal_solar_lotus_s1',
          position: 0.18,
          a: 0.2679,
          b: 0.0628,
        },
        {
          id: 'pal_solar_lotus_s2',
          position: 0.46,
          a: 0.1554,
          b: 0.1725,
        },
        {
          id: 'pal_solar_lotus_s3',
          position: 0.72,
          a: -0.0138,
          b: 0.2139,
        },
        {
          id: 'pal_solar_lotus_s4',
          position: 0.95,
          a: -0.0068,
          b: 0.0628,
        },
      ],
    },
    backgroundColor: [0.012, 0.004, 0.014],
    camera: {
      zoom: 1.05,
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
    f05_t1_corolla: {
      probability: 0.5,
      preAffine: {
        a: 0.9036,
        b: -0.2591,
        c: 0.34,
        d: 0.2591,
        e: 0.9036,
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
        x: 0.2676,
        y: 0.0696,
      },
      colorSpeed: 0.64,
      visible: true,
      variations: {
        f05_v1_js: {
          type: 'juliaScopeVar',
          weight: 1,
          visible: true,
          params: {
            power: 5,
            dist: 1.15,
          },
        },
      },
    },
    f05_t2_layers: {
      probability: 0.26,
      preAffine: {
        a: 0.7038,
        b: -0.2287,
        c: 0.12,
        d: 0.2287,
        e: 0.7038,
        f: 0.05,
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
        x: 0.1443,
        y: 0.1752,
      },
      colorSpeed: 0.6,
      visible: true,
      variations: {
        f05_v2_lin: {
          type: 'linearVar',
          weight: 0.84,
          visible: true,
        },
        f05_v2_sw: {
          type: 'swirlVar',
          weight: 0.16,
          visible: true,
        },
      },
    },
    f05_t3_stamen: {
      probability: 0.13,
      preAffine: {
        a: 0.54,
        b: 0,
        c: 0,
        d: 0,
        e: 0.54,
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
        x: -0.0175,
        y: 0.2208,
      },
      colorSpeed: 0.78,
      visible: true,
      variations: {
        f05_v3_bub: {
          type: 'bubbleVar',
          weight: 0.58,
          visible: true,
        },
        f05_v3_flw: {
          type: 'flowerVar',
          weight: 0.4,
          visible: true,
          params: {
            holes: 0.18,
            petals: 5,
          },
        },
      },
    },
    f05_t4_aura: {
      probability: 0.11,
      preAffine: {
        a: 0.8345,
        b: 0.2081,
        c: -0.18,
        d: -0.2081,
        e: 0.8345,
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
        x: 0.0806,
        y: -0.3317,
      },
      colorSpeed: 0.72,
      visible: true,
      variations: {
        f05_v4_curl: {
          type: 'curlVar',
          weight: 0.92,
          visible: true,
          params: {
            c1: 0.36,
            c2: 0.12,
          },
        },
      },
    },
  },
  finalTransform: {
    a: 1.28,
    b: 0,
    c: 0,
    d: 0,
    e: 0.9,
    f: 0,
  },
} as FlameDescriptor
