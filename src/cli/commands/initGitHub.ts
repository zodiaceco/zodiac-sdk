import * as prompts from '@clack/prompts'
import { config as loadDotenv } from 'dotenv'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import { ApiRequestError, OrganizationApiClient } from '../../api'
import { CONFIG_EXTENSIONS, resolveZodiacDir } from '../../paths'
import { loadConfig, loadProjectConfig, recordOrganizationId } from '../config'
import { findProjectRoot } from '../projectRoot'
import { git, webUrlOfRemote } from '../source'
import { init } from './init'

const DEFAULT_APP_URL = 'https://app.zodiac.eco'
const WORKFLOW_PATH = '.github/workflows/zodiac.yml'

type InitGitHubOptions = {
  rootDir?: string
  /** The config that names the organization, relative to `rootDir`. */
  configPath?: string
  /** @default the config's, else the one `pull-org` pulled, else the API
   * key's */
  organizationId?: string
  /** Override the Zodiac app the workflow pushes to. */
  appUrl?: string
  /** Replace a workflow that exists without asking. */
  force?: boolean
}

type Organization = { id: string; name?: string }

/**
 * Sets the project up to push its mandates from GitHub Actions: writes a
 * workflow that exchanges the run's OIDC token for a Zodiac token, and says
 * what an org admin has to do for Zodiac to trust the repository.
 *
 * Answers with the path of the workflow.
 */
export const initGitHub = async (
  options: InitGitHubOptions = {}
): Promise<string> => {
  const rootDir = realpathSync(options.rootDir ?? findProjectRoot())
  loadDotenv({ path: join(rootDir, '.env'), quiet: true })

  const gitRoot = await git(rootDir, ['rev-parse', '--show-toplevel'])

  if (gitRoot == null) {
    throw new Error(
      `${rootDir} is not in a git repository. Run \`zodiac init github\` in the checkout of the GitHub repository that holds your mandates.`
    )
  }

  const repository = await findGitHubRepository(rootDir)
  const configPath = findConfigPath(rootDir, options.configPath)
  const appUrl = (
    options.appUrl ??
    process.env.ZODIAC_APP_URL ??
    appUrlOf(process.env.ZODIAC_API_URL) ??
    DEFAULT_APP_URL
  ).replace(/\/$/, '')
  const organization = await findOrganization(rootDir, configPath, {
    ...options,
    appUrl,
  })

  const workflowPath = join(gitRoot, WORKFLOW_PATH)

  if (existsSync(workflowPath) && !options.force) {
    await confirmOverwrite(workflowPath)
  }

  mkdirSync(dirname(workflowPath), { recursive: true })
  writeFileSync(
    workflowPath,
    renderWorkflow({
      apiUrl: appUrl === DEFAULT_APP_URL ? undefined : `${appUrl}/api/v1`,
      branch: await findDefaultBranch(rootDir),
      workingDirectory: relative(gitRoot, rootDir),
      packageManager: detectPackageManager(rootDir, gitRoot),
    }),
    'utf8'
  )

  console.log(`✅ Wrote ${workflowPath}`)

  // The workflow finds the organization in the config.
  recordOrganizationId(configPath, organization.id)

  console.log(`
Two steps are left before it can push:
  1. An admin of ${organization.name == null ? 'your organization' : `"${organization.name}"`} adds ${repository} as a trusted publisher:
     ${appUrl}/admin/trusted-publishers
  2. Commit and push ${WORKFLOW_PATH} and ${relative(gitRoot, configPath)}.`)

  return workflowPath
}

/** `owner/name` of the GitHub repository the origin remote points to. */
const findGitHubRepository = async (dir: string): Promise<string> => {
  const remote = await git(dir, ['remote', 'get-url', 'origin'])
  const page = remote == null ? undefined : webUrlOfRemote(remote)
  const url = page == null ? null : new URL(page)

  if (url == null || url.hostname !== 'github.com') {
    throw new Error(
      remote == null
        ? 'The repository has no remote called origin. Zodiac trusts GitHub repositories only: add the one on github.com as origin.'
        : `The origin remote ${page ?? remote} is not on github.com. Zodiac trusts GitHub repositories only.`
    )
  }

  return url.pathname.slice(1)
}

