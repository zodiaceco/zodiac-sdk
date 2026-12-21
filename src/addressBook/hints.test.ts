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

  it('says in the hint how the address book names the address', async () => {
    await import(join(dir, 'render.ts'))

    expect(hints()).toContain(
      `The signature '(props: InAddressBookAs<"“Partner treasury” on chain 1", "0xaaaa00000000000000000000000000000000aaaa", readonly [1]> & { readonly address: "0xaaaa00000000000000000000000000000000aaaa"; }): AddressRef' of 'eth.address.Partner vault' is deprecated.`
    )
  })

  it('refuses a name the address book does not have as an address', async () => {
    await import(join(dir, 'render.ts'))

    expect(errors()).toEqual([
      "Type 'NotInAddressBook<1>' is not assignable to type 'AddressOrRef'.",
    ])
  })

  it('shows the address of a name the address book has', async () => {
    await import(join(dir, 'render.ts'))

    const source = readFileSync(example, 'utf8')
    const info = service().getQuickInfoAtPosition(
      example,
      source.indexOf('binance =')
    )

    expect(ts.displayPartsToString(info?.displayParts)).toBe(
      'const binance: InAddressBook<"Binance deposit", "0xcccc00000000000000000000000000000000cccc", 1>'
    )
  })

  it('explains the hint on hover over the address', async () => {
    await import(join(dir, 'render.ts'))

    const source = readFileSync(example, 'utf8')
    const info = service().getQuickInfoAtPosition(
      example,
      source.indexOf('address:', source.indexOf("'Partner vault'")) + 1
    )

    expect(
      info?.tags?.map(({ text }) => ts.displayPartsToString(text))
    ).toEqual([
      "In the address book as “Partner treasury” on chain 1. Pushing this declaration renames it. Ignore this if that is what you want, or use the address book's name.",
    ])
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

const deprecations = () =>
  service()
    .getSuggestionDiagnostics(example)
    .filter(({ reportsDeprecated }) => reportsDeprecated)

const struckThrough = () => {
  const source = readFileSync(example, 'utf8')

  return deprecations().map(({ start, length }) =>
    source.slice(start, start + (length ?? 0))
  )
}

const hints = () =>
  deprecations().map(({ messageText }) =>
    ts.flattenDiagnosticMessageText(messageText, ' ')
  )

const errors = () =>
  service()
    .getSemanticDiagnostics(example)
    .map(({ messageText }) => ts.flattenDiagnosticMessageText(messageText, ' '))
