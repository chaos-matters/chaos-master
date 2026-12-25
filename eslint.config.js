import eslint from '@eslint/js'
import tsParser from '@typescript-eslint/parser'
import { defineConfig } from 'eslint/config'
import { importX } from 'eslint-plugin-import-x'
import security from 'eslint-plugin-security'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import typegpu from 'eslint-plugin-typegpu'
import tseslint from 'typescript-eslint'

export default defineConfig(
  {
    ignores: [
      '.pnpm-noop',
      '**/*.css.d.ts',
      '**/coverage',
      '**/coverage-audit',
      '**/dist',
      '**/dist-native', // packages/app native (Capacitor) build output
      // Capacitor native projects: generated Xcode/Gradle files plus, after
      // `cap sync`, a full copy of the built web bundle.
      'packages/mobile/ios',
      'packages/mobile/android',
      // Tool config, not source. It is CommonJS and outside every tsconfig
      // project, so the type-aware parser cannot resolve it.
      '.dependency-cruiser.cjs',
      '**/.astro', // Astro generated cache (packages/landing)
      '**/node_modules',
      '**/.pnpm-store', // present in CI
      '**/.wrangler',
      '**/assets/local', // gitignored local scratch (snapshots, throwaway scripts)
      // Claude Code worktrees — a second checkout of this repo nested inside
      // it. Linting it doubles every run (and OOM'd the heap `pnpm lint` sets)
      // while reporting the same files twice under a path no fix applies to.
      '**/.claude/worktrees',
    ],
  },
  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  eslint.configs.recommended,
  tseslint.configs.strictTypeChecked,
  typegpu.configs.recommended,
  {
    plugins: {
      'simple-import-sort': simpleImportSort,
    },
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      'import-x/consistent-type-specifier-style': 'error',
      'import-x/newline-after-import': 'error',
      'import-x/no-duplicates': 'error',
      'import-x/no-empty-named-blocks': 'error',
      'import-x/no-named-as-default': 'error',
      'import-x/no-useless-path-segments': 'error',
      'import-x/no-named-as-default-member': 'off',

      // Turned off for eslint@9.39.0
      // @see https://github.com/eslint/eslint/issues/20272
      '@typescript-eslint/unified-signatures': 'off',

      // this is caught by ts already and eslint doesn't understand @/
      'import-x/no-unresolved': 'off',

      'no-console': ['error', { allow: ['info', 'warn', 'error', 'table'] }],
      'no-throw-literal': 'error',
      'no-useless-concat': 'error',
      'prefer-template': 'error',
      eqeqeq: 'error',
      complexity: ['warn', 20],

      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          varsIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/strict-boolean-expressions': 'off',
      '@typescript-eslint/no-unnecessary-condition': 'off',

      '@typescript-eslint/no-dynamic-delete': 'off',
      // `void props.x` in an effect is how this code subscribes to a signal it
      // doesn't otherwise read. The rule's autofix would leave a bare expression.
      '@typescript-eslint/no-meaningless-void-operator': 'off',
      '@typescript-eslint/no-misused-promises': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      // The five no-unsafe-* rules stay off deliberately. noImplicitAny is now ON
      // (issue #30), which removed the valibot-driven `any` flood, but
      // re-enabling these still reports ~214 errors that are genuine `any`
      // boundaries, not a regression: dynamic keyframe-path member access
      // (MainWorkspace), env/config values (defaults.ts), JSON.parse / payload
      // results, allowJs .js files (public/crashHandler.js) and test mocks.
      // Fixing them would mostly mean casts/targeted disables, so they're kept
      // off. See docs/plans/typecheck-ci-parity-plan.md (F2 tail).
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/restrict-template-expressions': 'off',
      '@typescript-eslint/no-redundant-type-constituents': 'off',
      // allowAny keeps restrict-plus-operands useful for catching real
      // string+number mismatches without false positives from the `any` above.
      '@typescript-eslint/restrict-plus-operands': [
        'error',
        { allowAny: true },
      ],

      'padding-line-between-statements': [
        'error',
        {
          blankLine: 'always',
          prev: '*',
          next: 'function',
        },
      ],

      'simple-import-sort/imports': [
        'error',
        {
          groups: [
            [
              // Side effect imports.
              '^\\u0000',
              // Packages.
              // Things that start with a letter (or digit or underscore), or `@` followed by a letter.
              '^@?\\w',
              // Absolute imports and other imports such as `@/foo`.
              // Anything not matched in another group.
              '^',
              // Relative imports.
              // Anything that starts with a dot.
              '^\\.',
              // Type imports: first packages, then everything else
              '^@?\\w.*\\u0000$',
              '^.*\\u0000$',
            ],
          ],
        },
      ],

      'no-restricted-globals': [
        'error',
        'blur',
        'captureEvents',
        'chrome',
        'clientInformation',
        'close',
        'closed',
        'createImageBitmap',
        'crypto',
        'customElements',
        'defaultStatus',
        'defaultstatus',
        'devicePixelRatio',
        'external',
        'find',
        'focus',
        'frameElement',
        'frames',
        'getComputedStyle',
        'getSelection',
        'indexedDB',
        'innerHeight',
        'innerWidth',
        'isSecureContext',
        'length',
        'location',
        'locationbar',
        'matchMedia',
        'menubar',
        'moveBy',
        'moveTo',
        'name',
        'navigator',
        'onabort',
        'onafterprint',
        'onanimationend',
        'onanimationiteration',
        'onanimationstart',
        'onappinstalled',
        'onauxclick',
        'onbeforeinstallprompt',
        'onbeforeprint',
        'onbeforeunload',
        'onblur',
        'oncancel',
        'oncanplay',
        'oncanplaythrough',
        'onchange',
        'onclick',
        'onclose',
        'oncontextmenu',
        'oncuechange',
        'ondblclick',
        'ondevicemotion',
        'ondeviceorientation',
        'ondeviceorientationabsolute',
        'ondrag',
        'ondragend',
        'ondragenter',
        'ondragleave',
        'ondragover',
        'ondragstart',
        'ondrop',
        'ondurationchange',
        'onemptied',
        'onended',
        'onerror',
        'onfocus',
        'ongotpointercapture',
        'onhashchange',
        'oninput',
        'oninvalid',
        'onkeydown',
        'onkeypress',
        'onkeyup',
        'onlanguagechange',
        'onload',
        'onloadeddata',
        'onloadedmetadata',
        'onloadstart',
        'onlostpointercapture',
        'onmessage',
        'onmessageerror',
        'onmousedown',
        'onmouseenter',
        'onmouseleave',
        'onmousemove',
        'onmouseout',
        'onmouseover',
        'onmouseup',
        'onmousewheel',
        'onoffline',
        'ononline',
        'onpagehide',
        'onpageshow',
        'onpause',
        'onplay',
        'onplaying',
        'onpointercancel',
        'onpointerdown',
        'onpointerenter',
        'onpointerleave',
        'onpointermove',
        'onpointerout',
        'onpointerover',
        'onpointerup',
        'onpopstate',
        'onprogress',
        'onratechange',
        'onrejectionhandled',
        'onreset',
        'onresize',
        'onscroll',
        'onsearch',
        'onseeked',
        'onseeking',
        'onselect',
        'onstalled',
        'onstorage',
        'onsubmit',
        'onsuspend',
        'ontimeupdate',
        'ontoggle',
        'ontransitionend',
        'onunhandledrejection',
        'onunload',
        'onvolumechange',
        'onwaiting',
        'onwebkitanimationend',
        'onwebkitanimationiteration',
        'onwebkitanimationstart',
        'onwebkittransitionend',
        'onwheel',
        'open',
        'openDatabase',
        'opener',
        'origin',
        'outerHeight',
        'outerWidth',
        'pageXOffset',
        'pageYOffset',
        'parent',
        'performance',
        'personalbar',
        'postMessage',
        'print',
        'releaseEvents',
        'resizeBy',
        'resizeTo',
        'screen',
        'screenLeft',
        'screenTop',
        'screenX',
        'screenY',
        'scroll',
        'scrollBy',
        'scrollTo',
        'scrollX',
        'scrollY',
        'scrollbars',
        'self',
        'speechSynthesis',
        'status',
        'statusbar',
        'stop',
        'styleMedia',
        'toolbar',
        'top',
        'visualViewport',
        'webkitRequestFileSystem',
        'webkitResolveLocalFileSystemURL',
        'webkitStorageInfo',
      ],
    },
  },
  {
    // Security lint for the app source, including the Cloudflare Worker. Added for the
    // local DevSecOps audit toolchain (see docs/local_security_setup.md). Deliberately
    // kept at 'warn' so it surfaces findings as advisory telemetry without breaking
    // `pnpm check`; it is NOT wired into CI.
    //
    // Only eslint-plugin-security is used. eslint-plugin-sonarjs was evaluated and
    // dropped: it depends on `yaml`, which perturbed pnpm's peer resolution and pulled a
    // duplicate `vite` instance that broke `tsc`, and its findings here were almost
    // entirely false positives (WGSL `x != x` NaN checks, typed-zero `p - p` idioms).
    files: ['packages/app/src/**/*.{ts,tsx}'],
    plugins: { security },
    rules: {
      // Data-flow / injection sinks. Most relevant to the worker (Node-ish runtime);
      // browser code rarely trips these.
      'security/detect-unsafe-regex': 'warn',
      'security/detect-non-literal-regexp': 'warn',
      'security/detect-non-literal-require': 'warn',
      'security/detect-non-literal-fs-filename': 'warn',
      'security/detect-eval-with-expression': 'warn',
      'security/detect-pseudoRandomBytes': 'warn',
      'security/detect-possible-timing-attacks': 'warn',
      'security/detect-no-csrf-before-method-override': 'warn',
      'security/detect-buffer-noassert': 'warn',
      'security/detect-child-process': 'warn',
      'security/detect-disable-mustache-escape': 'warn',
      'security/detect-new-buffer': 'warn',
      'security/detect-bidi-characters': 'warn',
      // Floods on every computed member access (obj[key]) — off by design.
      'security/detect-object-injection': 'off',
    },
  },
  {
    // The variation-docs content files are large pure-data literals (~5.6k lines
    // of object entries, keyed by the ~400-member AnyVariationType union). Running
    // typescript-eslint's type-aware (`strictTypeChecked`) rules over them is the
    // dominant memory cost of `pnpm lint` — enough to OOM CI's ~2GB heap. They
    // contain no logic, so type-aware linting adds nothing: `tsc` still
    // type-checks them against VariationDocMap, and docs.coverage.test.ts asserts
    // keys/params. Drop them to syntax-only linting to keep peak memory bounded.
    files: ['packages/app/src/flame/variations/docs/content*.ts'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // A command uses what its world gives it (commands/worlds.ts). These modules
    // are the viewer's own, one per page: a command that imports them reaches
    // the viewer from a video export or a check of a take.
    files: ['packages/app/src/commands/builtins/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/arcade/narration'],
              allowImportNames: ['MAX_NARRATION_CHARS'],
              message: 'Use ctx.narrate.',
            },
            {
              group: ['**/flame/glide/runtime'],
              message: 'Use ctx.glideSwitches and ctx.glideRuntime.',
            },
            {
              group: ['**/utils/exportJobs'],
              message: 'Use ctx.exportJobs.',
            },
            {
              group: ['**/recorder/recorder', '**/editorModules'],
              message: 'Use ctx.log.',
            },
          ],
        },
      ],
    },
  },
  {
    // Node dev/build scripts (e.g. the Playwright poster-capture tool). Allow the
    // Node globals plus the browser globals referenced inside page.evaluate /
    // waitForFunction callbacks, and unrestricted console output.
    files: [
      'packages/*/scripts/**/*.mjs',
      'packages/*/astro.config.mjs',
      'scripts/**/*.mjs',
    ],
    languageOptions: {
      globals: {
        process: 'readonly',
        console: 'readonly',
        window: 'readonly',
        // Referenced inside page.evaluate / addInitScript callbacks, which are
        // serialised and run in the browser, not in this Node process.
        document: 'readonly',
        navigator: 'readonly',
        localStorage: 'readonly',
      },
    },
    rules: {
      'no-console': 'off',
      // Same reason as the browser globals above: these appear only inside
      // callbacks that execute in the page.
      'no-restricted-globals': 'off',
    },
  },
)
