import { AllowanceKey } from '../permissionEntries'
import { AllowanceSpec } from '../types'

export const allowanceKey = (allowance: AllowanceSpec | AllowanceKey) =>
  typeof allowance === 'string' ? allowance : allowance.key
