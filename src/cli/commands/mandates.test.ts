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

mock.module('../../mandates', () => ({
  MandateRejectedError,
  pushMandates: mockPush,
  checkMandates: mockCheck,
  specifyMandates: mockSpecify,
  listMandates: mock(),
}))
mock.module('open', () => ({ default: mockOpen }))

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

describe('pushMandatesEntrypoint', () => {
  const env = { ...process.env }

  beforeEach(() => {
    for (const name of [
      'ZODIAC_SOURCE',
      'ZODIAC_COMMIT',
      'GITHUB_SERVER_URL',
      'GITHUB_REPOSITORY',
      'GITHUB_SHA',
    ]) {
      delete process.env[name]
    }
  })

  afterEach(() => {
    process.env = { ...env }
    process.exitCode = 0
    mockPush.mockReset()
    mockCheck.mockReset()
    mockSpecify.mockReset()
    mockOpen.mockReset()
  })

  it('pushes each export under its name with the key from the config', async () => {
    mockPush.mockResolvedValue([])

    await pushMandatesEntrypoint({ ...createProject(), ...origin })

    expect(mockPush).toHaveBeenCalledWith(
      { treasury: 'treasury' },
      { apiKey: 'zodiac_from_config', ...origin }
    )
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
    mockSpecify.mockReturnValue([{ ref: 'treasury' }])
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
        JSON.stringify([{ ref: 'treasury' }], null, 2)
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
    mockSpecify.mockReturnValue([])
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
})
