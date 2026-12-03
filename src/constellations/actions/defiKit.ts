import type { DeFiKitEntry } from '../permissionEntries'
import type { DeFiKitParams } from './defiKit.generated'

type DeFiKit = {
  readonly [Protocol in keyof DeFiKitParams]: {
    readonly [Verb in keyof DeFiKitParams[Protocol]]: (
      params: DeFiKitParams[Protocol][Verb] & { label: string }
    ) => DeFiKitEntry
  }
}

/**
 * The DeFi Kit allow kit — same protocol, verb and parameter surface, plus a
 * `label`. A DeFi Kit entry is nothing but its annotation: the permissions are
 * fetched from the annotation's uri at deploy, so nothing is fetched here.
 *
 * Protocols and parameters are typed against the Ethereum kit, the widest of
 * the chains DeFi Kit serves. Values that only exist on another chain still
 * type-check; the API validates them when the annotation is resolved. The
 * types are a flattened copy (`defiKit.generated.ts`), so the SDK does not
 * depend on DeFi Kit at runtime or for its types.
 */
export const defikit: DeFiKit = new Proxy({} as DeFiKit, {
  get: (_, protocol: string) =>
    new Proxy(
      {},
      {
        get:
          (_, verb: string) =>
          ({ label, ...params }: { label: string }) => ({
            label,
            defiKit: { protocol, verb, params },
          }),
      }
    ),
})
