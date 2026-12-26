/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Google Analytics id; empty or unset builds the page without it. */
  readonly PUBLIC_GA_ID?: string
  /** 'true' on a build without an id: the analytics question shows and
   *  keeps its answer, and Google is never contacted (src/lib/analytics.ts). */
  readonly PUBLIC_ANALYTICS_PREVIEW?: string
}
