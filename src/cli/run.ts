import { Command } from 'commander'
import { config as loadDotenv } from 'dotenv'
import { checkForUpdate, ownVersion } from './checkForUpdate'
import { create } from './commands/create'
import { init } from './commands/init'
import { initGitHub } from './commands/initGitHub'
import {
  listMandatesCommand,
  pushMandatesEntrypoint,
} from './commands/mandates'
import { pullContracts } from './commands/pullContracts'
import { pullOrg } from './commands/pullOrg'
import { pushEntrypoint } from './commands/push'
import { loadConfig, loadProjectConfig } from './config'

// Load `.env` from the current working directory before reading any env vars.
loadDotenv({ quiet: true })

/** CI has no browser to open review pages in. */
const isCI = () => Boolean(process.env.CI)

const loadConfigOrInit = (configPath: string) =>
  loadConfig(configPath, {
    createIfMissing: true,
    onMissingKey: async (rootDir) => {
      // Authorizing takes someone at a browser, which CI or a pipe has not.
      if (process.stdin.isTTY !== true) {
        throw new Error(
          'No Zodiac API key found. Set ZODIAC_API_KEY, or run `zodiac init` in a terminal to mint one. In a GitHub workflow, give the job `permissions: id-token: write` and set `organizationId` in zodiac.config.ts instead, to use its OIDC token (`zodiac init github`).'
        )
      }

      console.log(
        'No ZODIAC_API_KEY found. Starting authorization to mint one for this directory…'
      )
      return init({ rootDir })
    },
  })