/** The config the project has, or where a new one goes. */
const findConfigPath = (rootDir: string, configPath?: string) => {
  if (configPath != null) {
    return resolve(rootDir, configPath)
  }

  const existing = CONFIG_EXTENSIONS.map((ext) =>
    join(rootDir, `zodiac.config${ext}`)
  ).find((path) => existsSync(path))

  return existing ?? join(rootDir, 'zodiac.config.ts')
}

/**
 * The organization the workflow pushes to: the one asked for, else the one
 * the config names, else the one `pull-org` pulled, else the one the API key
 * belongs to — minting a key first if there is none.
 */
const findOrganization = async (
  rootDir: string,
  configPath: string,
  { organizationId, appUrl }: InitGitHubOptions & { appUrl: string }
): Promise<Organization> => {
  if (organizationId != null) {
    return { id: organizationId }
  }

  if (existsSync(configPath)) {
    const config = await loadProjectConfig(configPath)

    if (config.organizationId != null) {
      return { id: config.organizationId }
    }
  }

  const pulled = readPulledOrganization(rootDir)

  if (pulled != null) {
    return pulled
  }

  const { apiKey } = await loadConfig(configPath, {
    createIfMissing: true,
    // The workflow's identity is what is being set up, not one to use.
    oidc: false,
    onMissingKey: async (root) => {
      if (process.stdin.isTTY !== true) {
        throw new Error(
          'Cannot tell which organization the workflow pushes to. Pass --organization <id>, or set ZODIAC_API_KEY to look it up.'
        )
      }

      console.log(
        'No ZODIAC_API_KEY found. Starting authorization to look up your organization…'
      )

      return init({ rootDir: root, appUrl })
    },
  })

  const apiUrl = `${appUrl}/api/v1`

  try {
    return await new OrganizationApiClient({
      apiKey,
      baseUrl: apiUrl,
    }).getOrganization()
  } catch (error) {
    // Zodiac answers so for any key it does not know, so that no answer
    // confirms one exists.
    if (error instanceof ApiRequestError && error.status === 404) {
      throw new Error(
        `${apiUrl} does not know the API key of this project, so it cannot tell its organization. The key may belong to another app, or have been revoked. Run \`zodiac init --app-url ${appUrl}\` to mint one there, or pass --organization <id>.`
      )
    }

    throw error
  }
}

const readPulledOrganization = (rootDir: string): Organization | undefined => {
  const require = createRequire(import.meta.url)

  try {
    const { organization } = require(resolveZodiacDir(rootDir)) as {
      organization?: Organization
    }

    return organization
  } catch {
    // Not pulled yet, or pulled before `pull-org` recorded the organization.
    return undefined
  }
}

const appUrlOf = (apiUrl: string | undefined) => {
  if (apiUrl == null) return undefined

  try {
    return new URL(apiUrl).origin
  } catch {
    return undefined
  }
}

const confirmOverwrite = async (workflowPath: string) => {
  if (process.stdin.isTTY !== true) {
    throw new Error(
      `${workflowPath} exists already. Pass --force to replace it.`
    )
  }

  const confirmed = await prompts.confirm({
    message: `${workflowPath} exists already. Replace it?`,
    initialValue: false,
  })

  if (prompts.isCancel(confirmed) || !confirmed) {
    prompts.cancel('Nothing was written.')
    throw new Error('Cancelled.')
  }
}

