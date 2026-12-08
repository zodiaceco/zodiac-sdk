import * as prompts from '@clack/prompts'
import type { MandateSummary } from '@zodiaceco/api-types'
import type { UUID } from 'crypto'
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
import { loadConfig, loadProjectConfig, type Provenance } from '../config'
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
  /**
   * Create mandates without asking. A push that would create one asks first,
   * as a renamed export creates a mandate rather than updating its old one.
   * Without a terminal to ask in, such a push is refused unless this is set.
   * @default false
   */
  yes?: boolean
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
  yes = false,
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

    if (dryRun) {
      const origin = await resolveOrigin(dirname(entrypointPath), {
        source,
        commit,
      })

      console.log(JSON.stringify(specifyMandates(mandates, origin), null, 2))

      await checkProject(mandates, {
        configPath,
        origin,
        requested: { source, commit },
      })
      return
    }

    const { apiKey, provenance } = await loadConfig(configPath)

    const origin =
      provenance == null
        ? await resolveOrigin(dirname(entrypointPath), { source, commit })
        : provenOrigin(provenance, { source, commit })

    const created = await findCreated(mandates, origin, apiKey)

    if (created.length > 0 && !yes && !(await confirmCreate(created))) {
      return
    }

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
 * A workflow's OIDC token proves the repository and commit it runs for, and
 * Zodiac refuses a mandate that names others. One asked for that differs is
 * refused here already, rather than after loading everything.
 */
const provenOrigin = (
  provenance: Provenance,
  { source, commit }: Partial<MandateOrigin>
): MandateOrigin => {
  if (source != null && source !== provenance.source) {
    throw new Error(
      `The source ${source} is not ${provenance.source}, which the workflow's OIDC token proves the mandates come from. Leave out --source (and ZODIAC_SOURCE) when pushing from a workflow.`
    )
  }

  if (commit != null && commit !== provenance.commit) {
    throw new Error(
      `The commit ${commit} is not ${provenance.commit}, which the workflow's OIDC token proves the mandates come from. Leave out --commit (and ZODIAC_COMMIT) when pushing from a workflow.`
    )
  }

  return provenance
}

/**
 * Has Zodiac check what a dry run printed, the same way a push would be
 * checked. Status goes to stderr, so the printed payload can still be piped
 * on. A missing API key skips the check rather than failing.
 */
const checkProject = async (
  mandates: Parameters<typeof checkMandates>[0],
  {
    configPath,
    origin: resolvedOrigin,
    requested,
  }: {
    configPath?: string
    /** What was printed: the origin asked for, or found in the checkout. */
    origin: MandateOrigin
    /** The origin asked for with `--source` and `--commit`. */
    requested: Partial<MandateOrigin>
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
    provenance == null ? resolvedOrigin : provenOrigin(provenance, requested)

  const created = await findCreated(mandates, origin, apiKey)

  if (created.length > 0) {
    console.error(describeCreated(created))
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

type CreatedMandate = {
  ref: string
  label: string
  /** The workspace's mandates as they are, to tell a rename by. */
  existing: MandateSummary[]
}

/**
 * The mandates a push would create rather than update: those whose ref their
 * workspace holds no mandate under yet.
 */
const findCreated = async (
  mandates: Parameters<typeof specifyMandates>[0],
  origin: MandateOrigin,
  apiKey: string
): Promise<CreatedMandate[]> => {
  // A mandate of a workspace nobody pulled is refused by the push itself,
  // with what to do about it.
  const payloads = specifyMandates(mandates, origin).filter(
    ({ workspaceId }) => workspaceId !== ''
  )
  const workspaceIds = [...new Set(payloads.map((p) => p.workspaceId))]
  const existing = new Map(
    await Promise.all(
      workspaceIds.map(
        async (workspaceId) =>
          [
            workspaceId,
            await listMandates(workspaceId as UUID, { apiKey }),
          ] as const
      )
    )
  )

  return payloads.flatMap(({ workspaceId, ref, label }) => {
    const inWorkspace = existing.get(workspaceId) ?? []

    return inWorkspace.some((mandate) => mandate.ref === ref)
      ? []
      : [{ ref, label, existing: inWorkspace }]
  })
}

const describeCreated = (created: CreatedMandate[]) =>
  [
    created.length === 1
      ? 'This push creates a new mandate:'
      : `This push creates ${created.length} new mandates:`,
    ...created.flatMap(({ ref, label, existing }) => {
      const namesake = existing.find((mandate) => mandate.label === label)

      return [
        `  • ${ref} ("${label}")`,
        ...(namesake == null
          ? []
          : [
              `    The mandate ${namesake.ref} is labelled "${label}" too. If you renamed its export, declare \`ref: '${namesake.ref}'\` to update it instead.`,
            ]),
      ]
    }),
  ].join('\n')

/**
 * A ref the workspace does not know is a new mandate — or an export that was
 * renamed, which would leave its old mandate behind. Asks which one it is.
 */
const confirmCreate = async (created: CreatedMandate[]): Promise<boolean> => {
  const description = describeCreated(created)

  // Without a terminal to answer in — CI, a pipe — nobody can say it is new.
  if (process.stdin.isTTY !== true) {
    throw new Error(
      `${description}\nPass --yes to create ${created.length === 1 ? 'it' : 'them'}, or declare the ref of the mandate it is meant to update.`
    )
  }

  console.error(description)

  const confirmed = await prompts.confirm({
    message: created.length === 1 ? 'Create it?' : 'Create them?',
    initialValue: false,
  })

  if (prompts.isCancel(confirmed) || !confirmed) {
    prompts.cancel('Nothing was pushed.')
    process.exitCode = 1

    return false
  }

  return true
}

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
