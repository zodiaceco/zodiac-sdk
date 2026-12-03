import { Address, ChainId } from '@zodiaceco/api-types'
import { NodeRef } from '../constellation'

/** An address, or a node: one that knows the address it lives at, or one
 * that only gets an address when it is deployed. */
export type Recipient =
  | Address
  | { readonly address: Address; readonly chain?: ChainId }
  | NodeRef
