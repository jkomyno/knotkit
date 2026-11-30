import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { StaticDemo } from './render-figures'

export function staticDemoFile(group: 'packages' | 'problems', name: string): string {
  const directory = group === 'packages' ? 'src/data/module-figures' : 'public/data/problem-figures'

  return path.join(directory, name + '.json')
}

export function readStaticDemo(group: 'packages' | 'problems', name: string): StaticDemo {
  return JSON.parse(readFileSync(staticDemoFile(group, name), 'utf8')) as StaticDemo
}
