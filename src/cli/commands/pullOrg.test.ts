import { afterEach, describe, expect, it, mock } from 'bun:test'
import { getAddress } from 'ethers'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import ts from 'typescript'
import { ApiRequestError } from '../../api/handleApiError'

const mockUsers = [
  {
    id: 'user-1',
    fullName: 'Alice Example',
    personalSafes: {},
  },
  {
    id: 'user-2',
    fullName: 'Bob Example',
    personalSafes: {},
  },
  // Names are free text: some read as numbers but aren't canonical ones.
  { id: 'user-3', fullName: '007', personalSafes: {} },
  { id: 'user-4', fullName: '12345678901234567890', personalSafes: {} },
  { id: 'user-5', fullName: '42', personalSafes: {} },
]

const mockAccounts = [
  {
    workspaceId: 'ws-1',
    workspaceName: 'Test Workspace',
    accounts: [
      {
        id: 'vault-1',
        type: 'SAFE',
        label: 'Treasury',
        chain: 1,
        address: '0xaaaa00000000000000000000000000000000aaaa',
        vault: true,
        spec: null,
        threshold: 3,
        owners: [
          '0xbbbb00000000000000000000000000000000bbbb',
          '0xcccc00000000000000000000000000000000cccc',
          '0xdddd00000000000000000000000000000000dddd',
        ],
        modules: ['0xffff00000000000000000000000000000000ffff'],
      },
      {
        id: 'roles-1',
        type: 'ROLES',
        label: 'Ops Roles',
        chain: 1,
        address: '0xffff00000000000000000000000000000000ffff',
        vault: false,
        spec: { ref: 'ops', type: 'ROLES', chain: 1 },
      },
      // Known only by address — a Safe owner, so the codegen has no key for
      // it.
      {
        id: 'owner-1',
        type: 'SAFE',
        label: null,
        chain: 1,
        address: '0xdddd00000000000000000000000000000000dddd',
        vault: false,
        spec: null,
      },
      // Shares `Treasury` with the mainnet safe above, on another chain —
      // one the indexer does not track, so it comes without its state.
      {
        id: 'vault-2',
        type: 'SAFE',
        label: 'Treasury',
        chain: 100,
        address: '0x9999000000000000000000000000000000009999',
        vault: true,
        spec: null,
      },
      // Shares `Treasury` with the mainnet safe above, on the same chain.
      {
        id: 'vault-3',
        type: 'SAFE',
        label: 'Treasury',
        chain: 1,
        address: '0x8888000000000000000000000000000000008888',
        vault: true,
        spec: null,
      },
    ],
  },
]

const mockAddressBook = mock(() =>
  Promise.resolve([
    {
      address: '0xaaaa00000000000000000000000000000000aaaa',
      name: 'Ops wallet',
      chains: 'all',
    },
    {
      address: '0xbbbb00000000000000000000000000000000bbbb',
      name: 'Router',
      chains: [1, 100],
    },
  ])
)

mock.module('../../api', () => ({
  ApiRequestError,
  AddressBookApiClient: class {
    getAddressBook() {
      return mockAddressBook()
    }
  },
  OrganizationApiClient: class {
    getOrganization() {
      return Promise.resolve({ id: 'org-1', name: 'Test Org' })
    }
    listUsers() {
      return Promise.resolve(mockUsers)
    }
    listAccounts() {
      return Promise.resolve(mockAccounts)
    }
  },
}))

