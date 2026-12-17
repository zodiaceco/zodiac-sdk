import { YAML } from 'bun'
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
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const mockGetOrganization = mock()

const { ApiRequestError } = await import('../../api/handleApiError')

mock.module('../../api', () => ({
  ApiRequestError,
  OrganizationApiClient: class {
    constructor(readonly options: { apiKey: string; baseUrl?: string }) {}
    getOrganization() {
      return mockGetOrganization(this.options)
    }
  },
}))

const { initGitHub } = await import('./initGitHub')

type Job = {
  defaults?: { run: { 'working-directory': string } }
  steps: { uses?: string; run?: string; with?: any }[]
}

type Workflow = {
  on: Record<string, unknown>
  permissions: Record<string, string>
  env?: Record<string, string>
  jobs: Record<string, Job>
}

let repo: string
let log: ReturnType<typeof spyOn>
const env = { ...process.env }
const cwd = process.cwd()
const isTTY = process.stdin.isTTY

const git = (...args: string[]) =>
  spawnSync('git', args, { cwd: repo, encoding: 'utf8' }).stdout.trim()

beforeEach(() => {
  repo = realpathSync(mkdtempSync(join(tmpdir(), 'zodiac-init-github-')))
  git('init', '--quiet', '--initial-branch', 'main')
  git('remote', 'add', 'origin', 'git@github.com:gnosisguild/treasury.git')
  writeFileSync(join(repo, 'package.json'), '{}')

  process.stdin.isTTY = false as any
  delete process.env.ZODIAC_API_KEY
  delete process.env.ZODIAC_API_URL
  delete process.env.ZODIAC_APP_URL
  log = spyOn(console, 'log').mockImplementation(() => {})
})

afterEach(() => {
  process.chdir(cwd)
  process.env = { ...env }
  process.stdin.isTTY = isTTY
  rmSync(repo, { recursive: true, force: true })
  mockGetOrganization.mockReset()
  mock.restore()
})

const readWorkflow = (path: string) => {
  const workflow = YAML.parse(readFileSync(path, 'utf8')) as Workflow
  const [job] = Object.values(workflow.jobs)

  return { workflow, job: job! }
}

/** The workflow that pushes the default branch. */
const init = async (options: Parameters<typeof initGitHub>[0]) =>
  readWorkflow((await initGitHub(options)).pushWorkflowPath)

const logged = () => log.mock.calls.flat().join('\n')

const readConfig = () => readFileSync(join(repo, 'zodiac.config.ts'), 'utf8')

const runs = (job: Job) =>
  job.steps.flatMap(({ run }) => (run == null ? [] : [run]))

