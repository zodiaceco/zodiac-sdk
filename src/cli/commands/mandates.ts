import type { MandateSummary } from '@zodiaceco/api-types'
import { config as loadDotenv } from 'dotenv'
import { dirname, resolve } from 'node:path'
import open from 'open'
import { OrganizationApiClient } from '../../api'
import {
  checkMandates,
  listMandates,
  MandateRejectedError,
  pushMandates,
  specifyMandates,
  type MandateOrigin,
} from '../../mandates'
import { loadConfig, loadProjectConfig } from '../config'
import { loadModule } from '../loadModule'
import { findCommit, findSource } from '../source'

const DEFAULT_ENTRYPOINT = 'mandates/index.ts'

type PushMandatesEntrypointOptions = {
  /** The module whose named exports are the mandates to push, relative to
   * the working directory. @default mandates/index.ts in the project root */
  entrypoint?: string
  /** Open the review page of every mandate this push changed. @default true */
  openInBrowser?: boolean
  /** The config file whose API key to push with. */
  config?: string
  /** Where the mandates are defined. @default the repository the entrypoint
   * is checked out from, see {@link findSource} */
  source?: string
  /** The commit of `source` the mandates are pushed from. @default the commit
   * the entrypoint's checkout is at, see {@link findCommit} */
  commit?: string
  /**
   * Print what would be pushed instead of pushing it, and have Zodiac check it
   * as it would check a push, without storing anything. Without an API key it
   * is printed only.
   */
  dryRun?: boolean
}

/**
 * Pushes every mandate an entrypoint exports — each export name becomes the
 * mandate's ref — and prints what became of each.
 *
 * A mandate Zodiac refuses is printed as the list of what it refused, and the
 * process exits with code 1.
 */
export const pushMandatesEntrypoint = async ({
  entrypoint,
  openInBrowser = true,
  config: configPath,
  source,
  commit,
  dryRun = false,
}: PushMandatesEntrypointOptions = {}) => {
  const { rootDir } = await loadProjectConfig(configPath)
  // Before the entrypoint, which may read it as it loads.
  loadDotenv({ path: resolve(rootDir, '.env'), quiet: true })

  // So the entrypoint's `mandate()` reads the `.zodiac/` of this config, also
  // when `--config` names one outside the working directory.
  const { ZODIAC_PROJECT_ROOT } = process.env
  process.env.ZODIAC_PROJECT_ROOT = rootDir

  try {
    const entrypointPath =
      entrypoint == null
        ? resolve(rootDir, DEFAULT_ENTRYPOINT)
        : resolve(process.cwd(), entrypoint)
    const { default: defaultExport, ...mandates } =
      await loadModule(entrypointPath)

    if (defaultExport !== undefined) {
      console.warn(
        `warning: ${entrypointPath} has a default export which will be ignored. ` +
          'Use named exports — each export name becomes the ref of a mandate.'
      )
    }

    const origin = await resolveOrigin(dirname(entrypointPath), {
      source,
      commit,
    })

    if (dryRun) {
      console.log(JSON.stringify(specifyMandates(mandates, origin), null, 2))

      await checkProject(mandates, { configPath, origin })
      return
    }

    const { apiKey } = await loadConfig(configPath)

    try {
      const results = await pushMandates(mandates, { apiKey, ...origin })

      for (const { ref, url, version, changed } of results) {
        console.log(
          changed
            ? `Pushed mandate ${ref} as version ${version}: ${url}`
            : `Mandate ${ref} is unchanged at version ${version}: ${url}`
        )

        if (changed && openInBrowser) {
          await open(url)
        }
      }
    } catch (error) {
      if (!(error instanceof MandateRejectedError)) {
        throw error
      }

      console.error(error.message)
      process.exitCode = 1
    }
  } finally {
    if (ZODIAC_PROJECT_ROOT === undefined) {
      delete process.env.ZODIAC_PROJECT_ROOT
    } else {
      process.env.ZODIAC_PROJECT_ROOT = ZODIAC_PROJECT_ROOT
    }
  }
}

