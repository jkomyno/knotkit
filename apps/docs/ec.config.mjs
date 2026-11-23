// @ts-check
/**
 * Expressive Code's configuration file.
 *
 * It lives here rather than in `astro.config.ts` because the Twoslash plugin is
 * not serializable to JSON, and Starlight's `<Code>` component (used by the
 * generated guide pages) needs to read the same configuration at render time.
 * Expressive Code merges this file over the integration's options.
 */
import { defineEcConfig } from '@astrojs/starlight/expressive-code'
import ecTwoSlash from 'expressive-code-twoslash'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const docsRoot = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(docsRoot, '../..')

export default defineEcConfig({
  themes: ['github-dark-default', 'github-light-default'],
  styleOverrides: {
    borderRadius: 'var(--kx-radius)',
    borderWidth: '1px',
    borderColor: 'var(--kx-line)',
    codeBackground: 'var(--kx-panel)',
    codeFontFamily: 'var(--sl-font-mono)',
    codeFontSize: '0.8125rem',
    codePaddingBlock: '0.9rem',
    codePaddingInline: '1rem',
    uiFontFamily: 'var(--sl-font)',
    uiFontSize: '0.75rem',
    // A flat header: the file name on the left, the copy button on the right, one
    // hairline under both. No tab shape and no accent line on the active tab.
    frames: {
      shadowColor: 'transparent',
      frameBoxShadowCssValue: 'none',
      editorActiveTabBackground: 'transparent',
      editorActiveTabForeground: 'var(--sl-color-gray-2)',
      editorTabBarBackground: 'var(--kx-panel)',
      editorTabBarBorderColor: 'var(--kx-line)',
      editorTabBarBorderBottomColor: 'var(--kx-line)',
      editorActiveTabIndicatorHeight: '0',
      editorActiveTabIndicatorTopColor: 'transparent',
      editorActiveTabIndicatorBottomColor: 'transparent',
      editorTabBorderRadius: '0',
      editorTabsMarginBlockStart: '0',
      inlineButtonForeground: 'var(--kx-muted)',
      inlineButtonBorder: 'var(--kx-line)',
      inlineButtonBorderOpacity: '1',
      terminalTitlebarBackground: 'var(--kx-panel)',
      terminalTitlebarForeground: 'var(--kx-muted)',
      terminalTitlebarBorderBottomColor: 'var(--kx-line)',
    },
    // Hover popups share the page's surfaces rather than the editor theme's.
    twoSlash: {
      popupDocsMaxHeight: '12rem',
      background: ['var(--kx-panel)', 'var(--kx-panel)'],
      borderColor: ['var(--kx-line-strong)', 'var(--kx-line-strong)'],
      textColor: ['var(--sl-color-gray-1)', 'var(--sl-color-gray-1)'],
      hoverUnderlineColor: ['var(--sl-color-gray-4)', 'var(--sl-color-gray-4)'],
      tagColor: ['var(--sl-color-text-accent)', 'var(--sl-color-text-accent)'],
      linkColor: ['var(--sl-color-text-accent)', 'var(--sl-color-text-accent)'],
      linkColorHover: ['var(--sl-color-white)', 'var(--sl-color-white)'],
      linkColorVisited: ['var(--sl-color-text-accent)', 'var(--sl-color-text-accent)'],
      linkColorActive: ['var(--sl-color-white)', 'var(--sl-color-white)'],
    },
  },
  plugins: [
    ecTwoSlash({
      cwd: repoRoot,
      instanceConfigs: { twoslash: { explicitTrigger: true, languages: ['ts', 'tsx'] } },
      twoslashOptions: {
        compilerOptions: {
          // Twoslash type-checks a snippet with a real compiler, so `knotkit/<name>`
          // resolves the way the `@knotkit/source` export condition does: against the
          // package source. The `/wire` pattern is listed first because TypeScript
          // picks the longest matching prefix.
          baseUrl: repoRoot,
          paths: {
            'knotkit/*/wire': ['packages/*/src/wire.ts'],
            'knotkit/*': ['packages/*/src/index.ts'],
          },
          moduleResolution: 100, // Bundler
          target: 99, // ESNext
          strict: true,
          skipLibCheck: true,
        },
      },
    }),
  ],
})
