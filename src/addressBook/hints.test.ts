import { describe, expect, it } from 'bun:test'
import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import ts from 'typescript'
import { renderAddressBook } from './codegen'

const dir = join(import.meta.dir, '../../examples/address-book-hints')

describe('address book hints', () => {
  it('strikes through only declarations that rename something', async () => {
    await import(join(dir, 'render.ts'))

    expect(struckThrough()).toEqual([
      "'Partner vault'",
      "'Operations'",
      "'Ops wallet'",
    ])
  })

  it('shows the address book names on the declared address', async () => {
    await import(join(dir, 'render.ts'))

    expect(hoverAddressAfter("'Partner vault'")).toBe(
      `In the address book as "Partner treasury" on chain 1. A declaration with another name renames it when pushed. Ignore this if that is what you want, or use the address book's name.`
    )
  })

  it('stays fast for a large address book', () => {
    const entries = Array.from({ length: 3000 }, (_, index) => ({
      address:
        `0x${index.toString(16).padStart(40, '0')}` as Lowercase<`0x${string}`>,
      name: `Entry ${index}`,
      chains: [1] as const,
    }))
    const file = join(dir, 'generated.d.ts')
    const original = readFileSync(file, 'utf8')

    try {
      writeFileSync(file, `${renderAddressBook(entries).types}\n`)
      const start = performance.now()
      struckThrough()
      expect(performance.now() - start).toBeLessThan(5000)
    } finally {
      writeFileSync(file, original)
    }
  })
})

const service = () => {
  const config = ts.getParsedCommandLineOfConfigFile(
    join(dir, 'tsconfig.json'),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} }
  )

  if (config == null) throw new Error('Cannot read the example tsconfig')

  return ts.createLanguageService({
    getScriptFileNames: () => config.fileNames,
    getScriptVersion: () => '1',
    getScriptSnapshot: (file) =>
      ts.sys.fileExists(file)
        ? ts.ScriptSnapshot.fromString(readFileSync(file, 'utf8'))
        : undefined,
    getCurrentDirectory: () => dir,
    getCompilationSettings: () => config.options,
    getDefaultLibFileName: ts.getDefaultLibFilePath,
    fileExists: ts.sys.fileExists,
    readFile: ts.sys.readFile,
    directoryExists: ts.sys.directoryExists,
    getDirectories: ts.sys.getDirectories,
  })
}

const example = join(dir, 'example.ts')

const struckThrough = () => {
  const source = readFileSync(example, 'utf8')
  const languageService = service()

  expect(
    languageService
      .getSemanticDiagnostics(example)
      .map(({ messageText }) =>
        ts.flattenDiagnosticMessageText(messageText, ' ')
      )
  ).toEqual([])

  return languageService
    .getSuggestionDiagnostics(example)
    .filter(({ reportsDeprecated }) => reportsDeprecated)
    .map(({ start, length }) => source.slice(start, start + (length ?? 0)))
}

const hoverAddressAfter = (marker: string) => {
  const source = readFileSync(example, 'utf8')
  const position = source.indexOf('address:', source.indexOf(marker)) + 1
  const info = service().getQuickInfoAtPosition(example, position)

  return info?.tags?.map(({ text }) => ts.displayPartsToString(text)).join('')
}
