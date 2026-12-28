import { Component, type ReactNode } from 'react'

interface ErrorScreenProps {
  children: ReactNode
}

interface ErrorScreenState {
  error?: unknown
}

/**
 * Shown in place of the app when drawing it fails, because React empties the window otherwise.
 * A class, since React has no function version of this.
 */
export default class ErrorScreen extends Component<ErrorScreenProps, ErrorScreenState> {
  state: ErrorScreenState = {}

  static getDerivedStateFromError(error: unknown): ErrorScreenState {
    return { error: error ?? 'Unknown error' }
  }

  render() {
    const { error } = this.state
    if (error === undefined) return this.props.children
    return (
      <div className="error-screen" role="alert">
        <h2>Something went wrong</h2>
        <p>The window ran into an error. Reload to open your folder again. Choices you hadn't applied will be lost.</p>
        <p className="mono error-text">{error instanceof Error ? error.message : String(error)}</p>
        <button type="button" className="btn primary" onClick={() => location.reload()}>
          Reload
        </button>
      </div>
    )
  }
}
