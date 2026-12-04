import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { findCommit, findSource, webUrlOfRemote } from './source'

describe('webUrlOfRemote', () => {
  it.each([
    ['https://github.com/gnosisguild/treasury.git'],
    ['https://github.com/gnosisguild/treasury'],
    ['https://github.com/gnosisguild/treasury/'],
    ['git@github.com:gnosisguild/treasury.git'],
    ['ssh://git@github.com/gnosisguild/treasury.git'],
    ['ssh://git@github.com:22/gnosisguild/treasury.git'],
    ['git+https://github.com/gnosisguild/treasury.git'],
  ])('reads %s as the repository page', (remote) => {
    expect(webUrlOfRemote(remote)).toBe(
      'https://github.com/gnosisguild/treasury'
    )
  })

  it('leaves out the credentials a remote carries', () => {
    expect(
      webUrlOfRemote(
        'https://x-access-token:ghs_secret@github.com/gnosisguild/treasury.git'
      )
    ).toBe('https://github.com/gnosisguild/treasury')
  })

  it('keeps the host of a self-hosted remote', () => {
    expect(webUrlOfRemote('git@gitlab.example.com:ops/treasury.git')).toBe(
      'https://gitlab.example.com/ops/treasury'
    )
  })

  it('keeps the port a web remote is served on', () => {
    expect(
      webUrlOfRemote('https://git.example.com:8443/ops/treasury.git')
    ).toBe('https://git.example.com:8443/ops/treasury')
  })

  it('leaves out the port an ssh remote is reached on', () => {
    expect(
      webUrlOfRemote('ssh://git@git.example.com:2222/ops/treasury.git')
    ).toBe('https://git.example.com/ops/treasury')
  })

  it.each([
    ['/srv/git/treasury.git'],
    ['file:///srv/git/treasury.git'],
    ['C:\\repos\\treasury.git'],
    ['C:/repos/treasury.git'],
    ['../treasury'],
    [''],
  ])('names no web page for %p', (remote) => {
    expect(webUrlOfRemote(remote)).toBeUndefined()
  })
})

describe('findSource', () => {
  const env = { ...process.env }

  beforeEach(() => {
    delete process.env.ZODIAC_SOURCE
    delete process.env.GITHUB_SERVER_URL
    delete process.env.GITHUB_REPOSITORY
  })

  afterEach(() => {
    process.env = { ...env }
  })

  const createRepository = (remote?: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'zodiac-source-test-'))

    spawnSync('git', ['init', '--quiet', dir])

    if (remote != null) {
      spawnSync('git', ['-C', dir, 'remote', 'add', 'origin', remote])
    }

    return dir
  }

  it('names the repository the code is checked out from', async () => {
    const dir = createRepository('git@github.com:gnosisguild/treasury.git')

    expect(await findSource(dir)).toBe(
      'https://github.com/gnosisguild/treasury'
    )
  })

  it('finds the repository from a directory within it', async () => {
    const dir = createRepository('git@github.com:gnosisguild/treasury.git')
    const nested = join(dir, 'constellation')
    mkdirSync(nested)

    expect(await findSource(nested)).toBe(
      'https://github.com/gnosisguild/treasury'
    )
  })

  it('names nothing outside of a repository', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zodiac-source-test-'))

    expect(await findSource(dir)).toBeUndefined()
  })

  it('names nothing for a repository without a remote', async () => {
    expect(await findSource(createRepository())).toBeUndefined()
  })

  it('names the repository a GitHub workflow runs for', async () => {
    process.env.GITHUB_SERVER_URL = 'https://github.com'
    process.env.GITHUB_REPOSITORY = 'gnosisguild/treasury'

    expect(await findSource(createRepository())).toBe(
      'https://github.com/gnosisguild/treasury'
    )
  })

  it('prefers the source the environment names', async () => {
    process.env.ZODIAC_SOURCE = 'https://example.com/treasury'
    const dir = createRepository('git@github.com:gnosisguild/treasury.git')

    expect(await findSource(dir)).toBe('https://example.com/treasury')
  })
})

describe('findCommit', () => {
  const env = { ...process.env }

  beforeEach(() => {
    delete process.env.ZODIAC_COMMIT
    delete process.env.GITHUB_SHA
  })

  afterEach(() => {
    process.env = { ...env }
  })

  const git = (dir: string, ...args: string[]) =>
    spawnSync(
      'git',
      [
        '-C',
        dir,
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

  const createRepository = ({ commit }: { commit: boolean }) => {
    const dir = mkdtempSync(join(tmpdir(), 'zodiac-commit-test-'))

    spawnSync('git', ['init', '--quiet', dir])

    if (commit) {
      writeFileSync(join(dir, 'index.ts'), 'export {}\n')
      git(dir, 'add', '.')
      git(dir, 'commit', '--quiet', '-m', 'init')
    }

    return dir
  }

  it('names the commit the code is checked out at', async () => {
    const dir = createRepository({ commit: true })

    expect(await findCommit(dir)).toEqual({
      commit: git(dir, 'rev-parse', 'HEAD'),
      dirty: false,
    })
  })

  it('tells when the checkout holds changes the commit does not', async () => {
    const dir = createRepository({ commit: true })
    writeFileSync(join(dir, 'index.ts'), 'export const changed = true\n')

    expect(await findCommit(dir)).toMatchObject({ dirty: true })
  })

  it('names nothing for a repository without commits', async () => {
    expect(
      await findCommit(createRepository({ commit: false }))
    ).toBeUndefined()
  })

  it('names nothing outside of a repository', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'zodiac-commit-test-'))

    expect(await findCommit(dir)).toBeUndefined()
  })

  it('names the commit a GitHub workflow runs for', async () => {
    process.env.GITHUB_SHA = 'abc123'

    expect(await findCommit(createRepository({ commit: true }))).toEqual({
      commit: 'abc123',
      dirty: false,
    })
  })

  it('prefers the commit the environment names', async () => {
    process.env.GITHUB_SHA = 'abc123'
    process.env.ZODIAC_COMMIT = 'def456'

    expect(await findCommit(createRepository({ commit: false }))).toEqual({
      commit: 'def456',
      dirty: false,
    })
  })
})
