import { Address } from '@zodiaceco/api-types'
import { AllowanceKey, SwapEntry } from '../permissionEntries'
import { AllowanceSpec } from '../types'
import { allowanceKey } from './allowanceKey'

type SwapParams = {
  /** Names the action in the app. Never reaches the chain. */
  label: string
  /** Tokens the role may sell. Use the zero address for the native token:
   * CoW sells only ERC20s, so it is wrapped (WETH on Ethereum) before it is
   * sold. */
  sell: readonly Address[]
  /** Tokens the role may buy. Use the zero address for the native token. */
  buy: readonly Address[]
  /** Allowance capping what may be sold, across every token in `sell`. Pass
   * the allowance declared on the roles modifier, or its key. The cap is per
   * roles modifier, so per vault. */
  sellAllowance?: AllowanceSpec | AllowanceKey
  /** Allowance capping what may be bought, across every token in `buy`. Pass
   * the allowance declared on the roles modifier, or its key. The cap is per
   * roles modifier, so per vault. */
  buyAllowance?: AllowanceSpec | AllowanceKey
}

/**
 * Allows signing CoW orders selling any of `sell` for any of `buy`. The
 * parameters are compiled into permissions when the constellation is deployed,
 * never here — a stored revision that carried its own copy would go stale as
 * soon as the compiler changed.
 */
export const swap = ({
  label,
  sell,
  buy,
  sellAllowance,
  buyAllowance,
}: SwapParams): SwapEntry => ({
  label,
  action: {
    type: 'swap',
    sell: [...sell],
    buy: [...buy],
    ...(sellAllowance != null && {
      sellAllowance: allowanceKey(sellAllowance),
    }),
    ...(buyAllowance != null && { buyAllowance: allowanceKey(buyAllowance) }),
  },
})
