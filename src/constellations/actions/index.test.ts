import { describe, expect, it } from 'bun:test'
import * as actions from './index'

describe('actions entry point', () => {
  it('publishes the four helpers and nothing else', () => {
    // `@zodiaceco/sdk/actions` is a published entrypoint: everything exported
    // here is API we owe consumers. Entry shapes and the rendering `push()`
    // does live in ../permissionEntries so they stay private.
    expect(Object.keys(actions).sort()).toEqual([
      'custom',
      'defikit',
      'swap',
      'transfer',
    ])
  })
})
