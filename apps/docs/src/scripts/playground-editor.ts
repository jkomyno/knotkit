/**
 * Lazy-loaded CodeMirror 6 TypeScript editor + in-browser ts-blank-space
 * stripper for GuideRunner. Never loaded on read-only page visits.
 */
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { javascript } from '@codemirror/lang-javascript'
import { bracketMatching, HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language'
import { Compartment, EditorState } from '@codemirror/state'
import { EditorView, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'

export interface PlaygroundEditorHandle {
  readonly value: () => string
  readonly replace: (next: string) => void
  readonly focus: () => void
  readonly destroy: () => void
}

const lightTokens = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], color: '#cf222e' },
  { tag: [tags.string, tags.special(tags.string)], color: '#0a3069' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#6e7781' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: '#0550ae' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#8250df' },
  { tag: [tags.typeName, tags.className], color: '#953800' },
  { tag: [tags.propertyName, tags.definition(tags.variableName)], color: '#1f2328' },
])

const darkTokens = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.modifier], color: '#ff7b72' },
  { tag: [tags.string, tags.special(tags.string)], color: '#a5d6ff' },
  { tag: [tags.comment, tags.lineComment, tags.blockComment], color: '#8b949e' },
  { tag: [tags.number, tags.bool, tags.null, tags.atom], color: '#79c0ff' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: '#d2a8ff' },
  { tag: [tags.typeName, tags.className], color: '#ffa657' },
  { tag: [tags.propertyName, tags.definition(tags.variableName)], color: '#e6edf3' },
])

const baseTheme = EditorView.theme({
  '&': {
    fontSize: '0.8125rem',
    backgroundColor: 'var(--sl-color-black)',
    color: 'var(--sl-color-white)',
  },
  '&.cm-focused': {
    outline: 'none',
  },
  '.cm-scroller': {
    fontFamily: 'var(--sl-font-mono)',
    lineHeight: '1.65',
    maxHeight: '24rem',
    overflow: 'auto',
  },
  '.cm-content': {
    padding: '0.75rem 0',
    caretColor: 'var(--sl-color-accent)',
  },
  '.cm-line': {
    padding: '0 0.9rem 0 0.65rem',
  },
  '.cm-gutters': {
    backgroundColor: 'var(--kx-panel)',
    color: 'var(--kx-muted)',
    borderRight: '1px solid var(--kx-line)',
    fontSize: '0.75rem',
    userSelect: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': {
    padding: '0 0.65rem 0 0.75rem',
    minWidth: '2.25rem',
  },
  '.cm-activeLine': {
    backgroundColor: 'color-mix(in oklab, var(--kx-hover) 65%, transparent)',
  },
  '.cm-activeLineGutter': {
    backgroundColor: 'var(--kx-hover)',
    color: 'var(--sl-color-white)',
  },
  '.cm-selectionBackground, ::selection': {
    backgroundColor: 'color-mix(in oklab, var(--sl-color-accent) 26%, transparent) !important',
  },
  '.cm-cursor': {
    borderLeftColor: 'var(--sl-color-accent)',
    borderLeftWidth: '1.5px',
  },
})

function isLightTheme(): boolean {
  return document.documentElement.dataset['theme'] === 'light'
}

export function mountPlaygroundEditor(
  parent: HTMLElement,
  initialValue: string,
  callbacks: { readonly onRun: () => void; readonly onChange: (value: string) => void },
): PlaygroundEditorHandle {
  const themeCompartment = new Compartment()
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: initialValue,
      extensions: [
        lineNumbers(),
        highlightActiveLine(),
        history(),
        indentOnInput(),
        bracketMatching(),
        javascript({ typescript: true }),
        baseTheme,
        themeCompartment.of(syntaxHighlighting(isLightTheme() ? lightTokens : darkTokens)),
        keymap.of([
          {
            key: 'Mod-Enter',
            run: () => {
              callbacks.onRun()
              return true
            },
          },
          indentWithTab,
          ...defaultKeymap,
          ...historyKeymap,
        ]),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) {
            callbacks.onChange(update.state.doc.toString())
          }
        }),
      ],
    }),
  })
  const observer = new MutationObserver(() => {
    view.dispatch({
      effects: themeCompartment.reconfigure(syntaxHighlighting(isLightTheme() ? lightTokens : darkTokens)),
    })
  })

  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

  return {
    value: () => view.state.doc.toString(),
    replace: (next: string) => {
      view.dispatch({
        // oxlint-disable-next-line knotkit/banned-member -- CodeMirror ChangeSpec property
        changes: { from: 0, to: view.state.doc.length, insert: next },
      })
    },
    focus: () => view.focus(),
    destroy: () => {
      observer.disconnect()
      view.destroy()
    },
  }
}

const importPattern = /^\s*import\b[\s\S]*?\bfrom\s+['"](knotkit\/[^'"]+)['"]/gm
const nonExpressionStart =
  /^\s*(const|let|var|for|if|else|while|return|import|export|function|class|type|interface|try|catch|finally|throw|break|continue|\}|\/\/)/
const opensExpression = /[{(,[]\s*$/

/**
 * Strips TypeScript annotations in-browser via ts-blank-space (preserving 1:1
 * line numbers) and instruments trailing `expr // ...` lines so edited snippets
 * print their results without requiring manual `console.log` calls.
 */
export async function compileEditedSnippet(tsSource: string): Promise<{
  readonly code: string
  readonly specifiers: readonly string[]
}> {
  const { default: tsBlankSpace } = await import('ts-blank-space')
  const specifiers = [...new Set([...tsSource.matchAll(importPattern)].map((match) => match[1] ?? '').filter(Boolean))]
  const instrumented = tsSource
    .split('\n')
    .map((line) => {
      const at = line.lastIndexOf(' // ')

      if (at !== -1 && !nonExpressionStart.test(line)) {
        const code = line.slice(0, at)
        const trimmed = code.trim()

        if (trimmed !== '' && !opensExpression.test(code) && !trimmed.includes('=')) {
          const indent = /^\s*/.exec(code)?.[0] ?? ''

          return `${indent}console.log(${JSON.stringify(`${trimmed}  →`)}, (${trimmed}))`
        }
      }

      return line
    })
    .join('\n')
  const code = tsBlankSpace(instrumented)

  return { code, specifiers }
}