describe('pullOrg', () => {
  const tmpDir = join(tmpdir(), `zodiac-os-codegen-test-${Date.now()}`)

  it('writes the address book, by chain', async () => {
    const rootDir = join(tmpDir, 'address-book')
    mkdirSync(rootDir, { recursive: true })

    const { pullOrg } = await import('./pullOrg')
    await pullOrg({ apiKey: 'zodiac_test-key', rootDir })

    const { addressBook } = await import(join(rootDir, '.zodiac', 'index.js'))

    expect(addressBook.names).toEqual({
      all: { 'Ops wallet': '0xaaaa00000000000000000000000000000000aaaa' },
      1: { Router: '0xbbbb00000000000000000000000000000000bbbb' },
      100: { Router: '0xbbbb00000000000000000000000000000000bbbb' },
    })
  })

  it('writes an empty address book when Zodiac serves none', async () => {
    mockAddressBook.mockImplementationOnce(() =>
      Promise.reject(
        new ApiRequestError('404 Not Found', {
          status: 404,
          statusText: 'Not Found',
        })
      )
    )
    const rootDir = join(tmpDir, 'no-address-book')
    mkdirSync(rootDir, { recursive: true })

    const { pullOrg } = await import('./pullOrg')
    await pullOrg({ apiKey: 'zodiac_test-key', rootDir })

    const { addressBook } = await import(join(rootDir, '.zodiac', 'index.js'))

    expect(addressBook.entries).toEqual([])
  })

  afterEach(() => {
    rmSync(tmpDir, { recursive: true, force: true })
  })

  // A Safe reads as the account it names, with the state `/accounts` lists
  // for it. Only what a constellation declares is pushed, so this is for
  // reading only.
  it('gives a Safe the owners, threshold and modules it is listed with', async () => {
    mkdirSync(tmpDir, { recursive: true })

    const { pullOrg } = await import('./pullOrg')
    await pullOrg({ apiKey: 'zodiac_test-key', rootDir: tmpDir })

    const { accounts } = await import(join(tmpDir, '.zodiac', 'index.js'))
    const { safes } = accounts['Test Workspace']

    expect(
      safes[1][
        `Treasury (${getAddress('0xaaaa00000000000000000000000000000000aaaa')})`
      ]
    ).toEqual({
      id: 'vault-1',
      label: 'Treasury',
      address: '0xaaaa00000000000000000000000000000000aaaa',
      chain: 1,
      vault: true,
      threshold: 3,
      owners: [
        '0xbbbb00000000000000000000000000000000bbbb',
        '0xcccc00000000000000000000000000000000cccc',
        '0xdddd00000000000000000000000000000000dddd',
      ],
      modules: ['0xffff00000000000000000000000000000000ffff'],
    })
  })

  // The indexer does not track every chain, and an app that predates the
  // Safe state lists none: the account is still there to be named.
  it('lists a Safe without state it is not listed with', async () => {
    mkdirSync(tmpDir, { recursive: true })

    const { pullOrg } = await import('./pullOrg')
    await pullOrg({ apiKey: 'zodiac_test-key', rootDir: tmpDir })

    const { accounts } = await import(join(tmpDir, '.zodiac', 'index.js'))

    expect(accounts['Test Workspace'].safes[100].Treasury).toEqual({
      id: 'vault-2',
      label: 'Treasury',
      address: '0x9999000000000000000000000000000000009999',
      chain: 100,
      vault: true,
    })
  })

  // A constellation is scoped to one chain, so a label is only ambiguous
  // between accounts on that chain. Suffixing across chains would make every
  // multi-chain workspace address its accounts by address rather than by name.
  it('groups accounts by chain and only disambiguates within one', async () => {
    mkdirSync(tmpDir, { recursive: true })

    const { pullOrg } = await import('./pullOrg')
    await pullOrg({ apiKey: 'zodiac_test-key', rootDir: tmpDir })

    const { accounts } = await import(join(tmpDir, '.zodiac', 'index.js'))
    const { safes } = accounts['Test Workspace']

    expect(Object.keys(safes)).toEqual(['1', '100'])
    expect(Object.keys(safes[1]).sort()).toEqual([
      `Treasury (${getAddress('0x8888000000000000000000000000000000008888')})`,
      `Treasury (${getAddress('0xaaaa00000000000000000000000000000000aaaa')})`,
    ])
    expect(Object.keys(safes[100])).toEqual(['Treasury'])
    // The suffix keys the namespace; the label stays what the user gave it.
    expect(safes[100].Treasury.label).toBe('Treasury')
    expect(
      safes[1][
        `Treasury (${getAddress('0x8888000000000000000000000000000000008888')})`
      ].label
    ).toBe('Treasury')
  })

  // `007` unquoted is a legacy octal literal, a syntax error in strict code,
  // and an unquoted 20-digit key is rounded to another number. Only keys that
  // read back as themselves may go unquoted.
  it('keeps keys that only look like numbers as written', async () => {
    mkdirSync(tmpDir, { recursive: true })

    const { pullOrg } = await import('./pullOrg')
    await pullOrg({ apiKey: 'zodiac_test-key', rootDir: tmpDir })

    const outDir = join(tmpDir, '.zodiac')
    const js = readFileSync(join(outDir, 'index.js'), 'utf-8')
    const dts = readFileSync(join(outDir, 'index.d.ts'), 'utf-8')
    for (const source of [js, dts]) {
      expect(source).toContain('"007":')
      expect(source).toContain('"12345678901234567890":')
      expect(source).toMatch(/\s42:/)
    }

    const { users } = await import(join(outDir, 'index.js'))
    expect(Object.keys(users)).toEqual(
      expect.arrayContaining(['007', '12345678901234567890', '42'])
    )
  })

  it('writes JS and d.ts to .zodiac/', async () => {
    mkdirSync(tmpDir, { recursive: true })

    const { pullOrg } = await import('./pullOrg')
    await pullOrg({ apiKey: 'zodiac_test-key', rootDir: tmpDir })

    const outDir = join(tmpDir, '.zodiac')

    // package.json is written and pins CJS
    const pkg = JSON.parse(readFileSync(join(outDir, 'package.json'), 'utf-8'))
    expect(pkg.type).toBe('commonjs')
    expect(pkg.main).toBe('index.js')
    expect(pkg.types).toBe('index.d.ts')

    // JS file is written with CJS exports
    const js = readFileSync(join(outDir, 'index.js'), 'utf-8')
    expect(js).toContain('exports.organization')
    expect(js).toContain('"org-1"')
    expect(js).toContain('exports.users')
    expect(js).toContain('exports.accounts')
    expect(js).toContain('"Alice Example"')
    expect(js).toContain('Treasury')
    expect(js).toContain('safes:')
    expect(js).toContain('rolesMods:')
    expect(js).toContain('delays:')
    expect(js).toContain('vault: true')

    // d.ts file is written
    const dts = readFileSync(join(outDir, 'index.d.ts'), 'utf-8')
    expect(dts).toContain('export declare const organization')
    expect(dts).toContain('export declare const users')
    expect(dts).toContain('export declare const accounts')
    expect(dts).toContain('declare global')
    expect(dts).toContain('ZodiacGeneratedCodegen')
  })

  // The declarations are written out rather than compiled, so they have to
  // say exactly what TypeScript infers for the generated values `as const`:
  // the literal shapes are what `constellation()` completes labels from.
  it('declares the types TypeScript gives the values as const', async () => {
    mkdirSync(tmpDir, { recursive: true })

    const { pullOrg } = await import('./pullOrg')
    await pullOrg({ apiKey: 'zodiac_test-key', rootDir: tmpDir })

    const js = ts.createSourceFile(
      'index.js',
      readFileSync(join(tmpDir, '.zodiac', 'index.js'), 'utf-8'),
      ts.ScriptTarget.ESNext
    )
    const asConst = js.statements.flatMap((statement) => {
      if (!ts.isExpressionStatement(statement)) return []
      const { expression } = statement
      if (
        !ts.isBinaryExpression(expression) ||
        !ts.isPropertyAccessExpression(expression.left) ||
        expression.left.expression.getText(js) !== 'exports' ||
        // Its type is the address book's own, not the one of its value.
        expression.left.name.text === 'addressBook'
      ) {
        return []
      }
      return [
        `export const ${expression.left.name.text} = ${expression.right.getText(js)} as const`,
      ]
    })

    expect(asConst).toHaveLength(3)

    writeFileSync(join(tmpDir, 'asConst.ts'), asConst.join('\n'))
    writeFileSync(
      join(tmpDir, 'check.ts'),
      `import type * as generated from './.zodiac'
import type * as asConst from './asConst'
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false
export const organization: Equals<typeof generated.organization, typeof asConst.organization> = true
export const users: Equals<typeof generated.users, typeof asConst.users> = true
export const accounts: Equals<typeof generated.accounts, typeof asConst.accounts> = true
`
    )

    const program = ts.createProgram([join(tmpDir, 'check.ts')], {
      strict: true,
      noEmit: true,
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      moduleResolution: ts.ModuleResolutionKind.Bundler,
      types: [],
    })

    expect(
      ts
        .getPreEmitDiagnostics(program)
        .map(({ messageText }) =>
          ts.flattenDiagnosticMessageText(messageText, '\n')
        )
    ).toEqual([])
  }, 30_000)
})