/** The branch the mandates are pushed from: the one origin's HEAD names. */
const findDefaultBranch = async (dir: string) => {
  const head = await git(dir, [
    'symbolic-ref',
    '--short',
    'refs/remotes/origin/HEAD',
  ])

  return head?.replace(/^origin\//, '') || 'main'
}

type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun'

const LOCKFILES: [string, PackageManager][] = [
  ['bun.lock', 'bun'],
  ['bun.lockb', 'bun'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['yarn.lock', 'yarn'],
  ['package-lock.json', 'npm'],
]

type DetectedPackageManager = {
  name: PackageManager
  /** Relative to the repository, for the cache key of `setup-node`. */
  lockfile?: string
  /**
   * The `package.json` next to the lockfile, relative to the repository,
   * when its `packageManager` field pins the version to install.
   */
  pinnedBy?: string
}

/**
 * The package manager whose lockfile is nearest to the project, looking no
 * further up than the repository: a workspace's lockfile sits at its root.
 */
const detectPackageManager = (
  rootDir: string,
  gitRoot: string
): DetectedPackageManager => {
  let dir = rootDir

  while (true) {
    for (const [file, name] of LOCKFILES) {
      if (existsSync(join(dir, file))) {
        return {
          name,
          lockfile: relative(gitRoot, join(dir, file)),
          pinnedBy: pinsPackageManager(dir, name)
            ? relative(gitRoot, join(dir, 'package.json'))
            : undefined,
        }
      }
    }

    const parent = dirname(dir)

    if (dir === resolve(gitRoot) || parent === dir) {
      return { name: 'npm' }
    }

    dir = parent
  }
}

const pinsPackageManager = (dir: string, name: PackageManager) => {
  try {
    const { packageManager } = JSON.parse(
      readFileSync(join(dir, 'package.json'), 'utf8')
    ) as { packageManager?: unknown }

    return (
      typeof packageManager === 'string' &&
      packageManager.startsWith(`${name}@`)
    )
  } catch {
    return false
  }
}

type WorkflowOptions = {
  /** Only for an app other than app.zodiac.eco. */
  apiUrl?: string
  branch: string
  /** The project, relative to the repository. Empty at its root. */
  workingDirectory: string
  packageManager: DetectedPackageManager
}

export const renderWorkflow = ({
  apiUrl,
  branch,
  workingDirectory,
  packageManager,
}: WorkflowOptions) => {
  const exec = EXEC[packageManager.name]

  return `# Written by \`zodiac init github\`.
#
# Pushes the mandates of ${branch} to Zodiac, and has Zodiac check them on
# every other branch. The job proves which repository and commit it runs for
# with GitHub's OIDC token, so it needs no API key: Zodiac accepts the token
# once the organization that zodiac.config.ts names trusts this repository as
# a publisher.
name: Zodiac

on:
  push:
    branches: [${yamlString(branch)}]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read
  # To request the OIDC token that Zodiac exchanges for one of its own.
  id-token: write

concurrency:
  group: zodiac-\${{ github.ref }}

${
  apiUrl == null
    ? ''
    : `env:
  ZODIAC_API_URL: ${yamlString(apiUrl)}

`
}jobs:
  mandates:
    name: Mandates
    runs-on: ubuntu-latest
${
  workingDirectory === ''
    ? ''
    : `    defaults:
      run:
        working-directory: ${yamlString(workingDirectory)}
`
}    steps:
      - uses: actions/checkout@v4

${setupSteps(packageManager)}
      - name: Pull the organization
        run: ${exec} pull-org

      - name: Check the mandates
        if: github.ref != 'refs/heads/${branch}'
        run: ${exec} mandate push --dry-run

      - name: Push the mandates
        if: github.ref == 'refs/heads/${branch}'
        run: ${exec} mandate push --yes
`
}

const EXEC: Record<PackageManager, string> = {
  npm: 'npx zodiac',
  pnpm: 'pnpm exec zodiac',
  yarn: 'yarn zodiac',
  bun: 'bunx zodiac',
}

const INSTALL: Record<PackageManager, string> = {
  npm: 'npm ci',
  pnpm: 'pnpm install --frozen-lockfile',
  // Yarn 2+ installs immutably in CI by itself; Yarn 1 has no such flag.
  yarn: 'yarn install',
  bun: 'bun install --frozen-lockfile',
}

const setupSteps = ({ name, lockfile, pinnedBy }: DetectedPackageManager) => {
  // `setup-node` looks for the lockfile at the root of the repository.
  const cache =
    name === 'bun' || lockfile == null
      ? ''
      : `          cache: ${name}\n${
          dirname(lockfile) === '.'
            ? ''
            : `          cache-dependency-path: ${yamlString(lockfile)}\n`
        }`

  return [
    ...(name === 'pnpm'
      ? [
          `      - uses: pnpm/action-setup@v4
        with:
${
  pinnedBy == null
    ? '          version: 10\n'
    : `          package_json_file: ${yamlString(pinnedBy)}\n`
}`,
        ]
      : []),
    ...(name === 'bun' ? ['      - uses: oven-sh/setup-bun@v2\n'] : []),
    `      - uses: actions/setup-node@v4
        with:
          node-version: 24
${cache}`,
    `      - name: Install dependencies
        run: ${INSTALL[name]}
`,
  ].join('\n')
}

/** A plain scalar where YAML reads it back as the same string. */
const yamlString = (value: string) =>
  /^[\w./-]+$/.test(value) &&
  !/^(true|false|null|yes|no|on|off|~|\d.*)$/i.test(value)
    ? value
    : JSON.stringify(value)
