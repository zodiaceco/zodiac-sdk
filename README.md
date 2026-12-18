# Zodiac SDK

Programmatically manage [Zodiac](https://www.zodiac.eco) account constellations.

## Start a new project

```bash
npm create @zodiaceco@latest my-org
```

This sets up a constellation project in `my-org` from the [template](./create/templates/constellation): an example on Ethereum to start from, its dependencies installed, and, if you like, connected to your Zodiac org. `pnpm dlx @zodiaceco/create`, `bunx @zodiaceco/create` and `zodiac create` work the same. See [`@zodiaceco/create`](./create) for its options.

To add the SDK to a project you already have, read on.

## Getting started

### 1. Install

```bash
npm install @zodiaceco/sdk
```

### 2. Authorize project

```bash
zodiac init
```

Opens a browser tab so you can sign in, pick the org you want to use, and approve a new API key. The key (and matching `ZODIAC_API_URL`) are written to a `.env` file in your project root — labeled after the directory so you can find and revoke it later from [app.zodiac.eco/profile/api-keys](https://app.zodiac.eco/profile/api-keys).

`zodiac init` first asks which kind of key to mint:

- **Personal** (the default): acts as you and stops working when you leave the org.
- **Organization** (org admins only): attributes no user, stays valid after its
  creator leaves, and is revoked from
  [app.zodiac.eco/admin/api-keys](https://app.zodiac.eco/admin/api-keys).

Without a terminal to answer in, such as in CI, it mints a personal key.

**IMPORTANT:** Make sure to add `.env` to your `.gitignore`.

### 3. Adjust the config file

`zodiac init` writes a starter `zodiac.config.ts` to your project root if you
don't already have one, naming the org your key belongs to. If you already
have a config, it prints the `organizationId` line to add instead. The org id
is not a secret: commit the config. Fill in the contracts you want typed
access to.

```ts
import { defineConfig } from '@zodiaceco/sdk/cli/config'

export default defineConfig({
  organizationId: '3f1c2b7e-…',
  contracts: {
    eth: {
      dai: '0x6B175474E89094C44Da98b954EedeAC495271d0F',
    },
  },
})
```

### 4. Pull your org data

```bash
# Pull everything (org data + contract ABIs)
zodiac pull
```

This generates typed data in `.zodiac/` at your project root with your org's users and accounts (workspace vaults plus accounts that have been applied via a constellation). Add `.zodiac/` to your `.gitignore`.

## Lifecycle

State lives in three places — your code, the Zodiac database, and chain — and each command moves it in one direction:

```
your code  ──push──▶  Zodiac (revisions)  ──deploy (in the app)──▶  chain
your code  ◀──pull──  Zodiac  ◀──────────────indexing────────────  chain
```

**`pull` reads, never writes.** It fetches your org's users and every account that exists on chain, and generates `.zodiac/`. A referenced node comes filled with its live on-chain state (owners, threshold, roles) so it reads well in the editor — that state is for reading, not something your code has declared.

**`push` writes to the database, never to chain.** It stores your nodes as the constellation's next _revision_ and answers with a link to review it in the app. Re-pushing before a deployment replaces the pending revision rather than stacking new ones. Only what your code explicitly declares is stored: a bare reference like `eth.safe['Treasury']` travels as identity only, so an owner added through the app since your last pull is not silently reverted — while `eth.safe['Treasury']({ threshold: 3 })` declares exactly that field. Within a roles mod, unmentioned roles and allowances stay untouched; passing `null` for a key clears it.

**Deploying happens in the app.** The review page diffs the revision against on-chain state and derives addresses for new nodes from the personal Safe of whoever triggers the deployment — so until a deployment settles them, two people looking at the same constellation see different addresses for new nodes. Deploying registers the accounts in Zodiac and executes the transactions. A constellation moves Draft → Pending → Deployed, and the next push starts a new revision back at Draft.

**Then pull again.** Once the new accounts have been seen on chain, the next `pull` includes them, keyed by label per chain — from that point on, reference them (`eth.safe['New Safe']`) instead of re-declaring them with a `nonce`. A project's `push` script runs `zodiac pull` first (`zodiac pull && zodiac push`), so this mostly takes care of itself. The case to avoid is pushing from a stale checkout where an already-deployed node is still declared by `nonce`: the original deployer would re-derive the same address, but anyone else deploying that revision would create a duplicate account. Code that keeps declaring a deployed node, such as one pushed to several orgs, pins it by `address` instead (see [Binding by address](#binding-by-address)).

## Constellation API

The `constellation()` function is the main SDK entry point. It returns an API for declaring account constellations — the set of Safes, Roles mods, Delay mods, and users that make up your on-chain setup.

```ts
import { constellation } from '@zodiaceco/sdk'
```

### Scoping to a workspace and chain

Each constellation is scoped to a single workspace and chain. The `workspace` option must be a valid workspace name from your org.

```ts
const eth = constellation({
  workspace: 'GG',
  label: 'Production',
  chain: 1,
})
```

An entrypoint can export nodes of several constellations, for other chains or workspaces. Each is pushed as a constellation of its own, and `zodiac push` opens one review page per constellation. A node can only reference nodes of its own constellation: to name an account another constellation declares, use its address.

### Referencing existing accounts

Bracket access gives you existing Safes, Roles mods and Delay mods from the selected workspace and chain — both **vault accounts** (manually-promoted entries surfaced in the workspace UI) and any **constellation accounts** previously created by a `push()`. The codegen records them under the same `accounts` map, marked with a `vault` flag for the subset that are also workspace vaults. Names auto-complete from the codegen output.

A label only ever names an account on the constellation's own chain. The same name on another chain is a different account whose address means nothing here, so it reads as a new node rather than as a reference — two workspaces can both have a `Treasury` on mainnet and on Gnosis without either having to be addressed by address.

```ts
// Reference an existing Safe — no invocation needed
const ggDao = eth.safe['GG DAO']

// Reference an existing Roles mod
const ggDaoRoles = eth.roles['GG DAO Roles']

// Reference an existing Delay mod
const ggDaoDelay = eth.delay['GG DAO Timelock']

// Optionally invoke with overrides
const ggDaoOverridden = eth.safe['GG DAO']({ threshold: 5 })
```

> A project's `push` script runs `zodiac pull` first, so re-pushing always sees the freshest existing-account values from your org.

### Creating new accounts

Use bracket access with a new label to create new nodes. Every mandatory field (`nonce`, `threshold`, `owners` for Safes; `nonce` for Roles mods; `nonce`, `cooldown`, `expiration` for Delay mods) must be supplied explicitly. The only thing the SDK fills in is the `owner` and `avatar` of a new Roles or Delay mod, which default to its `target`. The type system surfaces a missing field as a compile-time error so you can't ship an incomplete spec.

```ts
// New Safe — nonce, threshold, owners are required
const newSafe = eth.safe['New Safe']({
  nonce: 0n,
  threshold: 2,
  owners: [
    eth.user['Alice Sample'],
    '0xb8e48df6818d3cbc648b3e8ec248a4f547135f7a',
  ],
  modules: [ggDaoRoles],
})

// New Roles mod targeting an existing Safe
const newRoles = eth.roles['New Roles']({
  nonce: 0n,
  target: ggDao,
})

// New Delay mod targeting an existing Safe
const newDelay = eth.delay['New Timelock']({
  nonce: 0n,
  target: ggDao,
  cooldown: 86400n, // a day before a queued transaction may execute
  expiration: 604800n, // a week to execute it in, `0n` to never expire
})
```

### Binding by address

The same rule holds for every node type: without an `address` a node is new and needs its full spec; with one, every field is optional and only what you pass is declared, the rest stays as it is on chain.

A new node's address is derived at deploy from the setup Safe of whoever deploys it, so it only holds for that person, in that org. Once a node is deployed, pin it by `address` in the declaration to make it name that account for everyone — for code pushed to a second org, or deployed by someone else:

```ts
const newSafe = eth.safe['New Safe']({
  address: '0x90f45a22589f2fa420c1be7e2446ba209b01cfa1',
  nonce: 0n,
  threshold: 2,
  owners: [eth.user['Alice Sample']],
})
```

The other fields can stay, so the same code keeps describing the Safe it deployed. To name an account that is on chain but not in your workspace, the address alone is enough:

```ts
const existing = eth.safe['Existing Safe']({
  address: '0x88A51CcB262d04B334065Ad425928dF79c4CB7d7',
})
```

### Delay mods

A Delay mod holds every transaction sent through it for `cooldown` seconds before it can be executed, and drops it again after `expiration` seconds have passed (`0n` means it never expires). Both are declared in seconds.

The accounts allowed to queue a transaction through the delay are its `modules` — a complete array replaces the enabled set:

```ts
const timelock = eth.delay['Treasury Timelock']({
  nonce: 0n,
  target: ggDao,
  cooldown: 172800n,
  expiration: 0n,
  modules: [ggDaoRoles],
})

// The safe executes what has been through the delay
const treasury = eth.safe['Treasury']({ modules: [timelock] })
```

To reconfigure a Delay mod that is already on chain but not in your workspace, bind it by `address` instead of declaring a `nonce` (see [Binding by address](#binding-by-address)):

```ts
const existing = eth.delay['Existing timelock']({
  address: '0x88A51CcB262d04B334065Ad425928dF79c4CB7d7',
  cooldown: 3600n,
})
```

When a bracket label matches an existing account from your codegen, all overrides become optional — you pass only the fields you want to change against the live configuration.

### Circular references between new nodes

New nodes can reference each other before either has been invoked — use the uninvoked factory as a forward reference:

```ts
const safe = eth.safe['New Safe']({
  nonce: 0n,
  threshold: 1,
  owners: [eth.user['Alice Sample']],
  // Forward reference to a Roles mod that doesn't exist yet
  modules: [eth.roles['New Roles']],
})

const roles = eth.roles['New Roles']({
  nonce: 0n,
  target: safe,
})
```

References are resolved by label at `push()` time, so both sides of the cycle must be included in the call.

### Referencing users

`eth.user[handle]` resolves a user to their personal Safe address on the current chain:

```ts
const aliceAddress = eth.user['Alice Sample']
```

### The `allow` kit

`allow` holds a permission builder for every contract in `zodiac.config.ts`,
by chain prefix and the name you gave it, typed after each contract's ABI:

```ts
import { allow, c } from '@zodiaceco/sdk'

allow.eth.weth.deposit({ send: true })
allow.eth.weth.withdraw(c.lte(10n ** 18n))
```

`zodiac pull-contracts` fetches the ABIs and records what the kit is built
from in `.zodiac/`, so re-run it after changing the contracts. The kit is
built on first use for the project the working directory is in.

### Describing what a role may do

A Roles mod carries roles, and every role lists `permissions` — entries that
describe what the role is allowed to do. Entries carry parameters and a label,
never compiled permissions: they are compiled when the constellation is
deployed, so a stored revision always goes through the current compilers
instead of replaying a copy made when it was pushed.

```ts
import { allow } from '@zodiaceco/sdk'
import { swap, transfer, custom, defikit } from '@zodiaceco/sdk/actions'

const treasuryRoles = eth.roles['GG Treasury Roles']({
  nonce: 0n,
  target: ggTreasury,
  allowances: { usdc_payouts },
  roles: {
    treasury_ops: {
      members: [eth.user['Alice Sample']],
      permissions: [
        swap({ label: 'Rebalance stables', sell: [USDC, DAI], buy: [WETH] }),

        transfer({
          label: 'Grant payouts',
          tokens: [USDC],
          to: [eth.safe['Grants Safe']],
          bridge: [{ to: [gno.safe['Ops Safe']], receive: [GNO_USDC] }],
          allowance: usdc_payouts,
        }),

        defikit.aave_v3.deposit({
          label: 'Aave deposits',
          market: 'Core',
          targets: ['WETH'],
        }),

        custom({
          label: 'Bot ops',
          permissions: [
            allow.eth.weth.deposit({ send: true }),
            allow.eth.weth.withdraw(),
          ],
        }),
      ],
    },
  },
})
```

Each helper covers a different kind of action:

- `swap()` allows signing CoW orders between the tokens it names, optionally
  capped by allowances declared on the same Roles mod: `sellAllowance` caps
  what may be sold across every token in `sell`, `buyAllowance` what may be
  bought across every token in `buy`. Either one can be set on its own. Name
  the native token by the zero address: selling it wraps it first, since CoW
  only sells ERC20s.
- `transfer()` allows sending tokens to the addresses it names, optionally
  capped by an allowance declared on the same Roles mod. Pass the zero address
  to allow sending the native token, on the role's own chain only: it cannot
  be bridged, so bridge the wrapped token instead. `bridge` names destinations
  on other chains, sent over Across: each target pins both the recipients and the tokens
  they may receive there. A target takes its chain from its recipient nodes, or
  name one with `chain` when the recipients are plain addresses. Tokens without
  an Across route to a target are skipped, the same way the app skips them —
  routes change between writing a spec and deploying it — but a target nothing
  can reach at all is refused at deploy rather than deployed half-working. A
  transfer bridges to each chain once: every recipient of a target may receive
  every token it names, so recipients that receive other tokens on the same
  chain get a transfer of their own. `transfer()` throws on a second target for
  a chain, and on `to` recipients that live on different chains; `push()`
  throws on `to` recipients off the role's chain, and on a bridge to it.
- `defikit` allows common interactions with popular DeFi protocols, such as
  depositing into Aave, without working out the contracts and calls yourself.
  The actions come from [DeFi Kit](https://kit.kpk.io), a catalog of DeFi
  protocols and actions maintained by kpk. Pick one as
  `defikit.<protocol>.<action>()`; your editor completes the protocols, actions
  and parameters. They are typed after the catalog for Ethereum, and other
  chains offer fewer of them. Zodiac fetches the permissions behind an action
  from DeFi Kit when you deploy, so there is nothing else to install.
- `custom()` labels a bag of plain `allow`-kit permissions — everything the
  other helpers don't cover. It takes permissions, not other actions.

Every helper takes a `label`. The label names the action in Zodiac and never
reaches the chain. A bare permission with no enclosing helper stays valid, but
it has nowhere to appear in the app beyond the targets it allows.

An allowance is declared as a plain object and handed to the Roles mod's
`allowances`:

```ts
const usdc_payouts = {
  key: 'usdc_payouts',
  refill: 10_000n * 10n ** 6n, // added each period
  maxRefill: 10_000n * 10n ** 6n, // cap the balance refills to
  period: 60n * 60n * 24n, // seconds
  balance: 10_000n * 10n ** 6n, // starting balance
  timestamp: 0n,
  decimals: 6, // shows the amounts as 10,000 USDC in Zodiac
}
```

The amounts are raw integers in the token's smallest unit, and the Roles mod
meters them as such. `decimals` is optional and never reaches the chain: it
tells Zodiac which unit to show the amounts in. Without it, Zodiac uses the
decimals of the token an action caps. Every Roles mod carrying a policy may
give an allowance its own amounts, but has to declare the same `decimals` for
it, or none.

Because the chain compares raw amounts, an allowance only works as one budget
over tokens with the same decimals. Shared between USDC (6) and DAI (18), a
budget of 10,000 DAI would let 10,000,000,000,000,000 USDC through. Give tokens
of different decimals an allowance each.

Allowance keys are plain labels — `key: 'usdc_payouts'` on the declaration, and
`allowance: usdc_payouts` on the transfer, which reads the key off it. They are
encoded to bytes32 when the constellation is deployed, so nothing calls
`encodeKey` by hand. The same holds where an `allow`-kit permission draws on an
allowance: `c.withinAllowance('usdc_payouts')` on a parameter, or
`{ send: true, etherWithinAllowance: 'eth_budget' }` and
`{ callWithinAllowance: 'daily_calls' }` in its options. Allowance and role
keys consist of 1 to 31 letters, digits, underscores or hyphens.

Tokens are named by address, not by symbol. A `transfer()` recipient may also
be a node, which stands for the address it lives at. A node created in the
same deployment has no address yet, so it is sent as a reference and its
address substituted at deploy, the way a Roles mod names its `target` — it has
to be part of the `push()`. A `bridge` recipient lives on another chain, where
this constellation cannot reference it, so it has to exist already.

### Showing accounts and roles in the Zodiac app

A constellation deploys whatever it describes, but only what you mark shows up
in the Zodiac app for the rest of your org:

- **`vault: true`** on a Safe lists it under **Vaults**.
- **`policy`** on a role lists it under **Policies**, labelled as given, so
  everyone in your org can see what it permits right in the app. A
  `description` is optional. In a project started with
  `npm create @zodiaceco`, export both from the role's folder:

  ```ts
  // constellation/roles/treasury_ops/index.ts
  export const policy = 'Treasury Ops'
  export const description = 'Day-to-day treasury operations'
  ```

  The role key (`treasury_ops`) is the policy's identity and its on-chain role
  key, so renaming the label changes nothing on chain. Every Roles mod carrying
  the key has to grant it the same way, and no two of them may act for the
  same Safe. Allowances are not shared between them: each Roles mod tracks its
  own balances, so a policy on three vaults has three budgets of every
  allowance it uses.

### Pushing the constellation

The `push()` function takes all nodes and sends them to the Zodiac API. Pass either a named object (keys become refs) or an array:

```ts
import { push } from '@zodiaceco/sdk'

await push({ ggDao, ggDaoRoles, newSafe, newRoles })
```

All referenced nodes must be included in the `push()` call.

A node's ref is how the app follows it from one revision to the next, so
renaming its export would make it a different node. To keep its identity
independent of the name it is exported under, declare the ref on the node —
it wins over the key, and is never pushed as state:

```ts
export const mainTreasury = eth.safe['Treasury']({ ref: 'treasury' })
```

Refs are unique within a constellation.

By default, `push()` creates an API client from the `ZODIAC_API_KEY` environment variable. You can pass a custom client:

```ts
await push({ ggDao, newRoles }, { api: new ApiClient({ apiKey: '...' }) })
```

Zodiac shows each constellation's source, the place its code lives, and links
to it. `zodiac push` sends the web page of the git repository the entrypoint is
checked out from, so a push from a clone of `git@github.com:org/repo.git` shows
up as `org/repo`. The remote's credentials never leave your machine. In a
GitHub workflow the repository the workflow runs for is sent instead. To name a
different source, set `ZODIAC_SOURCE` or pass `--source <url>`; when calling
`push()` yourself, pass `{ source }`. A push that names no source keeps the one
Zodiac already holds. Along with the source, `zodiac push` sends the commit the
entrypoint is checked out at (`GITHUB_SHA` in a workflow); set `ZODIAC_COMMIT`,
pass `--commit <sha>` or `{ commit }` to name another. A workflow can also push
without an API key, see [Pushing from GitHub Actions](#pushing-from-github-actions).

When Zodiac refuses a constellation as it stands — a policy it could not hold,
a key it cannot encode — `push()` rejects with a `ConstellationRejectedError`
that lists every issue, starting at the node you pushed. `zodiac push` prints
it like this:

```
Zodiac refused the constellation "Production". Some policies of this constellation cannot be held in Zodiac:
  • opsRoles ("Ops Roles") › roles › treasury_ops › policy: "Treasury Ops" is a policy on another Roles modifier. Mark this role as that policy too.
```

### Planning the deployment

`plan()` takes the nodes a push takes and returns the transactions that
deploying them would take. Zodiac plans them as it does in the app, but stores
and sends nothing:

```ts
import { plan } from '@zodiaceco/sdk'

const [{ accounts, transactions }] = await plan(
  { ggDao, ggDaoRoles },
  { setupSafe: '0x…' }
)
```

- `transactions` lists, in the order they have to land, who sends which calls.
  The calls of one transaction are meant to land together, so a Safe sends them
  as one batch.
- `accounts` holds every node with the address it will have.
- `setupSafe` is the account that deploys new nodes, and their addresses can
  depend on it. It defaults to your personal Safe; an organization API key or a
  GitHub workflow has to name it, even if only existing accounts change.

A plan is the difference to the latest state of the live chain, so it goes out of
date when the accounts change. It also knows nothing of a deployment of the same
constellation that is pending in the app.

To test against the accounts as Zodiac would deploy them, send the calls to a
fork of the latest block, impersonating each `from`. Do so before anything else
acts as one of the new accounts: an address that has sent a transaction can no
longer be deployed to.

## Mandate API

> [!WARNING]
> Mandates are not production ready. Their API, the CLI commands and what
> Zodiac stores for them will change in breaking ways, without notice and
> without a major version bump. Do not rely on them yet.

A mandate says how the vaults of a workspace are meant to be invested: the
sleeves it is split into, the classes of assets each sleeve holds and the share
each class is planned to take, and the tokens that belong to each class. Pushing
a mandate needs an **organization** API key (`zodiac init` asks which kind to
mint).

```ts
// mandates/index.ts
import { mandate } from '@zodiaceco/sdk'

export const treasury = mandate({
  workspace: 'GG',
  label: 'Treasury',
  chain: 1,
  screeningThreshold: 10_000,
  vaults: ['GG DAO'], // vault labels from `pull-org`, or addresses
  sleeves: {
    liquidity: {
      label: 'Liquidity',
      classes: {
        stables: { label: 'Stablecoins', planPercent: 60 },
      },
    },
    growth: {
      label: 'Growth',
      classes: {
        majors: { label: 'Majors', planPercent: 40 },
      },
    },
  },
  counterparties: {
    circle: { label: 'Circle' },
  },
  assets: [
    {
      address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      label: 'USDC',
      class: 'stables',
      counterparty: 'circle',
    },
    {
      address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      label: 'WETH',
      class: 'majors',
    },
  ],
})
```

Sleeves, classes and counterparties are identified by the keys they are
declared under, and assets name their class and counterparty by those keys,
checked as you type. A class key is unique across the whole mandate. `vaults`
completes with the vaults of the workspace on the mandate's chain.

### Caps and floors

A cap is the most the assets of some classes may make up of the whole mandate
(`measuredAgainst: 'vault'`) or of one of its sleeves. A floor is the least they
must be worth, in USD. Zodiac monitors them and alerts on them, but does not
enforce them. Both name their classes and sleeves by key, and leaving out
`classes` covers every class. Caps and floors are keyed by ref, and a cap and a
floor cannot share a key.

```ts
export const treasury = mandate({
  // …
  nearCapLimitPercent: 90, // a cap of 30% is near its limit from 27% on
  nearFloorLimitPercent: 110, // a floor of $1M is near its limit up to $1.1M
  vaults: ['GG DAO', { vault: 'Ops', countsTowardCaps: false }],
  caps: {
    perIssuer: {
      label: 'Per stablecoin issuer',
      classes: ['stables'],
      groupBy: 'counterparty', // or 'asset'; leave it out to cap the classes together
      measuredAgainst: 'liquidity',
      maxPercent: 30,
      exemptOwnProducts: true,
    },
  },
  floors: {
    buffer: {
      label: 'Liquidity buffer',
      classes: ['stables'],
      minUsd: 1_000_000,
    },
  },
})
```

Every cap and floor must say when it is near its limit, either with its own
`nearLimitPercent` or through the mandate's `nearCapLimitPercent` /
`nearFloorLimitPercent`. A vault with `countsTowardCaps: false` still counts
toward the mandate's value, but its holdings are left out of caps and floors.

### Pushing mandates

`zodiac mandate push` imports `mandates/index.ts` and pushes every named
export, each under its **export name as the mandate's ref**. The ref is what
identifies a mandate within its workspace: pushing the same ref again updates
that mandate (its label can change), and renaming the export creates a new
one. A mandate cannot move to another chain, and a vault is governed by one
mandate at most.

To keep a mandate's identity independent of its export name, declare its
`ref`, which wins over the name it is pushed under:

```ts
export const mainTreasury = mandate({ ref: 'treasury', workspace: 'GG', ... })
```

`pushMandates()` then also takes a list, as long as every mandate in it
declares its ref. Refs are unique within a workspace.

Because a renamed export creates a mandate rather than updating its old one,
`zodiac mandate push` asks before creating any mandate, and points out an
existing mandate with the same label as one it was likely renamed from.
Without a terminal to ask in, as in CI, a push that would create a mandate is
refused unless it passes `--yes`. A dry run says which mandates it would
create.

Every version records where it came from, so a push names its `source` and
`commit`. The CLI finds them the way it finds a constellation's source:
`ZODIAC_SOURCE` / `ZODIAC_COMMIT`, then a GitHub workflow's repository and
`GITHUB_SHA`, then the git checkout of the entrypoint. It warns when the
checkout holds uncommitted changes, as the version would then not match its
commit. Pushing what the latest version already says creates no version.

```ts
import { pushMandates } from '@zodiaceco/sdk'

const results = await pushMandates({ treasury }, { source, commit })
// [{ ref: 'treasury', id, url, version, changed, verified }]
```

`checkMandates()` has Zodiac check mandates exactly as a push would, without
storing anything, and `specifyMandates()` returns the payloads without sending
them. When Zodiac refuses a mandate, a `MandateRejectedError` names each issue
the way the mandate declares it:

```
Zodiac refused the mandate treasury ("Treasury"). Some vaults of this mandate are governed by another mandate:
  • vaults › "GG DAO": 0xcccc… is governed by the mandate "Ops" (ops) already
```

`zodiac mandate list` prints the mandates of every workspace, or of one with
`--workspace <name>`.

### Pushing from GitHub Actions

A GitHub workflow can push constellations and mandates without an API key. It
proves which repository and commit it runs for with the OIDC token GitHub gives
each run, and Zodiac trades that token for a short-lived one of the
organization that trusts the repository. Mandate versions and constellation
revisions pushed this way show as verified.

```sh
zodiac init github
```

writes two workflows. `.github/workflows/zodiac.yml` runs only on pushes to
the default branch and pushes the constellations and mandates, so they only
change once a change has been reviewed and merged.
`.github/workflows/zodiac-check.yml` runs on pull requests and only has Zodiac
check them (`--dry-run`). The workflows push what the project has an
entrypoint for, at `constellation/index.ts` and `mandates/index.ts`, and the
mandates when it has neither. Both use the
organization your config's `organizationId` names. If the config doesn't name one yet, `zodiac init
github` takes it from `--organization <id>`, the organization `pull-org`
pulled, or the one your API key belongs to. It then writes a new config with
the ID, or prints the line to add to the config you have. An admin of the
organization then adds the repository under **Organization settings → Trusted
publishers**.

In a GitHub Actions job that may request an OIDC token
(`permissions: id-token: write`), the CLI exchanges that token when no API key
is set. It uses the config's `organizationId`, which `ZODIAC_ORGANIZATION_ID`
overrides. A push then
takes its source and commit from the token: `--source` and `--commit` may only
repeat them. An API key that is set still wins.

Scripts that push with `push()` or `pushMandates()` exchange the token
themselves:

```ts
import { exchangeGitHubOidcToken } from '@zodiaceco/sdk'

const { token, source, commit } = await exchangeGitHubOidcToken({
  organizationId: '3f1c2b7e-…',
})

await push({ dao, roles }, { apiKey: token, source, commit })
await pushMandates({ treasury }, { apiKey: token, source, commit })
```

## CLI reference

```
Usage: zodiac [options] [command]

Zodiac SDK CLI – pull org data and contract ABIs, push constellations and mandates

Options:
  -V, --version        output the version number
  -c, --config <path>  path to the config file (default: "zodiac.config.ts")
  -h, --help           display help for command

Commands:
  create [directory]   Start a constellation project, like `npm create @zodiaceco`
  init                 Authorize this directory with a Zodiac org. Opens a browser to mint an API key and writes it to .env (asks for a personal or organization key).
  init github          Write a GitHub workflow that pushes the constellations and mandates with the run's OIDC token (--organization <id>, --force to replace an existing workflow)
  pull-org             Fetch Zodiac users and accounts, generate TypeScript types
  pull-contracts       Fetch contract ABIs, generate typed permissions kit. Needs no API key (--module <file> to export the types instead of augmenting the global AllowKit)
  pull                 Fetch Zodiac org and contracts ABI, generate SDK functions
  push [entrypoint]    Push the nodes an entrypoint exports and open them for review (--no-open to skip the browser, --source <url> to name where they are defined, --commit <sha>, --dry-run to print what would be pushed and have Zodiac check it)
  mandate push [entrypoint]  Push the mandates an entrypoint exports, each under its export name as ref (--no-open, --source <url>, --commit <sha>, --dry-run, --yes to create new mandates without asking)
  mandate list         List the mandates of your workspaces (--workspace <name> for one)
  help [command]       display help for command
```

`zodiac push` imports the entrypoint (`constellation/index.ts` by default),
pushes every named export as a node, and prints where each constellation can be
reviewed. When Zodiac refuses a constellation, it prints what was refused and
exits with code 1. `--dry-run` prints the specification of each constellation
instead of pushing it, and has Zodiac check it exactly as it checks a push,
permissions included, without storing anything. What Zodiac refuses is printed
the same way, with exit code 1. Without an API key, a dry run only prints.

A project whose entrypoint relies on globals it sets up itself runs that setup
first and then calls the same command:

```ts
import './globals'
import { pushEntrypoint } from '@zodiaceco/sdk/cli/push'

await pushEntrypoint({ entrypoint: process.argv[2] })
```

The CLI runs on Node.js 22 or later and on Bun. It loads `zodiac.config.ts`
and the entrypoint itself, so TypeScript and extensionless imports such as
`./roles` work under either, with nothing else to install.
