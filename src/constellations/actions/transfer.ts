import { Address, ChainId } from '@zodiaceco/api-types'
import { NodeRef } from '../constellation'
import {
  AllowanceKey,
  recipientChains,
  TransferEntry,
} from '../permissionEntries'
import { AllowanceSpec } from '../types'
import { Recipient } from './Recipient'
import { allowanceKey } from './allowanceKey'

type BridgeTarget = {
  /** The destination chain. Inferred from the recipients when they are nodes. */
  chain?: ChainId
  /** Addresses the role may bridge to on the destination chain. A node has
   * to exist already: one on another chain cannot be referenced. */
  to: readonly Recipient[]
  /** Tokens the role may receive on the destination chain. */
  receive: readonly Address[]
}

type TransferParams = {
  /** Names the action in the app. Never reaches the chain. */
  label: string
  /** Tokens the role may transfer. Use the zero address for the native token.
   * It can only be sent on the role's own chain: `bridge` cannot carry it, so
   * bridge the wrapped token instead. */
  tokens: readonly Address[]
  /** Addresses the role may transfer to on the role's own chain. A node stands
   * for its address. One created in the same deployment has none yet, and is
   * sent as a reference instead, so it has to be part of the `push()`. */
  to?: readonly Recipient[]
  /** Destinations on other chains, bridged over Across. */
  bridge?: readonly BridgeTarget[]
  /** Allowance capping what may be sent. Pass the allowance declared on the
   * roles modifier, or its key. The cap is per roles modifier, so per vault. */
  allowance?: AllowanceSpec | AllowanceKey
}

/**
 * Allows transferring any of `tokens` to any of `to` on the role's own chain,
 * and — through `bridge` — to recipients on other chains over Across. Both are
 * optional on their own; a transfer names at least one recipient somewhere.
 */
export const transfer = ({
  label,
  tokens,
  to = [],
  bridge = [],
  allowance,
}: TransferParams): TransferEntry => {
  const bridges = bridge.map(toBridgeTarget)

  assertOneTargetPerChain(bridges)

  const entry: TransferEntry = {
    label,
    action: {
      type: 'transfer',
      tokens: [...tokens],
      to: to.map(toRecipient),
      ...(bridges.length > 0 && { bridge: bridges }),
      ...(allowance != null && { allowance: allowanceKey(allowance) }),
    },
  }

  // Remember which chains the `to` nodes live on so push() can refuse a
  // recipient from another chain. Symbol-keyed: never serialized.
  const chains = to.flatMap((recipient) =>
    typeof recipient === 'string' || recipient.chain == null
      ? []
      : [recipient.chain]
  )

  const [chain] = chains
  const otherChain = chains.find((other) => other !== chain)

  if (otherChain != null) {
    throw new Error(
      `The recipients of "${label}" span chains "${chain}" and "${otherChain}". \`to\` names recipients on the role's own chain; use \`bridge\` for the others.`
    )
  }

  if (chains.length > 0) {
    Object.defineProperty(entry, recipientChains, {
      value: chains,
      enumerable: false,
    })
  }

  return entry
}

/**
 * A node knows the chain it lives on, so a bridge target written with nodes
 * needs no `chain` of its own. Naming one anyway is allowed — a plain address
 * carries no chain — but a node that disagrees with it is a mistake worth
 * catching here rather than at deploy.
 */
const toBridgeTarget = ({ chain, to, receive }: BridgeTarget) => ({
  chain: destinationChain(chain, to),
  to: to.map(toBridgeAddress),
  receive: [...receive],
})

/**
 * Every recipient of a bridge target may receive every token it names, so two
 * targets on one chain would merge into one that allows more than either.
 */
const assertOneTargetPerChain = (bridges: { chain: ChainId }[]) => {
  const chains = new Set<ChainId>()

  for (const { chain } of bridges) {
    if (chains.has(chain)) {
      throw new Error(
        `A transfer bridges to each chain once, but this one bridges to chain "${chain}" twice. Write a separate transfer for recipients that receive other tokens on the same chain.`
      )
    }

    chains.add(chain)
  }
}

const destinationChain = (
  chain: ChainId | undefined,
  recipients: readonly Recipient[]
): ChainId => {
  let destination = chain

  for (const recipient of recipients) {
    if (typeof recipient === 'string' || recipient.chain == null) {
      continue
    }

    if (destination != null && destination !== recipient.chain) {
      throw new Error(
        `A bridge target has one destination, but this one spans chains "${destination}" and "${recipient.chain}"`
      )
    }

    destination = recipient.chain
  }

  if (destination == null) {
    throw new Error(
      'A bridge target needs a `chain` unless its recipients are nodes that know one'
    )
  }

  return destination
}

/**
 * A bridge recipient lives on another chain, so in another constellation that
 * this one cannot reference: it has to exist before it can be named.
 */
const toBridgeAddress = (recipient: Recipient): Address => {
  const address = toRecipient(recipient)

  if (typeof address !== 'string') {
    throw new Error(
      `A bridge recipient has to exist already, but "${address.label}" has no address yet. Deploy it first.`
    )
  }

  return address
}

/**
 * A node that already has an address stands for it. One that has none yet — a
 * Safe created in the same deployment — stays a node, which `push()` sends as
 * a reference and Zodiac substitutes once the address is derived at deploy.
 */
const toRecipient = (recipient: Recipient): Address | NodeRef =>
  typeof recipient === 'string' || !('address' in recipient)
    ? recipient
    : recipient.address