/**
 * Every mandate version records where it came from, so unlike a
 * constellation, a mandate cannot be pushed without a source and a commit.
 */
const resolveOrigin = async (
  dir: string,
  { source, commit }: Partial<MandateOrigin>
): Promise<MandateOrigin> => {
  const resolvedSource = source ?? (await findSource(dir))

  if (resolvedSource == null) {
    throw new Error(
      'Cannot tell where these mandates are defined. Push from a git repository with a remote called origin, or pass --source <url> (or set ZODIAC_SOURCE).'
    )
  }

  if (commit != null) {
    return { source: resolvedSource, commit }
  }

  const found = await findCommit(dir)

  if (found == null) {
    throw new Error(
      'Cannot tell which commit these mandates are pushed from. Push from a git repository with at least one commit, or pass --commit <sha> (or set ZODIAC_COMMIT).'
    )
  }

  if (found.dirty) {
    console.warn(
      `warning: the checkout holds changes that are not committed, so what is pushed is not what ${found.commit.slice(0, 7)} says. Commit them first to have the version point at its code.`
    )
  }

  return { source: resolvedSource, commit: found.commit }
}

/**
 * Has Zodiac check what a dry run printed, the same way a push would be
 * checked. Status goes to stderr, so the printed payload can still be piped
 * on. A missing API key skips the check rather than failing.
 */
const checkProject = async (
  mandates: Parameters<typeof checkMandates>[0],
  { configPath, origin }: { configPath?: string; origin: MandateOrigin }
) => {
  const apiKey = await loadConfig(configPath, {
    onMissingKey: async () => {
      throw new MissingApiKeyError()
    },
  }).then(
    (config) => config.apiKey,
    (error: unknown) => {
      if (error instanceof MissingApiKeyError) {
        return null
      }

      throw error
    }
  )

  if (apiKey == null) {
    console.warn(
      'warning: not checked by Zodiac, as no API key was found. Set ZODIAC_API_KEY or run `zodiac init` to have dry runs checked.'
    )
    return
  }

  try {
    await checkMandates(mandates, { apiKey, ...origin })

    console.error('Zodiac checked the mandates and found no issues.')
  } catch (error) {
    if (!(error instanceof MandateRejectedError)) {
      throw error
    }

    console.error(error.message)
    process.exitCode = 1
  }
}

class MissingApiKeyError extends Error {}

type ListMandatesCommandOptions = {
  apiKey: string
  /** Only the mandates of the workspace of this name. @default every
   * workspace */
  workspace?: string
}

/** Prints the mandates of the org's workspaces, one line each. */
export const listMandatesCommand = async ({
  apiKey,
  workspace,
}: ListMandatesCommandOptions) => {
  const workspaces = await new OrganizationApiClient({ apiKey }).listAccounts()
  const selected =
    workspace == null
      ? workspaces
      : workspaces.filter(({ workspaceName }) => workspaceName === workspace)

  if (workspace != null && selected.length === 0) {
    throw new Error(
      `Unknown workspace "${workspace}". Your org has ${workspaces.map(({ workspaceName }) => `"${workspaceName}"`).join(', ')}.`
    )
  }

  for (const { workspaceId, workspaceName } of selected) {
    const mandates = await listMandates(workspaceId, { apiKey })

    console.log(`${workspaceName}:`)

    if (mandates.length === 0) {
      console.log('  no mandates')
      continue
    }

    for (const mandate of mandates) {
      console.log(`  ${formatMandate(mandate)}`)
    }
  }
}

const formatMandate = ({
  ref,
  label,
  chain,
  version,
  source,
  commit,
  verified,
  appliedAt,
}: MandateSummary) =>
  `${ref} ("${label}") on chain ${chain}, version ${version}, applied ${appliedAt} from ${source} at ${commit.slice(0, 7)}${verified ? '' : ' (unverified)'}`
