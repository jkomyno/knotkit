export interface UseExample {
  readonly code: string
  readonly continued: boolean
}

export function parseUseExamples(readme: string): readonly UseExample[] {
  const section = /^## Use\s*$([\s\S]*?)(?=^## )/m.exec(readme)?.[1]

  if (section === undefined) {
    return []
  }

  return [...section.matchAll(/^```ts([^\n]*)\n([\s\S]*?)^```/gm)].map((match) => ({
    code: (match[2] ?? '').trimEnd(),
    continued: /\bcontinue\b/.test(match[1] ?? ''),
  }))
}
