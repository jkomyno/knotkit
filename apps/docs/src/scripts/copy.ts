/**
 * One click handler for every copy button on the site. A button names what it
 * copies with exactly one attribute:
 *
 * - `data-copy-text`: the literal text;
 * - `data-copy-url`: a same-origin URL whose body is fetched, then copied;
 * - neither: the `pre code` inside its closest `[data-copy-root]`.
 */
async function sourceText(button: HTMLElement): Promise<string | null> {
  const literal = button.dataset['copyText']

  if (literal !== undefined) {
    return literal
  }

  const url = button.dataset['copyUrl']

  if (url !== undefined) {
    const response = await fetch(url)

    return response.ok ? await response.text() : null
  }

  return button.closest('[data-copy-root]')?.querySelector('pre code')?.textContent ?? null
}

async function copy(button: HTMLElement): Promise<void> {
  const label = button.querySelector<HTMLElement>('[data-copy-label]') ?? button
  const idle = button.dataset['copyIdle'] ?? label.textContent ?? 'Copy'

  button.dataset['copyIdle'] = idle

  try {
    const text = await sourceText(button)

    if (text === null) {
      throw new Error('nothing to copy')
    }

    await navigator.clipboard.writeText(text)
    button.dataset['copied'] = 'true'
    label.textContent = 'Copied'
  } catch {
    label.textContent = 'Copy failed'
  }

  setTimeout(() => {
    button.dataset['copied'] = 'false'
    label.textContent = idle
  }, 1600)
}

document.addEventListener('click', (event) => {
  const button = (event.target as HTMLElement | null)?.closest('[data-copy]')

  if (button instanceof HTMLElement) {
    void copy(button)
  }
})
