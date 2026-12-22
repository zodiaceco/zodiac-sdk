import { config as loadDotenv } from 'dotenv'
import { dirname, resolve } from 'node:path'
import open from 'open'
import { findContradictions } from '../../addressBook/changes'
import { collectDeclarations } from '../../addressBook/declarations'
import { stageDeclarations } from '../../addressBook/stage'
import { recordContracts } from '../../allow/project'
import { ApiRequestError } from '../../api'
import { loadCodegen } from '../../codegen'
import {
  check,
  ConstellationRejectedError,
  push,
  specify,
} from '../../constellations'
import { loadConfig, loadProjectConfig } from '../config'
import { loadModule } from '../loadModule'
import { provenOrigin, type Origin } from '../origin'
import { findCommit, findSource } from '../source'

const DEFAULT_ENTRYPOINT = 'constellation/index.ts'

type PushEntrypointOptions = {
  /** The module whose named exports are the nodes to push, relative to the
   * working directory. @default constellation/index.ts in the project root */
  entrypoint?: string
  /** Open every pushed constellation's review page. @default true */
  openInBrowser?: boolean
  /** The config file whose API key to push with, as for `zodiac pull`. */
  config?: string
  /** Where the constellations are defined. @default the repository the
   * entrypoint is checked out from, see {@link findSource} */
  source?: string
  /** The commit of `source` the constellations are pushed from. @default the
   * commit the entrypoint's checkout is at, see {@link findCommit} */
  commit?: string
  /**
   * Print what would be pushed instead of pushing it, and have Zodiac check it
   * as it would check a push, without storing anything. Without an API key it
   * is printed only.
   */
  dryRun?: boolean
}

/**
 * Pushes every node an entrypoint exports — each export name becomes the
 * node's ref — and prints where each constellation can be reviewed.
 *
 * In a GitHub workflow that may request an OIDC token, and without an API
 * key, it pushes with the token Zodiac trades the workflow's for, so the
 * revisions show as verified. Source and commit are then the ones the token
 * proves.
 *
 * A constellation Zodiac refuses is printed as the list of what it refused,
 * and the process exits with code 1. Projects that set up globals the
 * entrypoint relies on run their setup first and call this afterwards.
 */
export const pushEntrypoint = async ({
  entrypoint,
  openInBrowser = true,
  config: configPath,
  source,
  commit,
  dryRun = false,
}: PushEntrypointOptions = {}) => {
  const projectConfig = await loadProjectConfig(configPath)
  const { rootDir } = projectConfig
  // Before the entrypoint, which may read it as it loads.
  loadDotenv({ path: resolve(rootDir, '.env'), quiet: true })
  // From the config as it is now, so `allow` knows every contract it lists,
  // pulled since or not: a fresh clone has no `.zodiac/`, but has the ABIs.
  recordContracts(projectConfig)

  // So the entrypoint's `allow` and `constellation()` read the `.zodiac/` of
  // this config, also when `--config` names one outside the working directory.
  // Only while pushing: a script may go on to another project.
  const { ZODIAC_PROJECT_ROOT } = process.env
  process.env.ZODIAC_PROJECT_ROOT = rootDir

  try {
    await pushProject(rootDir, {
      entrypoint,
      openInBrowser,
      config: configPath,
      source,
      commit,
      dryRun,
    })
  } finally {
    if (ZODIAC_PROJECT_ROOT === undefined) {
      delete process.env.ZODIAC_PROJECT_ROOT
    } else {
      process.env.ZODIAC_PROJECT_ROOT = ZODIAC_PROJECT_ROOT
    }
  }
}

