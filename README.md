# Zodiac SDK

Describe your organization's onchain accounts and permissions in TypeScript, and let [Zodiac](https://www.zodiac.eco) deploy them.

You declare which Safes you want, who owns them, and who else may do what with them. The SDK sends that description to the Zodiac app, which compares it with what is onchain and prepares the transactions. You review and sign them there. Nothing changes onchain before that.

## The terms used here

| Term              | What it is                                                                                                                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Safe**          | A [smart account](https://safe.global) that holds your assets. Its owners sign its transactions, and the _threshold_ says how many of them have to.                                           |
| **Roles mod**     | Short for [Roles Modifier](https://docs.zodiac.eco/developers/roles): a contract attached to a Safe that lets chosen people or bots act for it without the owners' signatures, within limits. |
| **Role**          | A set of permissions on a Roles mod, and the _members_ who may use them. The app shows a role as a _policy_ if you [mark it as one](#showing-accounts-and-roles-in-the-zodiac-app).           |
| **Allowance**     | A budget that permissions draw on, such as 10,000 USDC a day.                                                                                                                                 |
| **Delay mod**     | Short for [Delay Modifier](https://docs.zodiac.eco/developers/delay): a contract that holds transactions back for a while before they can be executed.                                        |
| **Constellation** | The accounts you describe together, and how they are connected. It belongs to one workspace and one chain.                                                                                    |
| **Node**          | One account in a constellation: a Safe, a Roles mod or a Delay mod.                                                                                                                           |
| **Workspace**     | A group of accounts within your org in the Zodiac app. A Safe listed there is a _vault_.                                                                                                      |
| **Personal Safe** | The Safe that each member of an org [gets from Zodiac](https://docs.zodiac.eco/guides/personal-safe). Permissions go to it rather than to the member's wallet.                                |

The [Zodiac docs](https://docs.zodiac.eco/developers/concepts) explain how these contracts work together.

## Start a new project

```bash
npm create @zodiaceco@latest my-org
```

This is the quickest way to start. It sets up a project in `my-org` from the [template](./create/templates/constellation), with an example on Ethereum to edit, installs its dependencies and, if you like, connects it to your Zodiac org. `pnpm dlx @zodiaceco/create`, `bunx @zodiaceco/create` and `zodiac create` work the same. See [`@zodiaceco/create`](./create) for its options.

To add the SDK to a project you already have, read on.

## Getting started

### 1. Install

```bash
npm install @zodiaceco/sdk
```

This also installs the `zodiac` command. Run it with `npx zodiac`, or as `zodiac` in the scripts of your `package.json`.

### 2. Connect the project to Zodiac

```bash
npx zodiac init
```

This opens your browser, where you sign in, pick your org and approve a new API key. If you don't have a Zodiac account yet, you can sign up on the way. The key is written to `.env` in your project root. **Add `.env` to your `.gitignore`**: anyone who has the key can use it.

`zodiac init` first asks which kind of key to create:

- **Personal** (the default): acts as you and stops working when you leave the
  org. Revoke it under
  [app.zodiac.eco/profile/api-keys](https://app.zodiac.eco/profile/api-keys).
- **Organization** (org admins only): belongs to the org rather than to a
  person, so it keeps working after its creator leaves. Revoke it under
  [app.zodiac.eco/admin/api-keys](https://app.zodiac.eco/admin/api-keys).

Without a terminal to answer in, such as in CI, it creates a personal key.

### 3. List the contracts you use

`zodiac init` also writes a `zodiac.config.ts`, or prints the `organizationId`
line to add if you already have one. Under `contracts`, list the contracts your
roles should be allowed to call, by chain and under a name of your choice:

```ts
import { defineConfig } from '@zodiaceco/sdk/cli/config'

export default defineConfig({
  organizationId: '3f1c2b7e-…',
  contracts: {
    eth: {
      weth: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
    },
  },
})
```

Commit this file. The organization ID is not a secret.

### 4. Pull

```bash
npx zodiac pull
```

This fetches your org's users and accounts and the ABIs of your contracts, and generates types from them in `.zodiac/`. Your editor can then complete the names of your accounts, users and contract functions. Add `.zodiac/` to your `.gitignore` too.

### 5. Describe your accounts

Create `constellation/index.ts`. This one declares a new Safe, and a role that
may wrap and unwrap ETH for it:

```ts
import { allow, constellation } from '@zodiaceco/sdk'
import { custom } from '@zodiaceco/sdk/actions'

const eth = constellation({
  workspace: 'Default workspace', // the name of your workspace in Zodiac
  label: 'Treasury setup',
  chain: 1, // Ethereum
})

export const treasury = eth.safe['Treasury']({
  nonce: 0n,
  threshold: 1,
  owners: ['0x…'], // who signs for the Safe
  modules: [eth.roles['Treasury Roles']], // lets the Roles mod act for the Safe
})

export const treasuryRoles = eth.roles['Treasury Roles']({
  nonce: 0n,
  target: treasury,
  roles: {
    treasury_ops: {
      members: ['0x…'], // who may use the role
      permissions: [
        custom({
          label: 'Wrap and unwrap ETH',
          permissions: [
            allow.eth.weth.deposit({ send: true }), // may send ETH along
            allow.eth.weth.withdraw(),
          ],
        }),
      ],
    },
  },
})
```

### 6. Push, review and deploy

```bash
npx zodiac push
```

This sends everything the file exports to Zodiac and opens a page where you see what would change onchain. Deploy it from there by signing the transactions. To only check your code, run `npx zodiac push --dry-run`.

From then on, edit the code and push again.

## How changes reach the chain

Your setup exists in three places: your code, Zodiac, and the chain. Each step moves it in one direction:

```
your code  ──push──▶  Zodiac (revisions)  ──deploy (in the app)──▶  chain
your code  ◀──pull──  Zodiac  ◀──────────────indexing────────────  chain
```

**`pull` only reads.** It fetches your org's users and the accounts that exist onchain into `.zodiac/`. Accounts come with their current owners, threshold and roles, so that you can look them up in your editor. They don't become part of what your code declares.

**`push` stores a proposal in Zodiac and changes nothing onchain.** Each push that changes something is the constellation's next _revision_, and you get a link to review it. Pushing again before you deploy replaces the waiting revision.

A push only covers what your code declares. `eth.safe['Treasury']` on its own just refers to the Safe, while `eth.safe['Treasury']({ threshold: 3 })` sets its threshold and leaves everything else alone. If someone adds an owner in the app, your next push doesn't undo that unless your code lists the owners. The same goes for a Roles mod: roles and allowances you don't mention stay as they are. To remove one, set its key to `null`.

**You deploy in the app.** The review page shows the difference between the revision and the chain, and the transactions to sign. The address of a new account depends on the personal Safe of whoever deploys it, so until then your colleagues may see a different address than you do. A constellation goes from Draft to Pending to Deployed, and back to Draft with the next push.

**Then pull again.** Once the new accounts are onchain, `pull` includes them, and you can refer to them by name (`eth.safe['New Safe']`) instead of declaring them with a `nonce`. Pull before every push, for example with a script that runs `zodiac pull && zodiac push`, as in projects made from the template. Otherwise your code may still declare an account as new that is already deployed, and a colleague who deploys that revision creates a second one. If your code has to keep the full declaration, for example because you push it to several orgs, add the account's `address` (see [Binding by address](#binding-by-address)).

## Constellation API

`constellation()` is where every description starts. It returns an object, called `eth` in the examples below, with which you declare Safes, Roles mods and Delay mods and refer to the users of your org:

```ts
import { constellation } from '@zodiaceco/sdk'

const eth = constellation({
  workspace: 'GG', // the name of a workspace in your org
  label: 'Production', // the name of this constellation
  chain: 1, // the chain ID, here Ethereum
})
```

To cover several chains or workspaces, call `constellation()` once for each. One file can export nodes of all of them, and `zodiac push` opens a review page for each constellation. A node can refer to an account of another constellation on its own chain: it then stands for the account's address.

### Referencing existing accounts

Write the name of an account in brackets to refer to it. This works for the vaults of the workspace and for accounts deployed from an earlier push, and your editor completes the names:

```ts
// An existing Safe, Roles mod and Delay mod
const ggDao = eth.safe['GG DAO']
const ggDaoRoles = eth.roles['GG DAO Roles']
const ggDaoDelay = eth.delay['GG DAO Timelock']

// The same Safe with a change: call it with the fields to set
const ggDaoOverridden = eth.safe['GG DAO']({ threshold: 5 })
```

A name only counts on the constellation's own chain. If there is a `Treasury` on Ethereum but none on Gnosis, then `Treasury` is a new account in a constellation on Gnosis.

### Creating new accounts

Use a name that doesn't exist yet to declare a new account. Your editor reports required fields that are missing:

- **Safe**: `nonce`, `threshold` and `owners`
- **Roles mod**: `nonce` and `target`
- **Delay mod**: `nonce`, `target`, `cooldown` and `expiration`

The `nonce` is a number you choose. It goes into the account's address, so give each new account of the same kind and setup its own. The `target` is the Safe that the mod acts for. For the mod to act, the Safe has to list it in its `modules`. A mod's `owner`, who may change its settings, and its `avatar`, the Safe whose assets it moves, default to the `target`.

```ts
// New Safe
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

Add an `address` to say exactly which account you mean. The account then counts as existing: every other field is optional, and what you leave out stays as it is onchain. There are two uses for this.

**Accounts that are onchain but not in your workspace** need nothing but the address:

```ts
const existing = eth.safe['Existing Safe']({
  address: '0x88A51CcB262d04B334065Ad425928dF79c4CB7d7',
})
```

**Accounts you deployed from this code** can keep their full declaration. Without the address, the declaration would give a different account to everyone else who deploys it, and in every other org:

```ts
const newSafe = eth.safe['New Safe']({
  address: '0x90f45a22589f2fa420c1be7e2446ba209b01cfa1',
  nonce: 0n,
  threshold: 2,
  owners: [eth.user['Alice Sample']],
})
```

### Delay mods

A Delay mod holds back every transaction sent through it until `cooldown` seconds have passed, which leaves time to notice and stop it. After that, the transaction can be executed for `expiration` seconds, or at any time if that is `0n`.

`modules` lists the accounts that may send transactions through the Delay mod. The list is complete: accounts you leave out lose that right. In this example, what the role does only reaches the Safe two days later:

```ts
const timelock = eth.delay['Treasury Timelock']({
  nonce: 0n,
  target: ggDao,
  cooldown: 172800n, // two days
  expiration: 0n, // never expires
  modules: [ggDaoRoles],
})

// Let only the Delay mod act for the Safe: this list is complete too
const treasury = eth.safe['GG DAO']({ modules: [timelock] })

// Send what the roles do through the Delay mod instead of directly to the Safe
const delayedRoles = eth.roles['GG DAO Roles']({ target: timelock })
```

### Circular references between new nodes

Two new accounts often need each other: the Safe lists the Roles mod in its `modules`, and the Roles mod has the Safe as its `target`. Refer to the one that is declared later by its name:

```ts
const safe = eth.safe['New Safe']({
  nonce: 0n,
  threshold: 1,
  owners: [eth.user['Alice Sample']],
  // Declared below
  modules: [eth.roles['New Roles']],
})

const roles = eth.roles['New Roles']({
  nonce: 0n,
  target: safe,
})
```

Both have to be part of the push, so export both.

### Referencing users

`eth.user` stands for the members of your org, by name. It gives you the address of their personal Safe on the constellation's chain, which you can use as an owner or a role member:

```ts
const aliceAddress = eth.user['Alice Sample']
```

### Allowing contract calls

`allow` builds permissions for the contracts in your `zodiac.config.ts`. It has
an entry for each of them, by chain and name, with the functions that the
contract has. `c` holds the conditions you can put on their parameters:

```ts
import { allow, c } from '@zodiaceco/sdk'

// May call deposit(), and send ETH along
allow.eth.weth.deposit({ send: true })

// May call withdraw(), for at most 1 WETH at a time
allow.eth.weth.withdraw(c.lte(10n ** 18n))
```

After changing the contracts in the config, run `zodiac pull-contracts` to
update it.

### Describing what a role may do

A role has `members` and `permissions`. For common actions there are helpers,
so that you don't have to list the contract calls yourself:

```ts
import { allow, constellation } from '@zodiaceco/sdk'
import { swap, transfer, custom, defikit } from '@zodiaceco/sdk/actions'

// Tokens are named by address
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const DAI = '0x6B175474E89094C44Da98b954EedeAC495271d0F'
const WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
const GNOSIS_USDC = '0x2a22f9c3b484c3629090FeED35F17Ff8F88f76F0'

// For a recipient on another chain
const gno = constellation({ workspace: 'GG', label: 'Gnosis', chain: 100 })

const treasuryRoles = eth.roles['GG Treasury Roles']({
  nonce: 0n,
  target: ggTreasury,
  allowances: { usdc_payouts }, // declared below
  roles: {
    treasury_ops: {
      members: [eth.user['Alice Sample']],
      permissions: [
        swap({ label: 'Rebalance stables', sell: [USDC, DAI], buy: [WETH] }),

        transfer({
          label: 'Grant payouts',
          tokens: [USDC],
          to: [eth.safe['Grants Safe']],
          bridge: [{ to: [gno.safe['Ops Safe']], receive: [GNOSIS_USDC] }],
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

Zodiac works out the contract calls behind the helpers when you deploy, not when
you push.

Each helper covers a different kind of action:

- `swap()` allows trading the tokens in `sell` for those in `buy` on
  [CoW Swap](https://cow.fi). To limit the amounts, pass an allowance as
  `sellAllowance`, which caps what may be sold across all tokens in `sell`, as
  `buyAllowance`, which does the same for `buy`, or both. For the chain's native
  token, such as ETH, use the zero address. It is wrapped before it is sold,
  since CoW Swap only sells ERC-20 tokens.
- `transfer()` allows sending tokens to the addresses in `to`. An `allowance`
  limits the amounts, and the zero address again stands for the native token.
  All recipients in `to` have to be on the role's own chain.

  `bridge` allows sending to recipients on other chains, through
  [Across](https://across.to). Each entry lists the recipients on one chain and
  the tokens they may receive there:
  - Pass `chain` if the recipients are plain addresses. Otherwise, it is taken
    from the accounts.
  - Use one entry per chain. Every recipient in it may receive every token in
    it. If some should receive other tokens, add a second `transfer()`.
  - The native token can't be bridged. Bridge the wrapped token instead.
  - Tokens that Across can't bridge to that chain are skipped. If none can be
    bridged, the deployment is refused.

- `defikit` allows common interactions with popular DeFi protocols, such as
  depositing into Aave, without working out the contracts and calls yourself.
  The actions come from [DeFi Kit](https://kit.kpk.io), a catalog of DeFi
  protocols and actions maintained by kpk. Pick one as
  `defikit.<protocol>.<action>()`; your editor completes the protocols, actions
  and parameters. They are typed after the catalog for Ethereum, and other
  chains offer fewer of them. Zodiac fetches the permissions behind an action
  from DeFi Kit when you deploy, so there is nothing else to install.
- `custom()` is for everything else. It takes permissions built with `allow` and
  puts them under one label.

The `label` is the name shown in Zodiac and isn't stored onchain. You can also
put `allow` permissions into the list without a helper, but then the app can't
show them under a name.

### Allowances

An allowance is a budget that refills over time. Declare it as an object, add it
to the `allowances` of the Roles mod, and pass it to the actions that should draw
on it:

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

Amounts are whole numbers in the token's smallest unit, so 10,000 USDC is
`10_000n * 10n ** 6n`. `decimals` is optional and only tells Zodiac how to show
them. Without it, Zodiac uses the decimals of the token that the action limits. If
several Roles mods have the same policy, they may give an allowance different
amounts, but the `decimals` have to be the same in all of them.

Only share an allowance between tokens with the same decimals, because the chain
compares the plain numbers. With one budget for USDC (6 decimals) and DAI (18
decimals), 10,000 DAI would be the same number as 10,000,000,000,000,000 USDC.

Permissions built with `allow` can draw on an allowance too, by its key:

- `c.withinAllowance('usdc_payouts')` on a parameter limits its amount
- `{ send: true, etherWithinAllowance: 'eth_budget' }` limits the ETH sent along
- `{ callWithinAllowance: 'daily_calls' }` limits the number of calls

The keys of allowances and roles consist of 1 to 31 letters, digits, underscores
or hyphens.

### Showing accounts and roles in the Zodiac app

Everything in a constellation gets deployed, but the rest of your org only sees
in the Zodiac app what you mark:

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

  Zodiac recognizes the policy by the role's key (`treasury_ops`), so you can
  change the label at any time. To give several vaults the same policy, use the
  same key on a Roles mod for each of them. The permissions then have to be the
  same everywhere. Each Roles mod counts its allowances separately, so a policy
  on three vaults has three budgets of every allowance it uses.

### What a constellation is made of

A constellation is made of the nodes you push. A node you only refer to,
without pushing it, is an account outside of it and stands for its address. A
new node has no address before it is deployed, so a node that refers to one has
to be pushed together with it.

```ts
const ggDao = eth.safe['GG DAO'] // not pushed: sent as its address

export const newRoles = eth.roles['New Roles']({ nonce: 0n, target: ggDao })
```

Of a node you push, the constellation decides only what you declare (see
[How changes reach the chain](#how-changes-reach-the-chain)). Once a deployment
lands, Zodiac records the pushed nodes as the constellation's accounts, under
the names you gave them, and Safes with `vault: true` as vaults of the
workspace.

**Managed from code.** A Safe you push that is a vault of the workspace is
managed by the constellation once the deployment lands, whether or not the
deployment changed it. Its name then comes from your code, and its owners and
threshold from what the deployment left on chain. `vault: true` only decides
whether a Safe is listed as a vault. A policy is
managed by the constellation once a deployment writes its role to a Roles mod.

The app marks both as managed from code and links to the constellation. It
doesn't let anyone edit there what the code defines, such as a vault's owners
and threshold, or a policy's members and permissions: change them in your code
and push. Deploying a constellation that takes over a vault or policy from the
app or from another constellation says so before you sign. A vault you stop
pushing goes back to the app as it is. A policy stays with the constellation as
its last deployment left it, so the app and the code never both write the same
role.

### Pushing the constellation

`zodiac push` pushes every named export of `constellation/index.ts`. To push from a script of your own, call `push()` with the nodes:

```ts
import { push } from '@zodiaceco/sdk'

await push({ ggDao, ggDaoRoles, newSafe, newRoles })
```

`push()` uses the API key in the `ZODIAC_API_KEY` environment variable, or the
one you pass:

```ts
await push({ ggDao, newRoles }, { apiKey: '…' })
```

**Renaming exports.** Zodiac recognizes a node from one push to the next by its
export name, so a renamed export counts as a different node. To be able to rename
it, give the node a `ref` of its own, which is then used instead. It has to be
unique within the constellation:

```ts
export const mainTreasury = eth.safe['Treasury']({ ref: 'treasury' })
```

**Link to your code.** Zodiac shows where the code of a constellation lives, and
links to it. `zodiac push` takes the repository and the commit from git, without
any credentials in the remote's URL, or from the workflow when it runs on GitHub.
To set them yourself, use `--source <url>` and `--commit <sha>`, or the
environment variables `ZODIAC_SOURCE` and `ZODIAC_COMMIT`. `push()` only sends
what you pass as `{ source, commit }`. Without a source, Zodiac keeps the one it
has.

**Errors.** When Zodiac can't accept a constellation, `push()` throws a `ConstellationRejectedError`
that lists every issue and where it is. `zodiac push` prints it like this:

```
Zodiac refused the constellation "Production". Some policies of this constellation cannot be held in Zodiac:
  • opsRoles ("Ops Roles") › roles › treasury_ops › policy: "Treasury Ops" is a policy on another Roles modifier. Mark this role as that policy too.
```

### Planning the deployment

`plan()` tells you which transactions a deployment would take, for example to
test your setup on a fork. It takes the same nodes as `push()`. Zodiac plans the
transactions as it does in the app, but stores and sends nothing:

```ts
import { plan } from '@zodiaceco/sdk'

const [{ accounts, transactions }] = await plan(
  { ggDao, ggDaoRoles },
  { setupSafe: '0x…' }
)
```

- `transactions` lists who has to send which calls, in order. The calls of one
  transaction belong together, so a Safe sends them as one batch.
- `accounts` holds every node with the address it will have.
- `setupSafe` is the account that deploys new nodes, and their addresses can
  depend on it. It defaults to your personal Safe; an organization API key or a
  GitHub workflow has to name it, even if only existing accounts change.

A plan starts from the current state of the live chain, so make a new one when
the accounts have changed. It doesn't take into account deployments that are
still pending in the app.

To test against the accounts as Zodiac would deploy them, fork the latest block
and send the calls there, impersonating each `from`. Do this before your test
sends anything from one of the new accounts, because nothing can be deployed to
an address that has already sent a transaction.

## Pushing from GitHub Actions

Let a GitHub workflow push whenever a change is merged, so that your org's setup
only changes through reviewed pull requests. To set this up, run

```sh
npx zodiac init github
```

It writes two workflows:

- `.github/workflows/zodiac-check.yml` runs on pull requests and has Zodiac check
  the code, without pushing it.
- `.github/workflows/zodiac.yml` runs when the default branch changes, and pushes.

An admin of your org then has to add the repository under **Organization settings
→ Trusted publishers**.

The workflows need no API key. GitHub gives each run a token that proves which
repository and commit it runs for (an OIDC token), and Zodiac exchanges it for a
short-lived token of your org. What is pushed this way shows as verified in
Zodiac.

The workflows use the `organizationId` in your config. If there is none yet,
`zodiac init github` takes it from `--organization <id>`, from your last pull or
from your API key, and writes it to a new config or prints the line to add. They
push what your project has: the constellations in `constellation/index.ts`, the
[mandates](#mandate-api) in `mandates/index.ts`, or both.

To use the CLI in a workflow of your own, give the job
`permissions: id-token: write` and set no API key, since a key would be used
instead. `ZODIAC_ORGANIZATION_ID` overrides the organization of the config. The
source and commit come from GitHub's token, so `--source` and `--commit` can't
name others.

Scripts that call `push()` or `pushMandates()` exchange the token themselves:

```ts
import { exchangeGitHubOidcToken } from '@zodiaceco/sdk'

const { token, source, commit } = await exchangeGitHubOidcToken({
  organizationId: '3f1c2b7e-…',
})

await push({ dao, roles }, { apiKey: token, source, commit })
await pushMandates({ treasury }, { apiKey: token, source, commit })
```

## Mandate API

> [!WARNING]
> Mandates are not production ready. Their API, the CLI commands and what
> Zodiac stores for them will change in breaking ways, without notice and
> without a major version bump. Do not rely on them yet.

A mandate says how the assets in the vaults of a workspace are meant to be
invested. It splits them into _sleeves_, such as "Liquidity" and "Growth". Each
sleeve holds _classes_ of assets, such as stablecoins, with the share each class
is planned to take and the tokens that belong to it. A _counterparty_ is who you
depend on for an asset, such as the issuer of a stablecoin. Pushing a mandate
needs an **organization** API key (see
[Getting started](#2-connect-the-project-to-zodiac)).

```ts
// mandates/index.ts
import { mandate } from '@zodiaceco/sdk'

export const treasury = mandate({
  workspace: 'GG',
  label: 'Treasury',
  chain: 1,
  screeningThreshold: 10_000, // screen transactions from $10,000 on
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