describe('initGitHub', () => {
  it('writes a workflow that pushes the default branch with the OIDC token of the organization', async () => {
    writeFileSync(join(repo, 'package-lock.json'), '{}')

    const { pushWorkflowPath } = await initGitHub({
      rootDir: repo,
      organizationId: 'org-1',
    })

    expect(pushWorkflowPath).toBe(join(repo, '.github/workflows/zodiac.yml'))

    const { workflow, job } = readWorkflow(pushWorkflowPath)

    expect(workflow.on).toEqual({ push: { branches: ['main'] } })
    expect(workflow.permissions).toEqual({
      contents: 'read',
      'id-token': 'write',
    })
    expect(workflow.env).toBeUndefined()
    expect(job.defaults).toBeUndefined()
    expect(runs(job)).toEqual([
      'npm ci',
      'npx zodiac pull-org',
      'npx zodiac mandate push --yes',
    ])

    const steps = job.steps
    expect(
      steps.find(({ uses }) => uses?.startsWith('actions/setup-node'))?.with
    ).toEqual({ 'node-version': 24, cache: 'npm' })
  })

  it('writes a separate workflow that only checks the mandates of pull requests', async () => {
    writeFileSync(join(repo, 'package-lock.json'), '{}')

    const { checkWorkflowPath } = await initGitHub({
      rootDir: repo,
      organizationId: 'org-1',
    })

    expect(checkWorkflowPath).toBe(
      join(repo, '.github/workflows/zodiac-check.yml')
    )

    const { workflow, job } = readWorkflow(checkWorkflowPath)

    expect(workflow.on).toEqual({ pull_request: null })
    expect(workflow.permissions).toEqual({
      contents: 'read',
      'id-token': 'write',
    })
    expect(runs(job)).toEqual([
      'npm ci',
      'npx zodiac pull-org',
      'npx zodiac mandate push --dry-run',
    ])
  })

  it('pushes and checks the constellations of a constellation project', async () => {
    mkdirSync(join(repo, 'constellation'))
    writeFileSync(join(repo, 'constellation', 'index.ts'), 'export {}\n')

    const { pushWorkflowPath, checkWorkflowPath, pushes } = await initGitHub({
      rootDir: repo,
      organizationId: 'org-1',
    })

    expect(pushes).toEqual(['constellations'])
    expect(runs(readWorkflow(pushWorkflowPath).job)).toEqual([
      'npm ci',
      'npx zodiac pull-org',
      'npx zodiac push',
    ])
    expect(runs(readWorkflow(checkWorkflowPath).job)).toEqual([
      'npm ci',
      'npx zodiac pull-org',
      'npx zodiac push --dry-run',
    ])
  })

  it('pushes the constellations before the mandates when the project has both', async () => {
    for (const dir of ['constellation', 'mandates']) {
      mkdirSync(join(repo, dir))
      writeFileSync(join(repo, dir, 'index.ts'), 'export {}\n')
    }

    const { pushWorkflowPath, checkWorkflowPath, pushes } = await initGitHub({
      rootDir: repo,
      organizationId: 'org-1',
    })

    expect(pushes).toEqual(['constellations', 'mandates'])

    const { job } = readWorkflow(pushWorkflowPath)
    expect(runs(job).slice(2)).toEqual([
      'npx zodiac push',
      'npx zodiac mandate push --yes',
    ])
    expect(readFileSync(pushWorkflowPath, 'utf8')).toContain(
      'name: "Push constellations and mandates"'
    )
    expect(runs(readWorkflow(checkWorkflowPath).job).slice(2)).toEqual([
      'npx zodiac push --dry-run',
      'npx zodiac mandate push --dry-run',
    ])
  })

  it('writes a config naming the organization when there is none', async () => {
    await initGitHub({ rootDir: repo, organizationId: 'org-1' })

    expect(readConfig()).toContain('organizationId: "org-1",')
  })

  it('says what to add to a config that does not name the organization', async () => {
    writeFileSync(join(repo, 'zodiac.config.ts'), 'export default {}\n')

    await initGitHub({ rootDir: repo, organizationId: 'org-1' })

    expect(readConfig()).toBe('export default {}\n')
    expect(logged()).toContain('organizationId: "org-1",')
  })

  it('pushes to the organization the config names', async () => {
    writeFileSync(
      join(repo, 'zodiac.config.ts'),
      "export default { organizationId: 'org-config' }\n"
    )

    await initGitHub({ rootDir: repo })

    expect(mockGetOrganization).not.toHaveBeenCalled()
    expect(logged()).not.toContain('Add your organization')
  })

  it('runs in the project when it is not at the root of the repository', async () => {
    const project = join(repo, 'zodiac')
    mkdirSync(project)
    writeFileSync(
      join(project, 'package.json'),
      JSON.stringify({ packageManager: 'pnpm@10.12.1' })
    )
    writeFileSync(join(project, 'pnpm-lock.yaml'), '')

    const { job } = await init({ rootDir: project, organizationId: 'org-1' })

    expect(job.defaults).toEqual({
      run: { 'working-directory': 'zodiac' },
    })

    const steps = job.steps
    expect(
      steps.find(({ uses }) => uses?.startsWith('pnpm/action-setup'))?.with
    ).toEqual({ package_json_file: 'zodiac/package.json' })
    expect(
      steps.find(({ uses }) => uses?.startsWith('actions/setup-node'))?.with
    ).toEqual({
      'node-version': 24,
      cache: 'pnpm',
      'cache-dependency-path': 'zodiac/pnpm-lock.yaml',
    })
    expect(runs(job)[0]).toBe('pnpm install --frozen-lockfile')
    expect(runs(job)[1]).toBe('pnpm exec zodiac pull-org')
  })

  it('installs a pnpm version when the project pins none', async () => {
    writeFileSync(join(repo, 'pnpm-lock.yaml'), '')

    const { job } = await init({ rootDir: repo, organizationId: 'org-1' })

    expect(
      job.steps.find(({ uses }) => uses?.startsWith('pnpm/action-setup'))?.with
    ).toEqual({ version: 10 })
  })

  it('sets up bun for a bun project', async () => {
    writeFileSync(join(repo, 'bun.lock'), '')

    const { job } = await init({ rootDir: repo, organizationId: 'org-1' })

    expect(job.steps.some(({ uses }) => uses === 'oven-sh/setup-bun@v2')).toBe(
      true
    )
    expect(runs(job)).toContain('bunx zodiac mandate push --yes')
  })

  it('pushes to the organization pull-org pulled', async () => {
    mkdirSync(join(repo, '.zodiac'))
    writeFileSync(
      join(repo, '.zodiac', 'index.js'),
      'exports.organization = { id: "org-pulled", name: "Gnosis Guild" };'
    )

    await initGitHub({ rootDir: repo })

    expect(readConfig()).toContain('organizationId: "org-pulled",')
    expect(logged()).toContain('An admin of "Gnosis Guild"')
  })

  it("looks up the API key's organization when nothing was pulled", async () => {
    process.env.ZODIAC_API_KEY = 'zodiac_key'
    writeFileSync(join(repo, 'zodiac.config.ts'), 'export default {}\n')
    process.chdir(repo)
    mockGetOrganization.mockResolvedValue({ id: 'org-api', name: 'Treasury' })

    await initGitHub({ rootDir: repo })

    expect(mockGetOrganization).toHaveBeenCalledWith({
      apiKey: 'zodiac_key',
      baseUrl: 'https://app.zodiac.eco/api/v1',
    })
    expect(logged()).toContain('organizationId: "org-api",')
  })

  it('looks the organization up in the app it is told to', async () => {
    process.env.ZODIAC_API_KEY = 'zodiac_key'
    writeFileSync(join(repo, 'zodiac.config.ts'), 'export default {}\n')
    process.chdir(repo)
    mockGetOrganization.mockResolvedValue({ id: 'org-local' })

    await initGitHub({ rootDir: repo, appUrl: 'http://localhost:3040' })

    expect(mockGetOrganization).toHaveBeenCalledWith({
      apiKey: 'zodiac_key',
      baseUrl: 'http://localhost:3040/api/v1',
    })
  })

  it('says what to do when the app does not know the key', async () => {
    process.env.ZODIAC_API_KEY = 'zodiac_key'
    writeFileSync(join(repo, 'zodiac.config.ts'), 'export default {}\n')
    process.chdir(repo)
    mockGetOrganization.mockRejectedValue(
      new ApiRequestError('Unknown API key', {
        status: 404,
        statusText: 'Not Found',
      })
    )

    await expect(
      initGitHub({ rootDir: repo, appUrl: 'http://localhost:3040' })
    ).rejects.toThrow(
      'http://localhost:3040/api/v1 does not know the API key of this project'
    )
  })

  it('names the API of another app', async () => {
    const { workflow } = await init({
      rootDir: repo,
      organizationId: 'org-1',
      appUrl: 'https://staging.zodiac.test/',
    })

    expect(workflow.env?.ZODIAC_API_URL).toBe(
      'https://staging.zodiac.test/api/v1'
    )
  })

  it('refuses a repository that is not on GitHub', async () => {
    git(
      'remote',
      'set-url',
      'origin',
      'https://gitlab.com/gnosisguild/treasury'
    )

    await expect(
      initGitHub({ rootDir: repo, organizationId: 'org-1' })
    ).rejects.toThrow('is not on github.com')
  })

  it.each(['zodiac.yml', 'zodiac-check.yml'])(
    'replaces an existing %s only when forced to without a terminal',
    async (file) => {
      const path = join(repo, '.github/workflows', file)
      mkdirSync(join(repo, '.github/workflows'), { recursive: true })
      writeFileSync(path, 'mine')

      await expect(
        initGitHub({ rootDir: repo, organizationId: 'org-1' })
      ).rejects.toThrow('Pass --force to replace it')
      expect(readFileSync(path, 'utf8')).toBe('mine')

      await initGitHub({ rootDir: repo, organizationId: 'org-1', force: true })
      expect(readFileSync(path, 'utf8')).toContain('mandate push')
    }
  )
})
