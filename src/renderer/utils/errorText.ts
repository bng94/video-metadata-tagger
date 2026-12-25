/** An error's message, without the prefix Electron adds to errors from the main process. */
export const errorText = (err: unknown): string =>
  err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '') : String(err)
