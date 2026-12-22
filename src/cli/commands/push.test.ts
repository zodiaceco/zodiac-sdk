import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  mock,
  spyOn,
} from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ApiRequestError } from '../../api'
import { ConstellationRejectedError } from '../../constellations'

const mockPush = mock()
const mockSpecify = mock()
const mockCheck = mock()
const mockOpen = mock()
const mockExchange = mock()
const mockStage = mock()

mock.module('../../constellations/commands', () => ({
  ConstellationRejectedError,
  check: mockCheck,
  push: mockPush,
  specify: mockSpecify,
}))
mock.module('open', () => ({ default: mockOpen }))
mock.module('../../addressBook/stage', () => ({
  stageDeclarations: mockStage,
}))
mock.module('../../api/oidc', () => ({
  exchangeGitHubOidcToken: mockExchange,
  canRequestGitHubIdToken: () => true,
}))

const { pushEntrypoint } = await import('./push')

/**
 * An entrypoint module exporting nothing to push, next to a config file
 * holding the API key to push with.
 */
const createProject = (source = 'export {}\n') => {
  const dir = mkdtempSync(join(tmpdir(), 'zodiac-push-test-'))
  const entrypoint = join(dir, 'index.ts')
  const config = join(dir, 'zodiac.config.ts')

  writeFileSync(entrypoint, source)
  writeFileSync(config, "export default { apiKey: 'zodiac_from_config' }\n")

  return { entrypoint, config }
}

