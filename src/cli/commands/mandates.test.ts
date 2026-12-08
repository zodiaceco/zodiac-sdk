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
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ApiRequestError } from '../../api'
import { MandateRejectedError } from '../../mandates'

const mockPush = mock()
const mockCheck = mock()
const mockSpecify = mock()
const mockOpen = mock()
const mockList = mock()
const mockConfirm = mock()
const mockExchange = mock()

mock.module('../../mandates', () => ({
  MandateRejectedError,
  pushMandates: mockPush,
  checkMandates: mockCheck,
  specifyMandates: mockSpecify,
  listMandates: mockList,
}))
mock.module('open', () => ({ default: mockOpen }))
mock.module('../../api/oidc', () => ({
  exchangeGitHubOidcToken: mockExchange,
  canRequestGitHubIdToken: () => true,
}))
mock.module('@clack/prompts', () => ({
  confirm: mockConfirm,
  isCancel: () => false,
  cancel: () => {},
}))

const { pushMandatesEntrypoint } = await import('./mandates')

const origin = { source: 'https://example.com/treasury', commit: 'abc123' }

/** An entrypoint exporting one mandate, next to a config holding the key. */
const createProject = () => {
  const dir = mkdtempSync(join(tmpdir(), 'zodiac-mandates-test-'))
  const entrypoint = join(dir, 'index.ts')
  const config = join(dir, 'zodiac.config.ts')

  writeFileSync(entrypoint, 'export const treasury = "treasury"\n')
  writeFileSync(config, "export default { apiKey: 'zodiac_from_config' }\n")

  return { entrypoint, config }
}

const refusal = () =>
  new MandateRejectedError(
    'treasury',
    { label: 'Treasury', classes: [{ ref: 'stables' }] } as any,
    new ApiRequestError(
      'The classes of this mandate plan more than all of it',
      {
        status: 400,
        statusText: 'Bad Request',
        details: {
          issues: [{ path: ['classes'], message: 'The classes plan 120%' }],
        },
      }
    )
  )

const workspaceId = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'

