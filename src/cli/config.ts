import { config as loadDotenv } from 'dotenv'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'path'
import { canRequestGitHubIdToken, exchangeGitHubOidcToken } from '../api/oidc'
import { CONFIG_EXTENSIONS } from '../paths'
import { loadModule } from './loadModule'
import { findProjectRoot } from './projectRoot'

export type Contracts = {
  [chain: string]: ContractsNode
}
export type ContractsNode = `0x${string}` | { [name: string]: ContractsNode }

export interface ZodiacConfig {
  /**
   * API key authorizing this directory against a Zodiac org.
   *
   * Optional — defaults to `process.env.ZODIAC_API_KEY` (populated by
   * `zodiac init`). Set this explicitly only when you need to override
   * the env var from inside the config file.
   */
  apiKey?: `zodiac_${string}`
  /**
   * The Zodiac org this project belongs to. A GitHub workflow names it to
   * exchange its OIDC token for a token of the org, which works once the org
   * trusts the repository as a publisher.
   *
   * Written by `zodiac init` along with a new config. `ZODIAC_ORGANIZATION_ID`
   * overrides it.
   */
  organizationId?: string
  /**
   * Contracts the `allow` kit should know about, keyed by chain prefix.
   * Nested objects are allowed for grouping related addresses.
   */
  contracts?: Contracts
  /**
   * Directory where fetched ABIs are stored and read from.
   * Resolved relative to the project root (config file's directory).
   * Defaults to `./abis`.
   */
  abisDir?: string
}

/** User-provided config plus the project root, without an API key. */
export interface ProjectConfig extends Omit<ZodiacConfig, 'apiKey'> {
  rootDir: string
}

/** User-provided config plus the resolved API key + project root. */
export interface ResolvedConfig extends ProjectConfig {
  /** An API key, or the token a GitHub workflow exchanged its OIDC token for. */
  apiKey: `zodiac_${string}`
  /**
   * Where the code that runs comes from, as proven by the GitHub workflow
   * run whose OIDC token `apiKey` was exchanged for. Only set then.
   */
  provenance?: Provenance
}

export type Provenance = {
  /** The web page of the repository the workflow runs for. */
  source: string
  /** The commit the workflow runs for. */
  commit: string
}

/**
 * Loose base used as the *inference* constraint for `defineConfig`.
 * `contracts` is `Record<string, unknown>` here so `const T` can preserve the
 * caller's exact address literals rather than collapsing them into the
 * recursive `ContractsNode` union.
 */
type DefineConfigInput = {
  apiKey?: `zodiac_${string}`
  organizationId?: string
  contracts?: Record<string, unknown>
  abisDir?: string
}

/**
 * Recursive leaf-level check: every leaf in `contracts` must be
 * `` `0x${string}` ``; any other value collapses the branch to `never`,
 * which surfaces as a type error at the call site.
 */
type ValidateContracts<C> = {
  [K in keyof C]: C[K] extends `0x${string}`
    ? C[K]
    : C[K] extends object
      ? ValidateContracts<C[K]>
      : never
}

export const defineConfig = <const T extends DefineConfigInput>(
  config: T & {
    contracts?: ValidateContracts<NonNullable<T['contracts']>>
  }
): T => config

const CONFIG_BASENAME = 'zodiac.config'

const DEFAULT_CONFIG_PATH = `${CONFIG_BASENAME}.ts`

const configStub = (organizationId?: string) =>
  `import { defineConfig } from "@zodiaceco/sdk/cli/config";

export default defineConfig({
${organizationId == null ? '' : `  ${organizationIdLine(organizationId)}\n`}  contracts: {
    // Add contracts the \`allow\` kit should know about, keyed by chain prefix.
    // Run \`zodiac pull-contracts\` after editing.
    //
    // eth: {
    //   weth: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    // },
  },
});
`

