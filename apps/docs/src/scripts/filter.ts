/**
 * Text filtering for a server-rendered list. Each item carries data-search;
 * a group hides when every item in it is hidden.
 */
export function attachFilter(): void {
  const input = document.querySelector<HTMLInputElement>('[data-filter-input]')
  const items = [...document.querySelectorAll<HTMLElement>('[data-filter-item]')]
  const groups = [...document.querySelectorAll<HTMLElement>('[data-filter-group]')]
  const empty = document.querySelector<HTMLElement>('[data-filter-empty]')

  if (input === null) {
    return
  }

  const apply = (): void => {
    const terms = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean)

    let shown = 0

    for (const item of items) {
      const haystack = item.dataset['search'] ?? ''
      const visible = terms.every((term) => haystack.includes(term))

      item.hidden = !visible

      if (visible) {
        shown += 1
      }
    }

    for (const group of groups) {
      group.hidden = [...group.querySelectorAll<HTMLElement>('[data-filter-item]')].every((item) => item.hidden)
    }

    if (empty !== null) {
      empty.hidden = shown !== 0
    }
  }

  input.addEventListener('input', apply)
}