describe('pushMandatesEntrypoint', () => {
  const env = { ...process.env }
  const isTTY = process.stdin.isTTY

  beforeEach(() => {
    // The mandate being pushed is one the workspace already has.
    mockSpecify.mockReturnValue([
      { workspaceId, ref: 'treasury', label: 'Treasury' },
    ])
    mockList.mockResolvedValue([{ ref: 'treasury', label: 'Treasury' }])

    for (const name of [
      'ZODIAC_SOURCE',
      'ZODIAC_COMMIT',
      'GITHUB_SERVER_URL',
      'GITHUB_REPOSITORY',
      'GITHUB_SHA',
      'ZODIAC_API_KEY',
      'ZODIAC_ORGANIZATION_ID',
    ]) {
      delete process.env[name]
    }
  })

  afterEach(() => {
    process.env = { ...env }
    process.exitCode = 0
    process.stdin.isTTY = isTTY
    mockList.mockReset()
    mockConfirm.mockReset()
    mockPush.mockReset()
    mockCheck.mockReset()
    mockSpecify.mockReset()
    mockOpen.mockReset()
    mockExchange.mockReset()
  })

  it('pushes each export under its name with the key from the config', async () => {
    mockPush.mockResolvedValue([])

    await pushMandatesEntrypoint({ ...createProject(), ...origin })

    expect(mockPush).toHaveBeenCalledWith(
      { treasury: 'treasury' },
      { apiKey: 'zodiac_from_config', ...origin }
    )
  })

  describe('in a GitHub workflow without an API key', () => {
    const proven = {
      source: 'https://github.com/gnosisguild/treasury',
      commit: 'def456',
    }

    /** A project whose config holds no key, outside any git repository. */
    const createKeylessProject = () => {
      const dir = mkdtempSync(join(tmpdir(), 'zodiac-mandates-test-'))
      const entrypoint = join(dir, 'index.ts')
      const config = join(dir, 'zodiac.config.ts')

      writeFileSync(entrypoint, 'export const treasury = "treasury"\n')
      writeFileSync(config, 'export default {}\n')

      return { entrypoint, config }
    }

    beforeEach(() => {
      process.env.ZODIAC_ORGANIZATION_ID = 'org-1'
      mockExchange.mockResolvedValue({
        token: 'zodiac_oidc_token',
        expiresAt: '2026-12-08T12:00:00.000Z',
        ...proven,
      })
    })

    it('pushes with the exchanged token, from where the token proves the run is', async () => {
      mockPush.mockResolvedValue([])

      await pushMandatesEntrypoint(createKeylessProject())

      expect(mockExchange).toHaveBeenCalledWith({ organizationId: 'org-1' })
      expect(mockPush).toHaveBeenCalledWith(
        { treasury: 'treasury' },
        { apiKey: 'zodiac_oidc_token', ...proven }
      )
    })

    it('refuses a commit other than the one the token proves', async () => {
      await expect(
        pushMandatesEntrypoint({ ...createKeylessProject(), commit: 'abc123' })
      ).rejects.toThrow(
        "The commit abc123 is not def456, which the workflow's OIDC token proves"
      )
      expect(mockPush).not.toHaveBeenCalled()
    })

    it('prefers an API key that is set', async () => {
      mockPush.mockResolvedValue([])

      await pushMandatesEntrypoint({ ...createProject(), ...origin })

      expect(mockExchange).not.toHaveBeenCalled()
      expect(mockPush).toHaveBeenCalledWith(
        { treasury: 'treasury' },
        { apiKey: 'zodiac_from_config', ...origin }
      )
    })
  })

  it('reports each mandate and opens the ones that changed', async () => {
    mockPush.mockResolvedValue([
      { ref: 'treasury', url: 'https://app/1', version: 3, changed: true },
      { ref: 'ops', url: 'https://app/2', version: 1, changed: false },
    ])
    const log = spyOn(console, 'log').mockImplementation(() => {})

    try {
      await pushMandatesEntrypoint({ ...createProject(), ...origin })

      expect(log).toHaveBeenCalledWith(
        'Pushed mandate treasury as version 3: https://app/1'
      )
      expect(log).toHaveBeenCalledWith(
        'Mandate ops is unchanged at version 1: https://app/2'
      )
      expect(mockOpen.mock.calls).toEqual([['https://app/1']])
    } finally {
      log.mockRestore()
    }
  })

  it('prints what Zodiac refused and fails', async () => {
    mockPush.mockRejectedValue(refusal())
    const error = spyOn(console, 'error').mockImplementation(() => {})

    try {
      await pushMandatesEntrypoint({ ...createProject(), ...origin })

      expect(error).toHaveBeenCalledWith(
        [
          'Zodiac refused the mandate treasury ("Treasury"). The classes of this mandate plan more than all of it:',
          '  • classes: The classes plan 120%',
        ].join('\n')
      )
      expect(process.exitCode).toBe(1)
    } finally {
      error.mockRestore()
    }
  })

  it('pushes from the repository and commit the entrypoint is checked out at', async () => {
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
          '-c',
          'commit.gpgsign=false',
          ...args,
        ],
        { encoding: 'utf8' }
      ).stdout.trim()

    spawnSync('git', ['init', '--quiet', root])
    git('remote', 'add', 'origin', 'git@github.com:gnosisguild/treasury.git')
    git('add', '.')
    git('commit', '--quiet', '-m', 'init')

    await pushMandatesEntrypoint(project)

    expect(mockPush).toHaveBeenCalledWith(expect.anything(), {
      apiKey: 'zodiac_from_config',
      source: 'https://github.com/gnosisguild/treasury',
      commit: git('rev-parse', 'HEAD'),
    })
  })

  it('refuses to push without a source', async () => {
    expect(
      pushMandatesEntrypoint({ ...createProject(), commit: 'abc123' })
    ).rejects.toThrow('Cannot tell where these mandates are defined')
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('refuses to push without a commit', async () => {
    expect(
      pushMandatesEntrypoint({ ...createProject(), source: origin.source })
    ).rejects.toThrow('Cannot tell which commit these mandates are pushed from')
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('prints a dry run and has Zodiac check it', async () => {
    mockCheck.mockResolvedValue(undefined)
    const log = spyOn(console, 'log').mockImplementation(() => {})
    const error = spyOn(console, 'error').mockImplementation(() => {})

    try {
      await pushMandatesEntrypoint({
        ...createProject(),
        ...origin,
        dryRun: true,
      })

      expect(log).toHaveBeenCalledWith(
        JSON.stringify(
          [{ workspaceId, ref: 'treasury', label: 'Treasury' }],
          null,
          2
        )
      )
      expect(mockCheck).toHaveBeenCalledWith(
        { treasury: 'treasury' },
        { apiKey: 'zodiac_from_config', ...origin }
      )
      expect(error).toHaveBeenCalledWith(
        'Zodiac checked the mandates and found no issues.'
      )
      expect(mockPush).not.toHaveBeenCalled()
    } finally {
      log.mockRestore()
      error.mockRestore()
    }
  })

  it('only prints a dry run without an API key', async () => {
    const project = createProject()
    writeFileSync(project.config, 'export default {}\n')
    delete process.env.ZODIAC_API_KEY
    const log = spyOn(console, 'log').mockImplementation(() => {})
    const warn = spyOn(console, 'warn').mockImplementation(() => {})

    try {
      await pushMandatesEntrypoint({ ...project, ...origin, dryRun: true })

      expect(mockCheck).not.toHaveBeenCalled()
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('not checked by Zodiac')
      )
    } finally {
      log.mockRestore()
      warn.mockRestore()
    }
  })

  describe('when the push would create a mandate', () => {
    beforeEach(() => {
      mockSpecify.mockReturnValue([
        { workspaceId, ref: 'mainTreasury', label: 'Treasury' },
      ])
      mockPush.mockResolvedValue([])
    })

    it('asks first, pointing out a mandate it may have been renamed from', async () => {
      process.stdin.isTTY = true
      mockConfirm.mockResolvedValue(true)
      const error = spyOn(console, 'error').mockImplementation(() => {})

      try {
        await pushMandatesEntrypoint({ ...createProject(), ...origin })

        expect(mockList).toHaveBeenCalledWith(workspaceId, {
          apiKey: 'zodiac_from_config',
        })
        expect(error).toHaveBeenCalledWith(
          [
            'This push creates a new mandate:',
            '  • mainTreasury ("Treasury")',
            '    The mandate treasury is labelled "Treasury" too. If you renamed its export, declare `ref: \'treasury\'` to update it instead.',
          ].join('\n')
        )
        expect(mockPush).toHaveBeenCalled()
      } finally {
        error.mockRestore()
      }
    })

    it('pushes nothing when told not to create it', async () => {
      process.stdin.isTTY = true
      mockConfirm.mockResolvedValue(false)
      const error = spyOn(console, 'error').mockImplementation(() => {})

      try {
        await pushMandatesEntrypoint({ ...createProject(), ...origin })

        expect(mockPush).not.toHaveBeenCalled()
        expect(process.exitCode).toBe(1)
      } finally {
        error.mockRestore()
      }
    })

    it('refuses to create it without a terminal to ask in', async () => {
      process.stdin.isTTY = false

      expect(
        pushMandatesEntrypoint({ ...createProject(), ...origin })
      ).rejects.toThrow('Pass --yes to create it')
      expect(mockConfirm).not.toHaveBeenCalled()
      expect(mockPush).not.toHaveBeenCalled()
    })

    it('creates it without asking when told to', async () => {
      process.stdin.isTTY = false

      await pushMandatesEntrypoint({ ...createProject(), ...origin, yes: true })

      expect(mockConfirm).not.toHaveBeenCalled()
      expect(mockPush).toHaveBeenCalled()
    })

    it('says so on a dry run, without asking', async () => {
      process.stdin.isTTY = true
      mockCheck.mockResolvedValue(undefined)
      const log = spyOn(console, 'log').mockImplementation(() => {})
      const error = spyOn(console, 'error').mockImplementation(() => {})

      try {
        await pushMandatesEntrypoint({
          ...createProject(),
          ...origin,
          dryRun: true,
        })

        expect(error).toHaveBeenCalledWith(
          expect.stringContaining('This push creates a new mandate:')
        )
        expect(mockConfirm).not.toHaveBeenCalled()
      } finally {
        log.mockRestore()
        error.mockRestore()
      }
    })
  })

  it('asks nothing when every mandate exists', async () => {
    mockPush.mockResolvedValue([])
    process.stdin.isTTY = true

    await pushMandatesEntrypoint({ ...createProject(), ...origin })

    expect(mockConfirm).not.toHaveBeenCalled()
    expect(mockPush).toHaveBeenCalled()
  })
})