type LoadConfigOptions = {
  /**
   * Called when neither `config.apiKey` nor `process.env.ZODIAC_API_KEY` is
   * set. Receives the resolved project root and must return a freshly minted
   * API key. Typically wired to the interactive `init()` flow.
   *
   * If omitted, `loadConfig` throws when no key is found.
   */
  onMissingKey?: (rootDir: string) => Promise<string>
  /**
   * When the config file doesn't exist, write a minimal stub before
   * loading. Used by the CLI's `pull` commands so first-time setup
   * works without the user having to scaffold the file themselves.
   */
  createIfMissing?: boolean
  /**
   * Without an API key, exchange the OIDC token of the GitHub workflow this
   * runs in for a token of the config's `organizationId` (or
   * `ZODIAC_ORGANIZATION_ID`). Turn it off for what that token cannot do.
   * @default true
   */
  oidc?: boolean
}

/**
 * Write a starter `zodiac.config.ts` if no file exists at `absolutePath`.
 * Returns `true` if a file was written.
 */
export const ensureConfigStub = (absolutePath: string): boolean => {
  if (existsSync(absolutePath)) return false
  writeFileSync(absolutePath, configStub(), 'utf8')
  return true
}

const organizationIdLine = (organizationId: string) =>
  `organizationId: ${JSON.stringify(organizationId)},`

/**
 * Records the org in the config at `absolutePath`: writes a new config with
 * it, or replaces a stub nobody has edited yet. A config someone wrote is
 * theirs to change, so for one that does not name the org yet this prints
 * the line to add.
 */
export const recordOrganizationId = (
  absolutePath: string,
  organizationId: string
): void => {
  const contents = existsSync(absolutePath)
    ? readFileSync(absolutePath, 'utf8')
    : null

  if (contents == null || contents === configStub()) {
    writeFileSync(absolutePath, configStub(organizationId), 'utf8')
    console.log(
      `✅ ${contents == null ? 'Created' : 'Updated'} ${absolutePath}`
    )
    return
  }

  if (contents.includes(organizationId)) return

  console.log(
    `Add your organization to ${absolutePath}, so that GitHub workflows can push to it:\n\n  ${organizationIdLine(organizationId)}\n`
  )
}

/**
 * Turn a (possibly-default) config path into an absolute path under
 * `projectRoot`. When the caller didn't pass an explicit path, probe
 * for `zodiac.config.{ts,mts,cts,js,mjs,cjs}` and use whichever exists;
 * fall back to the canonical `.ts` name so a not-found error is
 * still phrased in terms users recognise.
 */
const resolveConfigPath = (projectRoot: string, configPath: string): string => {
  const explicit = resolve(projectRoot, configPath)
  if (configPath !== DEFAULT_CONFIG_PATH) return explicit

  for (const ext of CONFIG_EXTENSIONS) {
    const candidate = resolve(projectRoot, `${CONFIG_BASENAME}${ext}`)
    if (existsSync(candidate)) return candidate
  }
  return explicit
}

/**
 * The config without an API key, for commands that never call the Zodiac API
 * (`pull-contracts`). An `apiKey` in the file is left out rather than checked.
 */
export async function loadProjectConfig(
  configPath: string = DEFAULT_CONFIG_PATH,
  options: Pick<LoadConfigOptions, 'createIfMissing'> = {}
): Promise<ProjectConfig> {
  const { config, rootDir } = await readConfig(configPath, options)
  const { apiKey: _, ...rest } = config

  return { ...rest, rootDir }
}

export async function loadConfig(
  configPath: string = DEFAULT_CONFIG_PATH,
  options: LoadConfigOptions = {}
): Promise<ResolvedConfig> {
  const { config, rootDir } = await readConfig(configPath, options)

  // `init` writes the API key and URL to the project's `.env`, which a CLI run
  // from a subdirectory would not have loaded. Variables already set win.
  loadDotenv({ path: resolve(rootDir, '.env'), quiet: true })

  const credential = await resolveCredential(config, rootDir, options)

  return { ...config, ...credential, rootDir }
}