const pushProject = async (
  rootDir: string,
  {
    entrypoint,
    openInBrowser,
    config: configPath,
    source,
    commit,
    dryRun,
  }: Required<Pick<PushEntrypointOptions, 'openInBrowser' | 'dryRun'>> &
    PushEntrypointOptions
) => {
  const entrypointPath =
    entrypoint == null
      ? resolve(rootDir, DEFAULT_ENTRYPOINT)
      : resolve(process.cwd(), entrypoint)
  const { default: defaultExport, ...exports } =
    await loadModule(entrypointPath)
  const { nodes, declarations } = collectDeclarations(exports)

  if (defaultExport !== undefined) {
    console.warn(
      `warning: ${entrypointPath} has a default export which will be ignored. ` +
        `Use named exports — each export becomes a ref in the pushed spec.`
    )
  }

  const contradictions = findContradictions(declarations)

  if (contradictions.length > 0) {
    console.error(
      [
        'The address book could not take these names together:',
        ...contradictions.map((line) => `  ${line}`),
      ].join('\n')
    )
    process.exitCode = 1
    return
  }

  const requested = { source, commit }
  const dir = dirname(entrypointPath)

  if (dryRun) {
    console.log(JSON.stringify(specify(nodes), null, 2))

    await checkProject(nodes, { configPath, dir, requested })
    return
  }

  const { apiKey, provenance } = await loadConfig(configPath)

  const origin =
    provenance == null
      ? await resolveOrigin(dir, requested)
      : provenOrigin(provenance, requested, 'the constellations')

  try {
    const results = await push(nodes, { apiKey, ...origin })

    for (const { url, changed } of results) {
      // An API that predates `changed` changed something with every push.
      if (changed === false) {
        console.log(`Constellation is unchanged: ${url}`)
        continue
      }

      console.log(`Pushed constellation to: ${url}`)

      if (openInBrowser) {
        await open(url)
      }
    }
  } catch (error) {
    if (!(error instanceof ConstellationRejectedError)) {
      throw error
    }

    console.error(error.message)
    process.exitCode = 1
  }

  if (declarations.length > 0) {
    await stageProjectDeclarations(declarations, {
      apiKey,
      ...origin,
      openInBrowser,
    })
  }
}

/**
 * Puts the names the project declares up for review in the address book. A
 * constellation does not wait for its names, so a refused import fails the
 * command but leaves what was pushed in place.
 */
const stageProjectDeclarations = async (
  declarations: Parameters<typeof stageDeclarations>[0],
  {
    apiKey,
    source,
    commit,
    openInBrowser,
  }: Origin & { apiKey: string; openInBrowser: boolean }
) => {
  try {
    const result = await stageDeclarations(declarations, {
      apiKey,
      source: source ?? 'zodiac push',
      commit,
      book: loadCodegen().addressBook?.entries ?? [],
    })

    if (!result.changed) {
      console.log('The address book already has every declared name.')
      return
    }

    console.log(`Address book names wait for review: ${result.url}`)

    if (openInBrowser) {
      await open(result.url)
    }
  } catch (error) {
    if (!(error instanceof ApiRequestError)) {
      throw error
    }

    console.error(`The address book import was refused: ${error.message}`)
    process.exitCode = 1
  }
}

/**
 * Has Zodiac check what a dry run printed, the same way a push would be
 * checked. Status goes to stderr, so the printed specification can still be
 * piped on. A missing API key skips the check rather than failing, so a dry
 * run keeps working offline.
 */
const checkProject = async (
  nodes: Parameters<typeof check>[0],
  {
    configPath,
    dir,
    requested,
  }: {
    configPath?: string
    /** Where the entrypoint is checked out, to find its origin in. */
    dir: string
    /** The origin asked for with `--source` and `--commit`. */
    requested: Origin
  }
) => {
  const config = await loadConfig(configPath, {
    onMissingKey: async () => {
      throw new MissingApiKeyError()
    },
  }).catch((error: unknown) => {
    if (error instanceof MissingApiKeyError) {
      return null
    }

    throw error
  })

  if (config == null) {
    console.warn(
      'warning: not checked by Zodiac, as no API key was found. Set ZODIAC_API_KEY or run `zodiac init` to have dry runs checked.'
    )
    return
  }

  const { apiKey, provenance } = config
  const origin =
    provenance == null
      ? await resolveOrigin(dir, requested)
      : provenOrigin(provenance, requested, 'the constellations')

  try {
    await check(nodes, { apiKey, ...origin })

    console.error('Zodiac checked the constellations and found no issues.')
  } catch (error) {
    if (!(error instanceof ConstellationRejectedError)) {
      throw error
    }

    console.error(error.message)
    process.exitCode = 1
  }
}

class MissingApiKeyError extends Error {}

/**
 * Where the constellations come from: what was asked for, else what the
 * checkout says. Unlike a mandate, a constellation can be pushed without
 * either, and Zodiac keeps the source it holds.
 */
const resolveOrigin = async (
  dir: string,
  { source, commit }: Origin
): Promise<Origin> => {
  const resolvedSource = source ?? (await findSource(dir))

  // A commit names nothing without the repository it is in.
  if (commit != null || resolvedSource == null) {
    return { source: resolvedSource, commit }
  }

  const found = await findCommit(dir)

  if (found?.dirty) {
    console.warn(
      `warning: the checkout holds changes that are not committed, so what is pushed is not what ${found.commit.slice(0, 7)} says. Commit them first to have the revision point at its code.`
    )
  }

  return { source: resolvedSource, commit: found?.commit }
}

export { pushMandatesEntrypoint } from './mandates'
