import { invariant } from '@epic-web/invariant'
import type { ApplyMandatePayload } from '@zodiaceco/api-types'
import { isMandate, type Mandate } from '../mandate'

/** Where a mandate's version comes from: required of every push. */
export type MandateOrigin = {
  /** The web page of the repository the mandate is defined in. */
  source: string
  /** The commit of `source` the mandate is pushed from. */
  commit: string
}

/** A mandate as {@link pushMandates} applies it. */
export type MandatePayload = { workspaceId: string } & ApplyMandatePayload

const IDENTIFIER = /^[a-zA-Z_][a-zA-Z0-9_$]*$/

/** Mandates keyed by the name they are pushed under, or a list of mandates
 * that each declare their `ref`. */
export type Mandates = { [name: string]: Mandate } | readonly Mandate[]

/**
 * The mandates to push, each with its ref: the `ref` it was declared with, or
 * else the key it is passed under. The ref is what identifies a mandate within
 * its workspace, so it is never a position — a reordered list would push each
 * mandate over another — and a list is only taken when every mandate in it
 * declares its ref.
 */
export function entriesOf(mandates: Mandates): [string, Mandate][] {
  const named: [string | null, unknown][] = Array.isArray(mandates)
    ? mandates.map((mandate) => [null, mandate])
    : Object.entries(mandates)

  const taken = new Map<string, Mandate>()

  return named.map(([name, mandate], index) => {
    invariant(
      isMandate(mandate),
      name == null
        ? `unexpected mandate input at index: ${index}`
        : `unexpected mandate input under key: ${name}`
    )

    const ref = mandate._mandate.ref ?? name
    invariant(
      ref != null,
      `The mandate "${mandate.label}" at index ${index} has no ref. Declare it with \`ref\`, or pass mandates as an object whose keys become their refs.`
    )
    invariant(
      IDENTIFIER.test(ref),
      `Invalid ref "${ref}": a ref is a JavaScript identifier, and cannot start with "$"`
    )

    // Refs identify mandates per workspace.
    const scoped = `${mandate._mandate.workspaceId}:${ref}`
    const other = taken.get(scoped)
    invariant(
      other == null || other === mandate,
      `The ref "${ref}" names both "${other?.label}" and "${mandate.label}". Give each mandate a ref of its own.`
    )
    taken.set(scoped, mandate)

    return [ref, mandate]
  })
}

export function toPayload(
  ref: string,
  { _mandate, ...specification }: Mandate,
  { source, commit }: MandateOrigin
): ApplyMandatePayload {
  return { ref, ...specification, source, commit }
}

/**
 * What {@link pushMandates} would apply, one payload per mandate, without
 * sending anything — so it needs no API key.
 */
export function specifyMandates(
  mandates: Mandates,
  origin: MandateOrigin
): MandatePayload[] {
  return entriesOf(mandates).map(([ref, mandate]) => ({
    workspaceId: mandate._mandate.workspaceId,
    ...toPayload(ref, mandate, origin),
  }))
}