const readConfig = async (
  configPath: string,
  options: Pick<LoadConfigOptions, 'createIfMissing'>
): Promise<{ config: ZodiacConfig; rootDir: string }> => {
  // Resolve relative paths (including the default) against the nearest
  // package.json ancestor — that's where users expect the config to live,
  // regardless of which subdir they ran the CLI from.
  const projectRoot = findProjectRoot()
  const absolutePath = resolveConfigPath(projectRoot, configPath)

  if (options.createIfMissing && ensureConfigStub(absolutePath)) {
    console.log(`✅ Created ${absolutePath}`)
  }

  // Checked up front: each runtime reports a missing module differently.
  if (!existsSync(absolutePath)) {
    throw new Error(`Config file not found: ${absolutePath}`)
  }

  const mod = await loadModule(absolutePath)

  const config = (mod.default ?? mod.config) as ZodiacConfig | undefined
  if (!config) {
    throw new Error(
      `Config file must export a default value or a named "config" export: ${absolutePath}`
    )
  }

  return { config, rootDir: dirname(absolutePath) }
}

const resolveCredential = async (
  config: ZodiacConfig,
  rootDir: string,
  { onMissingKey, oidc = true }: LoadConfigOptions
): Promise<Pick<ResolvedConfig, 'apiKey' | 'provenance'>> => {
  const organizationId =
    process.env.ZODIAC_ORGANIZATION_ID || config.organizationId

  // An API key set on purpose wins over the workflow's identity, and outside
  // a workflow there is none.
  if (
    config.apiKey != null ||
    process.env.ZODIAC_API_KEY ||
    !oidc ||
    !organizationId ||
    !canRequestGitHubIdToken()
  ) {
    return { apiKey: await resolveApiKey(config, rootDir, onMissingKey) }
  }

  const { token, source, commit } = await exchangeOidcTokenOnce(organizationId)

  return { apiKey: token, provenance: { source, commit } }
}

let exchanged:
  | { key: string; result: ReturnType<typeof exchangeGitHubOidcToken> }
  | undefined

/**
 * GitHub's OIDC token can be exchanged only once, and what it is exchanged
 * for lasts longer than a CLI run, so a run exchanges it once.
 */
const exchangeOidcTokenOnce = (organizationId: string) => {
  const key = `${process.env.ZODIAC_API_URL ?? ''} ${organizationId}`

  if (exchanged?.key !== key) {
    const result = exchangeGitHubOidcToken({ organizationId })
    // A failed exchange is not kept, so that a retry asks again.
    result.catch(() => {
      if (exchanged?.result === result) exchanged = undefined
    })
    exchanged = { key, result }
  }

  return exchanged.result
}

const resolveApiKey = async (
  config: ZodiacConfig,
  rootDir: string,
  onMissingKey: LoadConfigOptions['onMissingKey']
): Promise<`zodiac_${string}`> => {
  if (config.apiKey != null) {
    if (!isApiKey(config.apiKey)) {
      throw new Error(
        '`apiKey` in zodiac.config.ts is malformed: a valid Zodiac API key starts with "zodiac_". Either remove the field to use ZODIAC_API_KEY, or run `zodiac init` to mint a fresh key.'
      )
    }
    return config.apiKey
  }

  const fromEnv = process.env.ZODIAC_API_KEY
  if (fromEnv != null && fromEnv !== '') {
    if (!isApiKey(fromEnv)) {
      throw new Error(
        'ZODIAC_API_KEY is set but malformed: a valid Zodiac API key starts with "zodiac_". Run `zodiac init` to mint a fresh key.'
      )
    }
    return fromEnv
  }

  if (onMissingKey == null) {
    throw new Error(
      'No Zodiac API key found. Set ZODIAC_API_KEY in your environment, or run `zodiac init` to generate one. In a GitHub workflow, give the job `permissions: id-token: write` and set `organizationId` in zodiac.config.ts instead, to use its OIDC token (`zodiac init github`).'
    )
  }

  const minted = await onMissingKey(rootDir)
  if (!isApiKey(minted)) {
    throw new Error(
      `onMissingKey returned an invalid Zodiac API key (expected a value starting with "zodiac_").`
    )
  }
  return minted
}

const isApiKey = (value: string | undefined): value is `zodiac_${string}` =>
  value != null && value.startsWith('zodiac_')

export { DEFAULT_ABIS_DIR, resolveAbisDir } from '../paths'
