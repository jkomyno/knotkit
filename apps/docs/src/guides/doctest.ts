/**
 * Reads a guide snippet's stated results: every expression line that ends in a
 * literal comment, such as `queue.pop() // 'layout'`, states the value that
 * expression has. One reader feeds both uses — `doctest` turns a statement into
 * an assertion, `runnable` turns it into a logged check — so the snippet, the
 * generated test, and the page that runs the snippet in a browser cannot
 * disagree about which lines are claims.
 */
const statement = /^\s*(const|let|var|for|if|else|while|return|import|export|function|break|continue|\}|\/\/)/
const opensBlock = /[{(,[]\s*$/
const literalStart = /^(-?\d|'|"|\[|\{|true\b|false\b|null\b|undefined\b)/

/** The comment's leading literal: everything before the first top-level ", ", or the whole comment. */
function leadingLiteral(comment: string): string | undefined {
  if (!literalStart.test(comment)) {
    return undefined
  }

  let depth = 0
  let quote: string | undefined

  for (let index = 0; index < comment.length; index += 1) {
    const char = comment[index]

    if (quote !== undefined) {
      quote = char === quote ? undefined : quote
    } else if (char === "'" || char === '"') {
      quote = char
    } else if (char === '[' || char === '{' || char === '(') {
      depth += 1
    } else if (char === ']' || char === '}' || char === ')') {
      depth -= 1
    } else if (depth === 0 && comment.startsWith(', ', index)) {
      return comment.slice(0, index)
    }
  }

  return comment
}

function parses(expression: string): boolean {
  try {
    // Syntax check only: the function is never called.
    void new Function(`return (${expression})`)
    return true
  } catch {
    return false
  }
}

/** One line's stated result: the expression, the literal it should equal, and how far to indent the rewrite. */
export interface SnippetCheck {
  readonly expression: string
  readonly expected: string
  readonly indent: string
}

/** A snippet line, with the claim it states when it states one. */
export interface SnippetLine {
  readonly text: string
  readonly check?: SnippetCheck
}

/** Splits a snippet into lines, marking the ones that state a result. */
export function scanSnippet(snippet: string): readonly SnippetLine[] {
  return snippet.split('\n').map((line) => {
    const at = line.lastIndexOf(' // ')

    if (at === -1 || statement.test(line)) {
      return { text: line }
    }

    const code = line.slice(0, at)
    const literal = leadingLiteral(line.slice(at + 4).trim())

    if (code.trim() === '' || opensBlock.test(code) || literal === undefined || !parses(literal)) {
      return { text: line }
    }

    return {
      text: line,
      check: { expression: code.trim(), expected: literal, indent: /^\s*/.exec(code)?.[0] ?? '' },
    }
  })
}

export interface Doctest {
  readonly source: string
  readonly assertions: number
}

export function doctest(snippet: string): Doctest {
  let assertions = 0
  const lines = scanSnippet(snippet).map((line) => {
    if (line.check === undefined) {
      return line.text
    }

    assertions += 1
    return `${line.check.indent}expect(${line.check.expression}).toEqual(${line.check.expected})`
  })

  return { source: `import { expect } from 'bun:test'\n${lines.join('\n')}`, assertions }
}
