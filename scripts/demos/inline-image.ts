type ImageProtocol = 'kitty' | 'iterm'

export function imageProtocol(env: NodeJS.ProcessEnv): ImageProtocol | undefined {
  if (env.TMUX || env.STY) {
    return undefined
  }

  if (env.TERM_PROGRAM === 'iTerm.app') {
    return 'iterm'
  }

  if (env.TERM === 'xterm-ghostty' || env.TERM === 'xterm-kitty' || env.TERM_PROGRAM === 'ghostty') {
    return 'kitty'
  }

  return undefined
}

export function inlineImage(png: Uint8Array, protocol: ImageProtocol, columns: number, rows: number): string {
  const payload = png.toBase64()

  if (protocol === 'iterm') {
    return `\u001b]1337;File=size=${png.length};width=${columns};height=${rows};inline=1:${payload}\u0007\n`
  }

  // Reserve the rows before placing the image so it can fit even at the bottom of the viewport.
  let output = '\n'.repeat(rows) + `\u001b[${rows}A\r`
  const chunkSize = 4096

  for (let offset = 0; offset < payload.length; offset += chunkSize) {
    const metadata = offset === 0 ? `a=T,f=100,q=2,c=${columns},r=${rows},C=1,` : ''
    const more = offset + chunkSize < payload.length ? 1 : 0

    output += `\u001b_G${metadata}m=${more};${payload.slice(offset, offset + chunkSize)}\u001b\\`
  }

  return output + `\u001b[${rows}B\r`
}
