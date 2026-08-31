declare module 'bun' {
  class WebView implements AsyncDisposable {
    constructor(options?: {
      readonly width?: number
      readonly height?: number
      readonly console?: (type: string, ...args: unknown[]) => void
    })
    navigate(url: string): Promise<void>
    evaluate(expression: string): Promise<unknown>
    close(): void
  }
}
