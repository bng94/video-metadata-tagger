// Light/dark theme. Starts from the system setting, then remembers the choice.

export type Theme = 'light' | 'dark'

const KEY = 'theme'

export const initialTheme = (): Theme => {
  const saved = localStorage.getItem(KEY)
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export const applyTheme = (theme: Theme): void => {
  document.documentElement.dataset.theme = theme
  localStorage.setItem(KEY, theme)
}
