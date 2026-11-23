/**
 * Turns a guide snippet into a test: every expression line that ends in a
 * literal comment, such as `queue.pop() // 'layout'`, becomes an assertion
 * that the expression equals that literal. A comment may continue in prose
 * after the literal: `observe(40) // 30, after 10 left the window`.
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

export interface Doctest {
  readonly source: string
  readonly assertions: number
}

export function doctest(snippet: string): Doctest {
  let assertions = 0
  const lines = snippet.split('\n').map((line) => {
    const at = line.lastIndexOf(' // ')
    if (at === -1 || statement.test(line)) {
      return line
    }
    const code = line.slice(0, at)
    const literal = leadingLiteral(line.slice(at + 4).trim())
    if (code.trim() === '' || opensBlock.test(code) || literal === undefined || !parses(literal)) {
      return line
    }
    assertions += 1
    const indent = /^\s*/.exec(code)?.[0] ?? ''
    return `${indent}expect(${code.trim()}).toEqual(${literal})`
  })
  return { source: `import { expect } from 'bun:test'\n${lines.join('\n')}`, assertions }
}
