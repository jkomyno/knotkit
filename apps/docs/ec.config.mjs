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
import { readFileSync } from 'node:fs'
import path from 'node:path'

// Astro bundles this config into the prerender directory. The working directory stays at apps/docs.
const docsRoot = process.cwd()
/** @type {Record<string, string>} */
const aliases = JSON.parse(readFileSync(path.join(docsRoot, 'src/data/aliases.json'), 'utf8'))
const paths = Object.fromEntries(Object.entries(aliases).map(([name, source]) => [name, [source]]))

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
      cwd: docsRoot,
      instanceConfigs: { twoslash: { explicitTrigger: true, languages: ['ts', 'tsx'] } },
      twoslashOptions: {
        // Share the TypeScript language service across examples within this production build.
        cache: process.env.NODE_ENV === 'production' ? new Map() : true,
        compilerOptions: {
          baseUrl: docsRoot,
          paths,
          moduleResolution: 100, // Bundler
          target: 99, // ESNext
          lib: ['lib.esnext.d.ts', 'lib.dom.d.ts'],
          strict: true,
          skipLibCheck: true,
        },
      },
    }),
  ],
})
