import type { Address } from '@zodiaceco/api-types'
import { isAddressRef } from './address'
import type { AddressDeclaration } from './changes'

type Declared<T> = {
  /** What the entrypoint exports apart from its own declarations. */
  nodes: Record<string, T>
  /** Every name declared, once. */
  declarations: AddressDeclaration[]
}

/**
 * Splits what an entrypoint exports into the nodes to push and the names
 * declared for addresses: those it exports, as `address[...]` makes them, and
 * those its nodes declare where they use an address.
 */
export const collectDeclarations = <T>(
  exports: Record<string, T>
): Declared<T> => {
  const nodes: Record<string, T> = {}
  const found = new Map<string, AddressDeclaration>()
  const seen = new Set<unknown>()

  const visit = (value: unknown) => {
    if (
      value == null ||
      (typeof value !== 'object' && typeof value !== 'function') ||
      seen.has(value)
    ) {
      return
    }

    seen.add(value)

    if (isAddressRef(value) && value.chains != null) {
      const declaration = {
        address: value.address.toLowerCase() as Lowercase<Address>,
        name: value.label,
        chains: value.chains,
      }

      found.set(JSON.stringify(declaration), declaration)
    }

    for (const child of Object.values(value)) {
      visit(child)
    }
  }

  for (const [key, value] of Object.entries(exports)) {
    if (!isAddressRef(value)) {
      nodes[key] = value
    }

    visit(value)
  }

  return { nodes, declarations: [...found.values()] }
}