export const run = async (argv: string[] = process.argv) => {
  const program = new Command()

  program
    .name('zodiac')
    .description(
      'Zodiac SDK CLI – pull org data and contract ABIs, push constellations and mandates'
    )
    .version(ownVersion())
    .option(
      '-c, --config <path>',
      'path to the config file',
      'zodiac.config.ts'
    )

  // Started before the command so the registry round trip rides along with
  // the command's own work, printed after it so the notice is the last thing
  // on screen — and not at all when the command fails, where it would only
  // distract from the error. On stderr, so piped output stays clean.
  let updateNotice: Promise<string | null> = Promise.resolve(null)

  program.hook('preAction', () => {
    updateNotice = checkForUpdate()
  })

  program.hook('postAction', async () => {
    const notice = await updateNotice

    // A command that reports its own failure sets the exit code instead of
    // throwing, which still runs this hook.
    if (notice != null && !process.exitCode) {
      console.warn(`\n${notice}`)
    }
  })

  program
    .command('pull')
    .description(
      'Fetch Zodiac org data and contract ABIs, generating typed SDK functions. Authorizes this directory automatically on first run.'
    )
    .action(async (_opts, cmd) => {
      const config = await loadConfigOrInit(cmd.optsWithGlobals().config)
      await Promise.all([pullOrg(config), pullContracts(config)])
    })

  program
    .command('pull-org')
    .description('Fetch Zodiac users and accounts, generate TypeScript types')
    .action(async (_opts, cmd) => {
      const config = await loadConfigOrInit(cmd.optsWithGlobals().config)
      await pullOrg(config)
    })

  program
    .command('pull-contracts')
    .description(
      'Fetch contract ABIs, generate typed permissions kit. Needs no API key.'
    )
    .option(
      '--module <file>',
      'write the kit types to <file> as an exported `AllowKit` instead of augmenting the global one (for packages)'
    )
    .action(async (opts: { module?: string }, cmd) => {
      // Fetching ABIs never calls the Zodiac API, so this doesn't ask for a
      // key, let alone start authorization to mint one.
      const config = await loadProjectConfig(cmd.optsWithGlobals().config, {
        createIfMissing: true,
      })
      await pullContracts(config, { module: opts.module })
    })

  program
    .command('push')
    .description(
      'Push the nodes an entrypoint exports to Zodiac and open them for review. Projects that set up globals for their entrypoint call `pushEntrypoint` from `@zodiaceco/sdk/cli/push` after that setup instead.'
    )
    .argument(
      '[entrypoint]',
      'module exporting the nodes (default: constellation/index.ts in the project root)'
    )
    .option(
      '--no-open',
      'do not open the review pages in a browser (never opened in CI)'
    )
    .option(
      '--dry-run',
      'print what would be pushed and have Zodiac check it, without storing anything (prints only, without an API key)'
    )
    .option(
      '--source <url>',
      'where the constellations are defined (default: ZODIAC_SOURCE, or the git repository the entrypoint is checked out from)'
    )
    .option(
      '--commit <sha>',
      'the commit the constellations are pushed from (default: ZODIAC_COMMIT, GITHUB_SHA, or the commit the entrypoint is checked out at)'
    )
    .action(
      async (
        entrypoint: string | undefined,
        opts: {
          open: boolean
          source?: string
          commit?: string
          dryRun?: boolean
        },
        cmd
      ) => {
        await pushEntrypoint({
          entrypoint,
          openInBrowser: opts.open && !isCI(),
          config: cmd.optsWithGlobals().config,
          source: opts.source,
          commit: opts.commit,
          dryRun: opts.dryRun,
        })
      }
    )

  const mandate = program
    .command('mandate')
    .description(
      'Manage the mandates of your workspaces. Needs an organization API key (`zodiac init`).'
    )

  mandate
    .command('push')
    .description(
      'Push the mandates an entrypoint exports to Zodiac, each under its export name as ref, and open the ones that changed for review.'
    )
    .argument(
      '[entrypoint]',
      'module exporting the mandates (default: mandates/index.ts in the project root)'
    )
    .option(
      '--no-open',
      'do not open the review pages in a browser (never opened in CI)'
    )
    .option(
      '--dry-run',
      'print what would be pushed and have Zodiac check it, without storing anything (prints only, without an API key)'
    )
    .option(
      '--source <url>',
      'where the mandates are defined (default: ZODIAC_SOURCE, or the git repository the entrypoint is checked out from)'
    )
    .option(
      '--commit <sha>',
      'the commit the mandates are pushed from (default: ZODIAC_COMMIT, GITHUB_SHA, or the commit the entrypoint is checked out at)'
    )
    .option(
      '-y, --yes',
      'create new mandates without asking (required to create one without a terminal)'
    )
    .action(
      async (
        entrypoint: string | undefined,
        opts: {
          open: boolean
          source?: string
          commit?: string
          dryRun?: boolean
          yes?: boolean
        },
        cmd
      ) => {
        await pushMandatesEntrypoint({
          entrypoint,
          openInBrowser: opts.open && !isCI(),
          config: cmd.optsWithGlobals().config,
          source: opts.source,
          commit: opts.commit,
          dryRun: opts.dryRun,
          yes: opts.yes,
        })
      }
    )

  mandate
    .command('list')
    .description('List the mandates of your workspaces')
    .option('-w, --workspace <name>', 'only the mandates of this workspace')
    .action(async (opts: { workspace?: string }, cmd) => {
      const { apiKey } = await loadConfig(cmd.optsWithGlobals().config)
      await listMandatesCommand({ apiKey, workspace: opts.workspace })
    })

  program
    .command('create')
    .description(
      'Start a constellation project, like `npm create @zodiaceco` (`zodiac create --help` for its options)'
    )
    .argument('[directory]', 'where the project goes')
    // Everything after `create` is for `@zodiaceco/create`, `--help` included:
    // the values of its options too, which commander counts as arguments.
    .allowUnknownOption()
    .allowExcessArguments()
    .helpOption(false)
    .action(() => {
      create(ownVersion(), argv.slice(argv.indexOf('create') + 1))
    })

  program
    .command('init')
    .description(
      'Re-authorize this directory / mint a new API key (run automatically by `pull` on first use). `zodiac init github` instead sets up a GitHub workflow that pushes the constellations and mandates without an API key.'
    )
    .argument(
      '[provider]',
      '`github` to push from GitHub Actions with its OIDC token'
    )
    .option(
      '--app-url <url>',
      'Override the Zodiac app URL (defaults to ZODIAC_APP_URL or app.zodiac.eco)'
    )
    .option(
      '--organization <id>',
      'github: the organization the workflow pushes to (default: the one `pull-org` pulled, or the API key belongs to)'
    )
    .option('--force', 'github: replace an existing workflow without asking')
    .action(
      async (
        provider: string | undefined,
        opts: { appUrl?: string; organization?: string; force?: boolean },
        cmd
      ) => {
        if (provider == null) {
          await init({ appUrl: opts.appUrl })
          return
        }

        if (provider !== 'github') {
          throw new Error(
            `Unknown provider "${provider}". Only \`zodiac init github\` is supported.`
          )
        }

        await initGitHub({
          appUrl: opts.appUrl,
          organizationId: opts.organization,
          force: opts.force,
          configPath: cmd.optsWithGlobals().config,
        })
      }
    )

  await program.parseAsync(argv)
}
