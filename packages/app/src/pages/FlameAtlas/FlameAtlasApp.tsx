/** Standalone entry for the flame atlas, without mounting the editor. */
import { ErrorBoundary } from 'solid-js'
import { FlameAtlasPage } from './FlameAtlasPage'
import ui from './FlameAtlasPage.module.css'

export function FlameAtlasApp() {
  return (
    <ErrorBoundary
      fallback={(error) => {
        console.error(error)
        return (
          <main class={ui.failure}>
            <h1>The atlas could not open</h1>
            <p>Reload this page to try again, or return to the studio.</p>
            <a href="/">Return to studio</a>
          </main>
        )
      }}
    >
      <FlameAtlasPage />
    </ErrorBoundary>
  )
}