describe('pushEntrypoint', () => {
  afterEach(() => {
    process.exitCode = 0
    mockPush.mockReset()
    mockSpecify.mockReset()
    mockCheck.mockReset()
    mockOpen.mockReset()
    mockExchange.mockReset()
    mockStage.mockReset()
  })

  it('prints what Zodiac refused and fails without a stack trace', async () => {
    mockPush.mockRejectedValue(
      new ConstellationRejectedError(
        'Production',
        new ApiRequestError('Some policies cannot be held in Zodiac', {
          status: 400,
          statusText: 'Bad Request',
          details: {
            issues: [
              {
                path: ['specification', 0, 'roles', 'treasury_ops', 'policy'],
                message: 'Mark this role as that policy too.',
              },
            ],
          },
        }),
        () => 'opsRoles ("Ops Roles")'
      )
    )

    const error = spyOn(console, 'error').mockImplementation(() => {})

    await pushEntrypoint({ ...createProject(), openInBrowser: false })

    expect(error).toHaveBeenCalledWith(
      [
        'Zodiac refused the constellation "Production". Some policies cannot be held in Zodiac:',
        '  • opsRoles ("Ops Roles") › roles › treasury_ops › policy: Mark this role as that policy too.',
      ].join('\n')
    )
    expect(process.exitCode).toBe(1)

    error.mockRestore()
  })

  it('prints where each pushed constellation can be reviewed', async () => {
    mockPush.mockResolvedValue([{ id: '1', url: 'https://app.zodiac.eco/c/1' }])

    const log = spyOn(console, 'log').mockImplementation(() => {})

    await pushEntrypoint({ ...createProject(), openInBrowser: false })

    expect(log).toHaveBeenCalledWith(
      'Pushed constellation to: https://app.zodiac.eco/c/1'
    )

    log.mockRestore()
  })

  it('pushes with the API key from the config file', async () => {
    mockPush.mockResolvedValue([])

    await pushEntrypoint({ ...createProject(), openInBrowser: false })

    expect(mockPush).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ apiKey: 'zodiac_from_config' })
    )
  })

  it("pushes the project root's constellation by default, wherever it runs", async () => {
    mockPush.mockResolvedValue([])

    const { config } = createProject()
    const root = join(config, '..')

    mkdirSync(join(root, 'constellation'))
    writeFileSync(
      join(root, 'constellation', 'index.ts'),
      'export const ops = "from the root"\n'
    )

    await pushEntrypoint({ config, openInBrowser: false })

    expect(mockPush).toHaveBeenCalledWith(
      { ops: 'from the root' },
      expect.anything()
    )
  })

  it('loads an entrypoint that imports a directory', async () => {
    mockPush.mockResolvedValue([])

    const { entrypoint, config } = createProject()
    const root = join(config, '..')

    mkdirSync(join(root, 'roles'))
    writeFileSync(
      join(root, 'roles', 'index.ts'),
      'export const ops: string = "ops"\n'
    )
    writeFileSync(entrypoint, 'export { ops } from "./roles"\n')

    await pushEntrypoint({ entrypoint, config, openInBrowser: false })

    expect(mockPush).toHaveBeenCalledWith({ ops: 'ops' }, expect.anything())
  })

  it("loads the project's .env before the entrypoint", async () => {
    mockPush.mockResolvedValue([])

    const { entrypoint, config } = createProject()
    writeFileSync(join(config, '..', '.env'), 'FIXTURE_TREASURY=0x1234\n')
    writeFileSync(
      entrypoint,
      'export const treasury = process.env.FIXTURE_TREASURY\n'
    )

    try {
      await pushEntrypoint({ entrypoint, config, openInBrowser: false })
    } finally {
      delete process.env.FIXTURE_TREASURY
    }

    expect(mockPush).toHaveBeenCalledWith(
      { treasury: '0x1234' },
      expect.anything()
    )
  })

  it("points the entrypoint at the config's project", async () => {
    mockPush.mockResolvedValue([])

    const { entrypoint, config } = createProject()
    writeFileSync(
      entrypoint,
      'export const root = process.env.ZODIAC_PROJECT_ROOT\n'
    )

    await pushEntrypoint({ entrypoint, config, openInBrowser: false })

    expect(mockPush).toHaveBeenCalledWith(
      { root: join(config, '..') },
      expect.anything()
    )
    // Only while pushing: a script may go on to another project.
    expect(process.env.ZODIAC_PROJECT_ROOT).toBeUndefined()
  })

  it("builds the entrypoint's allow kit from the config, before any pull", async () => {
    mockSpecify.mockReturnValue([])

    const { entrypoint, config } = createProject()
    const root = join(config, '..')
    const weth = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'

    writeFileSync(
      config,
      `export default { contracts: { eth: { weth: '${weth}' } } }\n`
    )
    mkdirSync(join(root, 'abis', 'eth'), { recursive: true })
    writeFileSync(
      join(root, 'abis', 'eth', 'weth.json'),
      JSON.stringify([
        {
          type: 'function',
          name: 'deposit',
          inputs: [],
          outputs: [],
          stateMutability: 'payable',
        },
      ])
    )
    writeFileSync(
      entrypoint,
      [
        `import { allow } from ${JSON.stringify(join(import.meta.dir, '..', '..', 'allow', 'project'))}`,
        'export const deposit = allow.eth.weth.deposit()',
        '',
      ].join('\n')
    )

    const log = spyOn(console, 'log').mockImplementation(() => {})
    try {
      await pushEntrypoint({ entrypoint, config, dryRun: true })
    } finally {
      log.mockRestore()
    }

    expect(mockSpecify).toHaveBeenCalledWith({
      deposit: expect.objectContaining({ targetAddress: weth }),
    })
  })

  it('prints what it would push without an API key on a dry run', async () => {
    mockSpecify.mockReturnValue([{ label: 'Ops', specification: [] }])

    const { entrypoint, config } = createProject()
    writeFileSync(config, 'export default {}\n')
    writeFileSync(entrypoint, 'export const ops = "ops"\n')

    const { ZODIAC_API_KEY } = process.env
    delete process.env.ZODIAC_API_KEY
    const log = spyOn(console, 'log').mockImplementation(() => {})

    try {
      await pushEntrypoint({ entrypoint, config, dryRun: true })

      expect(mockSpecify).toHaveBeenCalledWith({ ops: 'ops' })
      expect(log).toHaveBeenCalledWith(
        JSON.stringify([{ label: 'Ops', specification: [] }], null, 2)
      )
      expect(mockPush).not.toHaveBeenCalled()
      expect(mockCheck).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
      if (ZODIAC_API_KEY != null) process.env.ZODIAC_API_KEY = ZODIAC_API_KEY
    }
  })

  it('has Zodiac check a dry run with the API key from the config file', async () => {
    mockSpecify.mockReturnValue([])
    mockCheck.mockResolvedValue(undefined)

    const { entrypoint, config } = createProject()
    writeFileSync(entrypoint, 'export const ops = "ops"\n')

    const log = spyOn(console, 'log').mockImplementation(() => {})
    const error = spyOn(console, 'error').mockImplementation(() => {})

    try {
      await pushEntrypoint({ entrypoint, config, dryRun: true })

      expect(mockCheck).toHaveBeenCalledWith(
        { ops: 'ops' },
        expect.objectContaining({ apiKey: 'zodiac_from_config' })
      )
      expect(error).toHaveBeenCalledWith(
        'Zodiac checked the constellations and found no issues.'
      )
      expect(mockPush).not.toHaveBeenCalled()
      expect(process.exitCode).toBe(0)
    } finally {
      log.mockRestore()
      error.mockRestore()
    }
  })

  it('prints what Zodiac refused on a dry run and fails', async () => {
    mockSpecify.mockReturnValue([])
    mockCheck.mockRejectedValue(
      new ConstellationRejectedError(
        'Production',
        new ApiRequestError(
          'Some roles of this constellation have permissions that cannot be deployed',
          {
            status: 400,
            statusText: 'Bad Request',
            details: {
              issues: [
                {
                  path: ['specification', 0, 'roles', 'ops'],
                  message:
                    'The permissions of role "ops" are not valid: Root param type must be `Calldata`, got `Static`',
                },
              ],
            },
          }
        ),
        () => 'opsRoles ("Ops Roles")'
      )
    )

    const log = spyOn(console, 'log').mockImplementation(() => {})
    const error = spyOn(console, 'error').mockImplementation(() => {})

    try {
      await pushEntrypoint({ ...createProject(), dryRun: true })

      expect(error).toHaveBeenCalledWith(
        [
          'Zodiac refused the constellation "Production". Some roles of this constellation have permissions that cannot be deployed:',
          '  • opsRoles ("Ops Roles") › roles › ops: The permissions of role "ops" are not valid: Root param type must be `Calldata`, got `Static`',
        ].join('\n')
      )
      expect(process.exitCode).toBe(1)
    } finally {
      log.mockRestore()
      error.mockRestore()
    }
  })

  it('pushes the repository the entrypoint is checked out from as its source', async () => {
    mockPush.mockResolvedValue([])

    const project = createProject()
    const root = join(project.config, '..')

    spawnSync('git', ['init', '--quiet', root])
    spawnSync('git', [
      '-C',
      root,
      'remote',
      'add',
      'origin',
      'git@github.com:gnosisguild/treasury.git',
    ])

    const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, ZODIAC_SOURCE } = process.env
    delete process.env.GITHUB_SERVER_URL
    delete process.env.GITHUB_REPOSITORY
    delete process.env.ZODIAC_SOURCE

    try {
      await pushEntrypoint({ ...project, openInBrowser: false })
    } finally {
      Object.assign(process.env, {
        GITHUB_SERVER_URL,
        GITHUB_REPOSITORY,
        ZODIAC_SOURCE,
      })
    }

    expect(mockPush).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        source: 'https://github.com/gnosisguild/treasury',
      })
    )
  })

  it('pushes the source it is given', async () => {
    mockPush.mockResolvedValue([])

    await pushEntrypoint({
      ...createProject(),
      openInBrowser: false,
      source: 'https://example.com/treasury',
    })

    expect(mockPush).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ source: 'https://example.com/treasury' })
    )
  })

  it('pushes the commit it is given', async () => {
    mockPush.mockResolvedValue([])

    await pushEntrypoint({
      ...createProject(),
      openInBrowser: false,
      source: 'https://example.com/treasury',
      commit: 'abc123',
    })

    expect(mockPush).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        source: 'https://example.com/treasury',
        commit: 'abc123',
      })
    )
  })

  it('pushes the commit the entrypoint is checked out at', async () => {
    mockPush.mockResolvedValue([])

    const project = createProject()
    const root = join(project.config, '..')
    const git = (...args: string[]) =>
      spawnSync(
        'git',
        [
          '-C',
          root,
          '-c',
          'user.name=Test',
          '-c',
          'user.email=test@example.com',
          ...args,
        ],
        { encoding: 'utf8' }
      ).stdout.trim()

    git('init', '--quiet')
    git('remote', 'add', 'origin', 'git@github.com:gnosisguild/treasury.git')
    git('add', '.')
    git('commit', '--quiet', '-m', 'constellation')

    const { GITHUB_SHA, ZODIAC_COMMIT } = process.env
    delete process.env.GITHUB_SHA
    delete process.env.ZODIAC_COMMIT

    try {
      await pushEntrypoint({ ...project, openInBrowser: false })
    } finally {
      Object.assign(process.env, { GITHUB_SHA, ZODIAC_COMMIT })
    }

    expect(mockPush).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ commit: git('rev-parse', 'HEAD') })
    )
  })

  it('leaves the commit out when it cannot tell the source', async () => {
    mockPush.mockResolvedValue([])

    const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, ZODIAC_SOURCE } = process.env
    delete process.env.GITHUB_SERVER_URL
    delete process.env.GITHUB_REPOSITORY
    delete process.env.ZODIAC_SOURCE

    try {
      await pushEntrypoint({ ...createProject(), openInBrowser: false })
    } finally {
      Object.assign(process.env, {
        GITHUB_SERVER_URL,
        GITHUB_REPOSITORY,
        ZODIAC_SOURCE,
      })
    }

    expect(mockPush.mock.calls[0]?.[1]).toMatchObject({
      source: undefined,
      commit: undefined,
    })
  })

  it('opens only the constellations the push changed', async () => {
    mockPush.mockResolvedValue([
      { id: '1', url: 'https://app/c/1', changed: true },
      { id: '2', url: 'https://app/c/2', changed: false },
    ])
    const log = spyOn(console, 'log').mockImplementation(() => {})

    try {
      await pushEntrypoint(createProject())

      expect(log).toHaveBeenCalledWith(
        'Pushed constellation to: https://app/c/1'
      )
      expect(log).toHaveBeenCalledWith(
        'Constellation is unchanged: https://app/c/2'
      )
      expect(mockOpen.mock.calls).toEqual([['https://app/c/1']])
    } finally {
      log.mockRestore()
    }
  })

  describe('names declared for addresses', () => {
    const declaring = (
      ...names: { name: string; address: string; chains: unknown }[]
    ) =>
      createProject(
        names
          .map(
            ({ name, address, chains }, index) =>
              `export const name${index} = ${JSON.stringify({ type: 'ADDRESS', label: name, address, chains })}\n`
          )
          .join('')
      )
    const ops = '0xaaaa00000000000000000000000000000000aaaa'
    const router = '0xbbbb00000000000000000000000000000000bbbb'

    it('puts them up for review, from the source pushed from', async () => {
      mockPush.mockResolvedValue([])
      mockStage.mockResolvedValue({ changed: true, url: 'https://app/i/1' })
      const log = spyOn(console, 'log').mockImplementation(() => {})

      try {
        await pushEntrypoint({
          ...declaring({ name: 'Ops', address: ops, chains: 'all' }),
          source: 'https://github.com/org/treasury',
          commit: 'abc123',
        })

        expect(mockPush).toHaveBeenCalledWith({}, expect.anything())
        expect(mockStage).toHaveBeenCalledWith(
          [{ address: ops, name: 'Ops', chains: 'all' }],
          expect.objectContaining({
            apiKey: 'zodiac_from_config',
            source: 'https://github.com/org/treasury',
            commit: 'abc123',
          })
        )
        expect(log).toHaveBeenCalledWith(
          'Address book names wait for review: https://app/i/1'
        )
        expect(mockOpen.mock.calls).toEqual([['https://app/i/1']])
      } finally {
        log.mockRestore()
      }
    })

    it('says when the address book has every name already', async () => {
      mockPush.mockResolvedValue([])
      mockStage.mockResolvedValue({ changed: false })
      const log = spyOn(console, 'log').mockImplementation(() => {})

      try {
        await pushEntrypoint(
          declaring({ name: 'Ops', address: ops, chains: 'all' })
        )

        expect(log).toHaveBeenCalledWith(
          'The address book already has every declared name.'
        )
        expect(mockOpen).not.toHaveBeenCalled()
      } finally {
        log.mockRestore()
      }
    })

    it('stages nothing when the project declares no names', async () => {
      mockPush.mockResolvedValue([])

      await pushEntrypoint({ ...createProject(), openInBrowser: false })

      expect(mockStage).not.toHaveBeenCalled()
    })

    it('refuses names that contradict each other before pushing anything', async () => {
      const error = spyOn(console, 'error').mockImplementation(() => {})

      try {
        await pushEntrypoint(
          declaring(
            { name: 'Ops', address: ops, chains: [1] },
            { name: 'Ops', address: router, chains: [1] }
          )
        )

        expect(error).toHaveBeenCalledWith(
          [
            'The address book could not take these names together:',
            `  "Ops" on chain 1 is declared for ${ops} and ${router}.`,
          ].join('\n')
        )
        expect(mockPush).not.toHaveBeenCalled()
        expect(mockStage).not.toHaveBeenCalled()
        expect(process.exitCode).toBe(1)
      } finally {
        error.mockRestore()
      }
    })

    it('keeps what was pushed when the import is refused', async () => {
      mockPush.mockResolvedValue([])
      mockStage.mockRejectedValue(
        new ApiRequestError('The address book import is not valid', {
          status: 400,
          statusText: 'Bad Request',
        })
      )
      const error = spyOn(console, 'error').mockImplementation(() => {})

      try {
        await pushEntrypoint({
          ...declaring({ name: 'Ops', address: ops, chains: 'all' }),
          openInBrowser: false,
        })

        expect(mockPush).toHaveBeenCalled()
        expect(error).toHaveBeenCalledWith(
          'The address book import was refused: The address book import is not valid'
        )
        expect(process.exitCode).toBe(1)
      } finally {
        error.mockRestore()
      }
    })
  })

  describe('in a GitHub workflow without an API key', () => {
    const proven = {
      source: 'https://github.com/gnosisguild/treasury',
      commit: 'def456',
    }

    /** A project whose config holds no key, outside any git repository. */
    const createKeylessProject = () => {
      const project = createProject()
      writeFileSync(project.config, 'export default {}\n')

      return project
    }

    const { ZODIAC_API_KEY, ZODIAC_ORGANIZATION_ID } = process.env

    beforeEach(() => {
      delete process.env.ZODIAC_API_KEY
      process.env.ZODIAC_ORGANIZATION_ID = 'org-1'
      mockExchange.mockResolvedValue({
        token: 'zodiac_oidc_token',
        expiresAt: '2026-12-08T12:00:00.000Z',
        ...proven,
      })
    })

    afterEach(() => {
      Object.assign(process.env, { ZODIAC_API_KEY, ZODIAC_ORGANIZATION_ID })
      if (ZODIAC_API_KEY == null) delete process.env.ZODIAC_API_KEY
      if (ZODIAC_ORGANIZATION_ID == null) {
        delete process.env.ZODIAC_ORGANIZATION_ID
      }
    })

    it('pushes with the exchanged token, from where the token proves the run is', async () => {
      mockPush.mockResolvedValue([])

      await pushEntrypoint({ ...createKeylessProject(), openInBrowser: false })

      expect(mockExchange).toHaveBeenCalledWith({ organizationId: 'org-1' })
      expect(mockPush).toHaveBeenCalledWith(
        {},
        { apiKey: 'zodiac_oidc_token', ...proven }
      )
    })

    it('has Zodiac check a dry run with the exchanged token', async () => {
      mockSpecify.mockReturnValue([])
      mockCheck.mockResolvedValue(undefined)
      const log = spyOn(console, 'log').mockImplementation(() => {})
      const error = spyOn(console, 'error').mockImplementation(() => {})

      try {
        await pushEntrypoint({ ...createKeylessProject(), dryRun: true })
      } finally {
        log.mockRestore()
        error.mockRestore()
      }

      expect(mockCheck).toHaveBeenCalledWith(
        {},
        { apiKey: 'zodiac_oidc_token', ...proven }
      )
    })

    it('refuses a source other than the one the token proves', async () => {
      await expect(
        pushEntrypoint({
          ...createKeylessProject(),
          openInBrowser: false,
          source: 'https://example.com/elsewhere',
        })
      ).rejects.toThrow(
        "The source https://example.com/elsewhere is not https://github.com/gnosisguild/treasury, which the workflow's OIDC token proves the constellations come from"
      )
      expect(mockPush).not.toHaveBeenCalled()
    })
  })
})
