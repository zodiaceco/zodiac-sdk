import {
  ConstellationPermission,
  LabelledPermissions,
} from '../permissionEntries'

type CustomParams = {
  /** Names the action in the app. Never reaches the chain. */
  label: string
  permissions: readonly ConstellationPermission[]
}

/**
 * A labelled bag of `allow`-kit permissions — the code-side counterpart of the
 * app's Custom action, for everything the other action types don't cover. It
 * takes plain permissions, not other actions.
 */
export const custom = ({
  label,
  permissions,
}: CustomParams): LabelledPermissions => ({
  label,
  permissions: [...permissions],
})
