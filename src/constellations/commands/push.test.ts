import * as codegen from '@/test/codegen.mock'
import { mockApi } from '@/test/mockApi'
import * as treasury_ops from '@/test/policyRole.mock'
import { describe, expect, it, mock } from 'bun:test'
import { c, encodeKey, Operator, ParameterType } from 'zodiac-roles-sdk'
import { ApiRequestError } from '../../api'
import { defikit, swap, transfer } from '../actions'
import { constellation } from '../constellation'
import { ConstellationRejectedError } from './ConstellationRejectedError'
import { push } from './push'
import { specify } from './specify'

describe('push', () => {
  function setup() {
    return constellation(
      { workspace: 'GG', label: 'test', chain: 1 },
      { codegen }
    )
  }

  // `pull` fills a referenced node with what it read from chain so it reads
  // well in an editor. Pushing that back would declare it, and an owner added
  // since the pull would be removed again by the deployment — a change nobody
  // wrote down. So a reference travels as a reference.
  it('pushes a referenced account as a reference, not a declaration', async () => {
    const eth = setup()

    const { api, lastPayload } = mockApi()
    await push([eth.safe['GG DAO']], { api })

    expect(lastPayload().specification[0]).toEqual({
      ref: '0',
      type: 'SAFE',
      chain: 1,
      address: '0xcccc00000000000000000000000000000000cccc',
      label: 'GG DAO',
      vault: true,
    })
  })

  it('pushes where the constellation is defined', async () => {
    const eth = setup()

    const { api, lastPayload } = mockApi()
    await push([eth.safe['GG DAO']], {
      api,
      source: 'https://github.com/gnosisguild/treasury',
    })

    expect(lastPayload().source).toBe('https://github.com/gnosisguild/treasury')
  })

  it('pushes the commit the constellation is pushed from', async () => {
    const eth = setup()

    const { api, lastPayload } = mockApi()
    await push([eth.safe['GG DAO']], {
      api,
      source: 'https://github.com/gnosisguild/treasury',
      commit: 'abc123',
    })

    expect(lastPayload().commit).toBe('abc123')
  })

  it('leaves the source out when it is not given', async () => {
    const eth = setup()

    const { api, lastPayload } = mockApi()
    await push([eth.safe['GG DAO']], { api })

    expect(lastPayload()).not.toHaveProperty('source')
    expect(lastPayload()).not.toHaveProperty('commit')
  })

  it('pushes only the fields a reference declares', async () => {
    const eth = setup()

    const { api, lastPayload } = mockApi()
    await push([eth.safe['Treasury']({ threshold: 3 })], { api })

    const spec = lastPayload().specification[0]

    expect(spec.threshold).toBe(3)
    // Left alone rather than restated at whatever the pull happened to read.
    expect(spec).not.toHaveProperty('owners')
    expect(spec).not.toHaveProperty('modules')
    // The address is not one of those fields. It is which account this is —
    // without it the node would be a creation, and a deployer other than the
    // last one would derive a second account under the same label.
    expect(spec.address).toBe(codegen.accounts.GG.safes[1].Treasury.address)
  })

  it('pushes everything a new node declares', async () => {
    const eth = setup()
    const owners = ['0xaaaa00000000000000000000000000000000aaaa'] as const

    const { api, lastPayload } = mockApi()
    await push(
      [eth.safe['New Safe']({ nonce: 0n, threshold: 1, owners: [...owners] })],
      { api }
    )

    expect(lastPayload().specification[0]).toMatchObject({
      nonce: '0',
      threshold: 1,
      owners: [...owners],
    })
  })

  it('pushes a new delay with its bigints as strings', async () => {
    const eth = setup()
    const dao = eth.safe['GG DAO']
    const timelock = eth.delay['New Timelock']({
      nonce: 3n,
      owner: dao,
      target: dao,
      avatar: dao,
      cooldown: 86400n,
      expiration: 604800n,
    })

    const { api, lastPayload } = mockApi()
    await push({ dao, timelock }, { api })

    expect(lastPayload().specification[1]).toEqual({
      ref: 'timelock',
      type: 'DELAY',
      chain: 1,
      label: 'New Timelock',
      nonce: '3',
      owner: '$dao',
      target: '$dao',
      avatar: '$dao',
      cooldown: '86400',
      expiration: '604800',
    })
  })

  describe('a new modifier', () => {
    it('acts for and is owned by its target unless it says otherwise', async () => {
      const eth = setup()
      const dao = eth.safe['GG DAO']
      const roles = eth.roles['New Roles']({ nonce: 0n, target: dao })
      const timelock = eth.delay['New Timelock']({
        nonce: 0n,
        target: dao,
        cooldown: 0n,
        expiration: 0n,
      })

      const { api, lastPayload } = mockApi()
      await push({ dao, roles, timelock }, { api })

      expect(lastPayload().specification.slice(1)).toEqual([
        expect.objectContaining({ owner: '$dao', avatar: '$dao' }),
        expect.objectContaining({ owner: '$dao', avatar: '$dao' }),
      ])
    })

    it('keeps an owner and an avatar it names', async () => {
      const eth = setup()
      const dao = eth.safe['GG DAO']
      const roles = eth.roles['New Roles']({
        nonce: 0n,
        target: dao,
        owner: '0x1111111111111111111111111111111111111111',
        avatar: '0x2222222222222222222222222222222222222222',
      })

      const { api, lastPayload } = mockApi()
      await push({ dao, roles }, { api })

      expect(lastPayload().specification[1]).toMatchObject({
        owner: '0x1111111111111111111111111111111111111111',
        avatar: '0x2222222222222222222222222222222222222222',
      })
    })

    it('leaves an existing modifier as it is on chain', async () => {
      const eth = setup()
      const dao = eth.safe['GG DAO']
      const timelock = eth.delay['Timelock']({ target: dao })

      const { api, lastPayload } = mockApi()
      await push({ dao, timelock }, { api })

      expect(lastPayload().specification[1]).not.toHaveProperty('owner')
      expect(lastPayload().specification[1]).not.toHaveProperty('avatar')
    })

    it('leaves a modifier bound by address as it is on chain', async () => {
      const eth = setup()
      const dao = eth.safe['GG DAO']
      const roles = eth.roles['Bound Roles']({
        address: '0x3333333333333333333333333333333333333333',
        target: dao,
      })

      const { api, lastPayload } = mockApi()
      await push({ dao, roles }, { api })

      expect(lastPayload().specification[1]).not.toHaveProperty('owner')
      expect(lastPayload().specification[1]).not.toHaveProperty('avatar')
    })
  })

  it('sends a safe pinned by address with that address', async () => {
    const eth = setup()
    const safe = eth.safe['Pinned Safe']({
      address: '0x88A51CcB262d04B334065Ad425928dF79c4CB7d7',
      nonce: 0n,
      threshold: 1,
      owners: ['0xaaaa00000000000000000000000000000000aaaa'],
    })

    const { api, lastPayload } = mockApi()
    await push({ safe }, { api })

    expect(lastPayload().specification[0]).toMatchObject({
      address: '0x88a51ccb262d04b334065ad425928df79c4cb7d7',
      nonce: '0',
    })
  })

  it('sends a safe bound by address alone as that address and nothing else', async () => {
    const eth = setup()
    const safe = eth.safe['Bound Safe']({
      address: '0x88A51CcB262d04B334065Ad425928dF79c4CB7d7',
    })

    const { api, lastPayload } = mockApi()
    await push({ safe }, { api })

    const [spec] = lastPayload().specification
    expect(spec).toMatchObject({
      type: 'SAFE',
      address: '0x88a51ccb262d04b334065ad425928df79c4cb7d7',
      label: 'Bound Safe',
    })
    expect(spec).not.toHaveProperty('nonce')
    expect(spec).not.toHaveProperty('owners')
    expect(spec).not.toHaveProperty('threshold')
  })

  it('resolves a safe that names a delay as one of its modules', async () => {
    const eth = setup()
    const timelock = eth.delay['New Timelock']({
      nonce: 0n,
      owner: '0xaaaa00000000000000000000000000000000aaaa',
      target: '0xaaaa00000000000000000000000000000000aaaa',
      avatar: '0xaaaa00000000000000000000000000000000aaaa',
      cooldown: 60n,
      expiration: 0n,
    })
    const safe = eth.safe['New Safe']({
      nonce: 0n,
      threshold: 1,
      owners: ['0xaaaa00000000000000000000000000000000aaaa'],
      modules: [timelock],
    })

    const { api, lastPayload } = mockApi()
    await push({ timelock, safe }, { api })

    expect(lastPayload().specification[1].modules).toEqual(['$timelock'])
  })

  // A delay the workspace already holds travels as the account it names, not
  // as a declaration of the cooldown someone has since changed on chain.
  it('pushes a referenced delay as a reference', async () => {
    const eth = setup()

    const { api, lastPayload } = mockApi()
    await push([eth.delay['Timelock']], { api })

    const spec = lastPayload().specification[0]

    expect(spec).toMatchObject({
      ref: '0',
      type: 'DELAY',
      chain: 1,
      label: 'Timelock',
      address: codegen.accounts.GG.delays[1].Timelock.address,
    })
    expect(spec).not.toHaveProperty('cooldown')
    expect(spec).not.toHaveProperty('expiration')
  })

  it('resolves nested node refs to $ref strings', async () => {
    const eth = setup()
    const dao = eth.safe['GG DAO']
    const roles = eth.roles['New Roles']({
      nonce: 0n,
      target: dao,
      owner: dao,
      avatar: dao,
    })

    const { api, lastPayload } = mockApi()
    await push([dao, roles], { api })

    const spec = lastPayload().specification[1]
    expect(spec.target).toBe('$0')
    expect(spec.owner).toBe('$0')
    expect(spec.avatar).toBe('$0')
  })

  it('resolves a node named as a permission target', async () => {
    const eth = setup()
    const safe = eth.safe['New Safe']({
      nonce: 0n,
      threshold: 1,
      owners: ['0xaaaa00000000000000000000000000000000aaaa'],
    })
    const roles = eth.roles['New Roles']({
      nonce: 0n,
      target: safe,
      owner: safe,
      avatar: safe,
      roles: {
        emergency: {
          members: ['0xbbbb00000000000000000000000000000000bbbb'],
          // The policy governs a Safe that this same push creates, so the
          // permission names the node rather than an address nobody has yet.
          permissions: [{ targetAddress: safe, selector: '0xe009cfde' }],
        },
      },
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    const spec = lastPayload().specification[1]

    expect(spec.roles.emergency.permissions[0].targetAddress).toEqual('$safe')
  })

  it('resolves an uninvoked accessor named as a permission target', async () => {
    const eth = setup()
    // The forward-reference form: two nodes that need each other cannot both be
    // invoked first, so a permission has to be able to name the accessor.
    const safeRef = eth.safe['New Safe']
    const roles = eth.roles['New Roles']({
      nonce: 0n,
      target: safeRef,
      owner: safeRef,
      avatar: safeRef,
      roles: {
        emergency: {
          members: ['0xbbbb00000000000000000000000000000000bbbb'],
          permissions: [{ targetAddress: safeRef, selector: '0xe009cfde' }],
        },
      },
    })
    const safe = safeRef({
      nonce: 0n,
      threshold: 1,
      owners: ['0xaaaa00000000000000000000000000000000aaaa'],
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    const spec = lastPayload().specification[1]

    expect(spec.roles.emergency.permissions[0].targetAddress).toEqual('$safe')
  })

  it('resolves a node named as a permission target inside a labelled entry', async () => {
    const eth = setup()
    const safe = eth.safe['New Safe']({
      nonce: 0n,
      threshold: 1,
      owners: ['0xaaaa00000000000000000000000000000000aaaa'],
    })
    const roles = eth.roles['New Roles']({
      nonce: 0n,
      target: safe,
      owner: safe,
      avatar: safe,
      roles: {
        emergency: {
          members: ['0xbbbb00000000000000000000000000000000bbbb'],
          permissions: [
            {
              label: 'Disable the module',
              permissions: [{ targetAddress: safe, selector: '0xe009cfde' }],
            },
          ],
        },
      },
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    const entry = lastPayload().specification[1].roles.emergency.permissions[0]

    expect(entry.permissions[0].targetAddress).toEqual('$safe')
  })

  // What a push includes is what the constellation is made of. A node it only
  // refers to is an account outside of it, named by the address it lives at.
  describe('a node that is not pushed', () => {
    it('is referenced by its address', async () => {
      const eth = setup()
      const roles = eth.roles['New Roles']({
        nonce: 0n,
        target: eth.safe['GG DAO'],
      })

      const { api, lastPayload } = mockApi()
      await push({ roles }, { api })

      const { specification } = lastPayload()

      expect(specification).toHaveLength(1)
      expect(specification[0]).toMatchObject({
        target: '0xcccc00000000000000000000000000000000cccc',
        owner: '0xcccc00000000000000000000000000000000cccc',
        avatar: '0xcccc00000000000000000000000000000000cccc',
      })
    })

    it('is referenced by the address it is bound to', async () => {
      const eth = setup()
      const existing = eth.safe['Existing Safe']({
        address: '0x88A51CcB262d04B334065Ad425928dF79c4CB7d7',
      })
      const roles = eth.roles['New Roles']({ nonce: 0n, target: existing })

      const { api, lastPayload } = mockApi()
      await push({ roles }, { api })

      expect(lastPayload().specification[0]).toMatchObject({
        target: '0x88a51ccb262d04b334065ad425928df79c4cb7d7',
      })
    })

    it('is a member by its address', async () => {
      const eth = setup()
      const roles = eth.roles['New Roles']({
        nonce: 0n,
        target: '0xcccc00000000000000000000000000000000cccc',
        roles: {
          ops: { members: [eth.safe['GG DAO']], permissions: [] },
        },
      })

      const { api, lastPayload } = mockApi()
      await push({ roles }, { api })

      expect(lastPayload().specification[0].roles.ops.members).toEqual([
        '0xcccc00000000000000000000000000000000cccc',
      ])
    })

    // Two accounts may share a name, and only their addresses tell them apart.
    it('is told apart by its address from a pushed account of the same name', async () => {
      const eth = setup()
      const pushed = eth.safe['Twin']({
        address: '0x1111000000000000000000000000000000001111',
      })
      const other = eth.safe['Twin']({
        address: '0x2222000000000000000000000000000000002222',
      })
      const roles = eth.roles['New Roles']({ nonce: 0n, target: other })

      const { api, lastPayload } = mockApi()
      await push({ pushed, roles }, { api })

      expect(lastPayload().specification[1]).toMatchObject({
        target: '0x2222000000000000000000000000000000002222',
      })
    })

    it('is referenced by its ref when the same account is pushed', async () => {
      const eth = setup()
      const dao = eth.safe['GG DAO']({ threshold: 2 })
      const roles = eth.roles['New Roles']({
        nonce: 0n,
        target: eth.safe['GG DAO'],
      })

      const { api, lastPayload } = mockApi()
      await push({ dao, roles }, { api })

      expect(lastPayload().specification[1]).toMatchObject({ target: '$dao' })
    })

    it('is not mistaken for a pushed account of the same name', async () => {
      const eth = setup()
      const twin = eth.safe['Twin']({
        address: '0xeeee00000000000000000000000000000000eeee',
      })
      const roles = eth.roles['New Roles']({
        nonce: 0n,
        target: eth.safe['Twin']({
          nonce: 0n,
          threshold: 1,
          owners: ['0xaaaa00000000000000000000000000000000aaaa'],
        }),
      })

      const { api } = mockApi()
      expect(push({ twin, roles }, { api })).rejects.toThrow(
        'Node "Twin" is new, so it has to be pushed together with the nodes that refer to it.'
      )
    })

    it('has to be pushed when it is new', async () => {
      const eth = setup()
      const safe = eth.safe['New Safe']({
        nonce: 0n,
        threshold: 1,
        owners: ['0xaaaa00000000000000000000000000000000aaaa'],
      })
      const roles = eth.roles['New Roles']({ nonce: 0n, target: safe })

      const { api } = mockApi()
      expect(push({ roles }, { api })).rejects.toThrow(
        'Node "New Safe" is new, so it has to be pushed together with the nodes that refer to it. You might be missing an export statement.'
      )
    })
  })

  describe('a name the workspace has no account for', () => {
    it('is no account to refer to', async () => {
      const eth = setup()
      const roles = eth.roles['New Roles']({
        nonce: 0n,
        target: eth.safe['Tresury'],
      })

      const { api } = mockApi()
      expect(push({ roles }, { api })).rejects.toThrow(
        'There is no Safe named "Tresury" on chain 1 in this workspace. Check the name, or run `zodiac pull` if it was created since. To create a new Safe, call it with its configuration: `safe[\'Tresury\']({ nonce, threshold, owners })`.'
      )
    })

    it('is no account to push', async () => {
      const eth = setup()

      const { api } = mockApi()
      expect(push({ safe: eth.safe['Tresury'] }, { api })).rejects.toThrow(
        'There is no Safe named "Tresury" on chain 1 in this workspace.'
      )
    })

    it('needs what a new node is created with', async () => {
      const eth = setup()
      // @ts-expect-error a new Safe needs a nonce and owners
      const safe = eth.safe['New Safe']({ threshold: 1 })

      const { api } = mockApi()
      expect(push({ safe }, { api })).rejects.toThrow(
        '"New Safe" is a new Safe, so it also needs `nonce` and `owners`. If you meant an existing account, check the name, or run `zodiac pull` if it was created since.'
      )
    })

    it('needs what a new Delay mod is created with', async () => {
      const eth = setup()
      // @ts-expect-error a new Delay mod needs a cooldown and expiration
      const delay = eth.delay['New Delay']({ nonce: 0n })

      const { api } = mockApi()
      expect(push({ delay }, { api })).rejects.toThrow(
        '"New Delay" is a new Delay mod, so it also needs `cooldown` and `expiration`.'
      )
    })
  })

  // A ref only means something within its own constellation, where refs are
  // unique: another constellation may use the same one for another node.
  it('refers to a node of another constellation on its chain by its address', () => {
    const eth = setup()
    const other = constellation(
      { workspace: 'GG', label: 'other', chain: 1 },
      { codegen }
    )
    const dao = other.safe['GG DAO']
    const roles = eth.roles['New Roles']({ nonce: 0n, target: dao })

    const specifications = specify({ dao, roles })
    const test = specifications.find(({ label }) => label === 'test')

    expect(test?.specification).toEqual([
      expect.objectContaining({
        ref: 'roles',
        target: '0xcccc00000000000000000000000000000000cccc',
      }),
    ])
  })

  it('refuses a node of another chain', async () => {
    const eth = setup()
    const gno = constellation(
      { workspace: 'GG', label: 'test', chain: 100 },
      { codegen }
    )
    const safe = gno.safe['On Gnosis']({
      address: '0x88A51CcB262d04B334065Ad425928dF79c4CB7d7',
    })
    const roles = eth.roles['New Roles']({ nonce: 0n, target: safe })

    const { api } = mockApi()
    expect(push({ roles }, { api })).rejects.toThrow(
      'Node "On Gnosis" is on chain 100, but "New Roles" is on chain 1. A node can only refer to accounts on its own chain.'
    )
  })

  // Zodiac refuses what it cannot hold — a reference to another
  // constellation's node, a workspace the key's organization lacks — and the
  // refusal reads in its words, not as a failed request.
  it('reports what Zodiac refuses without issues in its words', async () => {
    const eth = setup()
    const api = {
      applyConstellation: mock(() =>
        Promise.reject(
          new ApiRequestError('Your organization has no workspace like that', {
            status: 404,
            statusText: 'Not Found',
          })
        )
      ),
    } as any

    await expect(push([eth.safe['GG DAO']], { api })).rejects.toThrow(
      new ConstellationRejectedError(
        'test',
        new ApiRequestError('Your organization has no workspace like that', {
          status: 404,
          statusText: 'Not Found',
        }),
        () => ''
      )
    )
  })

  // Bracket access hands out a fresh node, so references also resolve by
  // label. Labels repeat across chains, and must not resolve across them.
  it('resolves a label within its own constellation only', () => {
    const eth = setup()
    const gno = constellation(
      { workspace: 'GG', label: 'test', chain: 100 },
      { codegen }
    )
    const ethSafe = eth.safe['Same']({ nonce: 0n, threshold: 1, owners: [] })
    const gnoSafe = gno.safe['Same']({ nonce: 0n, threshold: 1, owners: [] })
    const gnoRoles = gno.roles['Roles']({
      nonce: 0n,
      target: gno.safe['Same'],
    })

    const [onGnosis] = specify({ gnoSafe, ethSafe, gnoRoles })
    expect(
      onGnosis!.specification.find((n) => n.ref === 'gnoRoles')
    ).toMatchObject({ target: '$gnoSafe' })
  })

  it('uses array index as ref for array input', async () => {
    const eth = setup()
    const dao = eth.safe['GG DAO']
    const treasury = eth.safe['Treasury']

    const { api, lastPayload } = mockApi()
    await push([dao, treasury], { api })

    const specs = lastPayload().specification
    expect(specs[0].ref).toBe('0')
    expect(specs[1].ref).toBe('1')
  })

  it('uses object keys as refs', async () => {
    const eth = setup()
    const dao = eth.safe['GG DAO']
    const treasury = eth.safe['Treasury']

    const { api, lastPayload } = mockApi()
    await push({ dao, treasury }, { api })

    const specs = lastPayload().specification
    expect(specs[0].ref).toBe('dao')
    expect(specs[1].ref).toBe('treasury')
  })

  it('uses the ref a node declares over the key it is passed under', async () => {
    const eth = setup()

    const { api, lastPayload } = mockApi()
    await push({ renamed: eth.safe['GG DAO']({ ref: 'dao' }) }, { api })

    expect(lastPayload().specification[0].ref).toBe('dao')
  })

  it('never pushes a ref as declared state', async () => {
    const eth = setup()

    const { api, lastPayload } = mockApi()
    await push([eth.safe['GG DAO']({ ref: 'dao' })], { api })

    expect(lastPayload().specification).toEqual([
      {
        ref: 'dao',
        type: 'SAFE',
        chain: 1,
        label: 'GG DAO',
        address: '0xcccc00000000000000000000000000000000cccc',
        vault: true,
      },
    ])
  })

  it('references a node by the ref it declares', async () => {
    const eth = setup()
    const dao = eth.safe['GG DAO']({ ref: 'dao' })
    const roles = eth.roles['New Roles']({
      ref: 'roles',
      nonce: 0n,
      target: dao,
    })

    const { api, lastPayload } = mockApi()
    await push({ a: dao, b: roles }, { api })

    expect(lastPayload().specification[1]).toMatchObject({
      ref: 'roles',
      target: '$dao',
      owner: '$dao',
      avatar: '$dao',
    })
  })

  it('refuses two nodes of a constellation under one ref', async () => {
    const eth = setup()
    const { api } = mockApi()

    expect(
      push(
        {
          dao: eth.safe['GG DAO'],
          other: eth.safe['Treasury']({ ref: 'dao' }),
        },
        { api }
      )
    ).rejects.toThrow('The ref "dao" names both "GG DAO" and "Treasury"')
  })

  it('takes one ref in two constellations', async () => {
    const onMainnet = setup()
    const onGnosis = constellation(
      { workspace: 'GG', label: 'test', chain: 100 },
      { codegen }
    )
    const applyConstellation = mock(() => Promise.resolve({ ok: true }))

    await push(
      [
        onMainnet.safe['Treasury']({ ref: 'treasury' }),
        onGnosis.safe['Treasury']({ ref: 'treasury' }),
      ],
      { api: { applyConstellation } as any }
    )

    expect(applyConstellation).toHaveBeenCalledTimes(2)
  })

  it('rejects a declared ref that is not an identifier', async () => {
    const eth = setup()
    const { api } = mockApi()

    expect(
      push([eth.safe['GG DAO']({ ref: 'not a ref' })], { api })
    ).rejects.toThrow('Invalid ref "not a ref"')
  })

  // A ref is the name a node is declared under, and export names are
  // conventionally camelCase. Rejecting them would make the documented way of
  // writing a constellation the one way it cannot be written.
  it('takes any identifier as a ref', async () => {
    const eth = setup()
    const { api, lastPayload } = mockApi()

    await push({ assetSafe: eth.safe['GG DAO'] }, { api })

    expect(lastPayload().specification[0].ref).toBe('assetSafe')
  })

  it('rejects a ref that opens a reference', async () => {
    const eth = setup()
    const { api } = mockApi()

    // `$treasury` already means "the node named treasury".
    expect(push({ $treasury: eth.safe['GG DAO'] }, { api })).rejects.toThrow(
      'Invalid ref "$treasury": a ref is a JavaScript identifier, and cannot start with "$"'
    )
  })

  it('rejects a ref that is not an identifier', async () => {
    const eth = setup()
    const { api } = mockApi()

    expect(push({ '2safe': eth.safe['GG DAO'] }, { api })).rejects.toThrow(
      'Invalid ref "2safe": a ref is a JavaScript identifier, and cannot start with "$"'
    )
  })

  it('converts bigint nonce to string', async () => {
    const eth = setup()
    const newSafe = eth.safe['New Safe']({
      nonce: 42n,
      threshold: 1,
      owners: [],
      modules: [],
    })

    const { api, lastPayload } = mockApi()
    await push([newSafe], { api })

    const spec = lastPayload().specification[0]
    expect(spec.nonce).toBe('42')
  })

  it('resolves refs in owners and modules arrays', async () => {
    const eth = setup()
    const dao = eth.safe['GG DAO']
    const roles = eth.delay['Timelock']

    const newSafe = eth.safe['New Safe']({
      nonce: 0n,
      threshold: 2,
      owners: [eth.user['Alice Sample'], dao],
      modules: [roles],
    })

    const { api, lastPayload } = mockApi()
    await push({ dao, roles, new_safe: newSafe }, { api })

    const spec = lastPayload().specification[2]
    expect(spec.owners).toEqual([
      codegen.users['Alice Sample'].personalSafes[1].address,
      '$dao',
    ])
    expect(spec.modules).toEqual(['$roles'])
  })

  it('strips _constellation from spec output', async () => {
    const eth = setup()
    const dao = eth.safe['GG DAO']

    const { api, lastPayload } = mockApi()
    await push([dao], { api })

    const spec = lastPayload().specification[0]
    expect(spec._constellation).toBeUndefined()
  })

  it('passes label and chain from constellation metadata', async () => {
    const eth = constellation(
      { workspace: 'GG', label: 'my constellation', chain: 1 },
      { codegen }
    )
    const dao = eth.safe['GG DAO']

    const { api, lastPayload } = mockApi()
    await push([dao], { api })

    const payload = lastPayload()
    expect(payload.label).toBe('my constellation')
    expect(payload.chain).toBe(1)
  })

  it('resolves circular refs between new nodes', async () => {
    const eth = setup()

    const safe = eth.safe['New Safe']({
      nonce: 0n,
      threshold: 1,
      owners: [],
      modules: [eth.roles['New Roles']],
    })
    const roles = eth.roles['New Roles']({
      nonce: 0n,
      target: safe,
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    const specs = lastPayload().specification
    expect(specs[0].modules).toEqual(['$roles'])
    expect(specs[1].target).toBe('$safe')
  })

  it('preserves Record-form allowances so unmentioned entries are not cleared', async () => {
    const eth = setup()

    const usdm_user_payouts = {
      key: encodeKey('usdm_user_payouts'),
      refill: 1000n,
      maxRefill: 1000n,
      period: 86400n,
      balance: 1000n,
      timestamp: 0n,
    }

    const safe = eth.safe['GG DAO']
    const roles = eth.roles['GG DAO']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      allowances: { usdm_user_payouts, deprecated: null },
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    const spec = lastPayload().specification[1]
    expect(spec.allowances).toEqual({
      usdm_user_payouts: {
        key: encodeKey('usdm_user_payouts'),
        refill: '1000',
        maxRefill: '1000',
        period: '86400',
        balance: '1000',
        timestamp: '0',
      },
      deprecated: null,
    })
  })

  it('sends the decimals an allowance is shown in as a number', async () => {
    const eth = setup()

    // One budget over tokens of 18 and 6 decimals, counted in 18.
    const stables_daily = {
      key: 'stables_daily',
      refill: 300n * 10n ** 18n,
      maxRefill: 300n * 10n ** 18n,
      period: 86400n,
      balance: 300n * 10n ** 18n,
      timestamp: 0n,
      decimals: 18,
    }

    const safe = eth.safe['GG DAO']
    const roles = eth.roles['GG DAO']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      allowances: { stables_daily },
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    expect(lastPayload().specification[1].allowances).toEqual({
      stables_daily: {
        key: 'stables_daily',
        refill: '300000000000000000000',
        maxRefill: '300000000000000000000',
        period: '86400',
        balance: '300000000000000000000',
        timestamp: '0',
        decimals: 18,
      },
    })
  })

  it('preserves Record-form roles so unmentioned roles are not cleared', async () => {
    const eth = setup()

    const safe = eth.safe['GG DAO']
    const roles = eth.roles['GG DAO']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      roles: {
        eth_wrapping: {
          members: [],
          permissions: [],
        },
        deprecated: null,
      },
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    const spec = lastPayload().specification[1]
    expect(spec.roles).toEqual({
      eth_wrapping: {
        key: 'eth_wrapping',
        members: [],
        permissions: [],
      },
      deprecated: null,
    })
  })

  it('sends the policy a role is marked as', async () => {
    const eth = setup()

    const safe = eth.safe['GG DAO']
    const roles = eth.roles['GG DAO']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      roles: {
        treasury_ops: {
          members: [],
          permissions: [],
          policy: 'Treasury Ops',
          description: 'Day-to-day treasury operations',
        },
      },
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    expect(lastPayload().specification[1].roles.treasury_ops).toEqual({
      key: 'treasury_ops',
      members: [],
      permissions: [],
      policy: 'Treasury Ops',
      description: 'Day-to-day treasury operations',
    })
  })

  it('sends the policy a role folder exports', async () => {
    const eth = setup()

    const safe = eth.safe['GG DAO']
    const roles = eth.roles['GG DAO']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      roles: { treasury_ops },
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    expect(lastPayload().specification[1].roles.treasury_ops).toEqual({
      key: 'treasury_ops',
      members: [],
      permissions: [],
      policy: 'Treasury Ops',
    })
  })

  it('sends no policy fields for a role that is no policy', async () => {
    const eth = setup()

    const safe = eth.safe['GG DAO']
    const roles = eth.roles['GG DAO']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      roles: { eth_wrapping: { members: [], permissions: [] } },
    })

    const { api, lastPayload } = mockApi()
    await push({ safe, roles }, { api })

    const role = lastPayload().specification[1].roles.eth_wrapping

    expect(role).not.toHaveProperty('policy')
    expect(role).not.toHaveProperty('description')
  })

  it('refuses a description on a role that is no policy', () => {
    const eth = setup()

    const safe = eth.safe['GG DAO']
    eth.roles['GG DAO']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      roles: {
        // @ts-expect-error — only a policy has a description
        eth_wrapping: {
          members: [],
          permissions: [],
          description: 'Wraps ETH',
        },
      },
    })
  })

  it('names the pushed node an issue of a refused constellation concerns', async () => {
    const eth = setup()

    const safe = eth.safe['GG DAO']
    const treasuryRoles = eth.roles['GG DAO']({
      nonce: 0n,
      owner: safe,
      target: safe,
      avatar: safe,
      roles: {
        treasury_ops: { members: [], permissions: [], policy: 'Treasury' },
      },
    })

    const api = {
      applyConstellation: mock(() =>
        Promise.reject(
          new ApiRequestError(
            'Some policies of this constellation cannot be held in Zodiac',
            {
              status: 400,
              statusText: 'Bad Request',
              details: {
                issues: [
                  {
                    path: [
                      'specification',
                      1,
                      'roles',
                      'treasury_ops',
                      'policy',
                    ],
                    message: 'Mark this role as that policy too.',
                  },
                ],
              },
            }
          )
        )
      ),
    } as any

    const pushed = push({ safe, treasuryRoles }, { api })

    await expect(pushed).rejects.toBeInstanceOf(ConstellationRejectedError)
    await expect(pushed).rejects.toThrow(
      'treasuryRoles ("GG DAO") › roles › treasury_ops › policy: Mark this role as that policy too.'
    )
  })

  it('throws for invalid nodes', async () => {
    const { api } = mockApi()
    expect(() => push([{ not: 'a node' } as any], { api })).toThrow(
      'unexpected node input'
    )
  })
  // A permission travels as JSON, which has no place for what only this side
  // can work out. Whatever would be lost on the way is settled before it goes.
  describe('hand-written permissions', () => {
    const TOKEN = '0x6b175474e89094c44da98b954eedeac495271d0f'
    const RECIPIENT = '0xbbbb00000000000000000000000000000000bbbb'

    const nodesWith = (permissions: any[]) => {
      const eth = setup()
      const dao = eth.safe['GG DAO']
      const roles = eth.roles['New Roles']({
        nonce: 0n,
        target: dao,
        owner: dao,
        avatar: dao,
        roles: { ops: { members: [], permissions } },
      })

      return { dao, roles }
    }

    const pushed = async (permissions: any[]) => {
      const { api, lastPayload } = mockApi()
      await push(nodesWith(permissions), { api })

      // What the API receives: a payload is serialized on its way there.
      return JSON.parse(JSON.stringify(lastPayload())).specification[1].roles
        .ops.permissions
    }

    it('sends a function named by its signature as its selector', async () => {
      expect(
        await pushed([
          { targetAddress: TOKEN, signature: 'transfer(address,uint256)' },
        ])
      ).toEqual([
        {
          targetAddress: TOKEN,
          selector: '0xa9059cbb',
          send: false,
          delegatecall: false,
        },
      ])
    })

    it('evaluates a condition that was left as a function', async () => {
      const [permission] = await pushed([
        {
          targetAddress: TOKEN,
          signature: 'transfer(address,uint256)',
          // Without the final call this is a function, which JSON drops.
          condition: c.calldataMatches([RECIPIENT], ['address', 'uint256']),
        },
      ])

      expect(permission.condition).toMatchObject({
        paramType: ParameterType.Calldata,
        operator: Operator.Matches,
      })
    })

    it('does the same inside a labelled group', async () => {
      const [entry] = await pushed([
        {
          label: 'Payouts',
          permissions: [
            {
              targetAddress: TOKEN,
              signature: 'transfer(address,uint256)',
              condition: c.calldataMatches([RECIPIENT], ['address', 'uint256']),
            },
          ],
        },
      ])

      expect(entry.label).toBe('Payouts')
      expect(entry.permissions[0].selector).toBe('0xa9059cbb')
      expect(entry.permissions[0].condition).toBeDefined()
    })

    it('keeps a node named as the target', async () => {
      const eth = setup()
      const safe = eth.safe['New Safe']({ nonce: 0n, threshold: 1, owners: [] })
      const roles = eth.roles['New Roles']({
        nonce: 0n,
        target: safe,
        owner: safe,
        avatar: safe,
        roles: {
          ops: {
            members: [],
            permissions: [
              { targetAddress: safe, signature: 'setGuard(address)' },
            ],
          },
        },
      })

      const { api, lastPayload } = mockApi()
      await push({ safe, roles }, { api })

      expect(
        lastPayload().specification[1].roles.ops.permissions[0]
      ).toMatchObject({ targetAddress: '$safe', selector: '0xe19a9dd9' })
    })

    it('keeps a permission that allows the whole target', async () => {
      expect(await pushed([{ targetAddress: TOKEN, send: true }])).toEqual([
        { targetAddress: TOKEN, send: true, delegatecall: false },
      ])
    })

    it('refuses a key no permission has, before anything is sent', async () => {
      const { api } = mockApi()

      expect(() =>
        push(
          nodesWith([
            {
              targetAddress: TOKEN,
              selector: '0xa9059cbb',
              conditon: c.calldataMatches([RECIPIENT], ['address', 'uint256']),
            },
          ]),
          { api }
        )
      ).toThrow('A permission of role "ops" has an unknown key "conditon"')
      expect(api.applyConstellation).not.toHaveBeenCalled()
    })

    it('refuses a signature that names no function', async () => {
      const { api } = mockApi()

      expect(() =>
        push(nodesWith([{ targetAddress: TOKEN, signature: 'transfer(' }]), {
          api,
        })
      ).toThrow(
        'A permission of role "ops" names the function "transfer(", which is not a function signature'
      )
    })

    it('refuses a function named twice', async () => {
      const { api } = mockApi()

      expect(() =>
        push(
          nodesWith([
            {
              targetAddress: TOKEN,
              selector: '0xa9059cbb',
              signature: 'transfer(address,uint256)',
            },
          ]),
          { api }
        )
      ).toThrow(
        'A permission of role "ops" names its function by both `selector` and `signature`'
      )
    })
  })

  describe('Roles mod', () => {
    const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
    const WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'

    function rolesWith(permissions: any[], chain: 1 | 100 = 1) {
      const eth = constellation(
        { workspace: 'GG', label: 'test', chain },
        { codegen }
      )
      const safe = eth.safe['Ops Safe']({
        nonce: 0n,
        threshold: 1,
        owners: [],
      })

      return [
        safe,
        eth.roles['New Roles']({
          nonce: 0n,
          owner: safe,
          target: safe,
          avatar: safe,
          roles: { treasury_ops: { members: [], permissions } },
        }),
      ]
    }

    const rolesSpec = (payload: any) =>
      payload.specification[1].roles.treasury_ops

    it('sends entries as written, with addresses lowercased', async () => {
      const { api, lastPayload } = mockApi()

      await push(
        rolesWith([swap({ label: 'Swap', sell: [USDC], buy: [WETH] })]),
        {
          api,
        }
      )

      expect(rolesSpec(lastPayload()).permissions).toEqual([
        {
          label: 'Swap',
          action: {
            type: 'swap',
            sell: [USDC.toLowerCase()],
            buy: [WETH.toLowerCase()],
          },
        },
      ])
    })

    it('sends a recipient created in the same deployment as a reference', async () => {
      const { api, lastPayload } = mockApi()
      const eth = constellation(
        { workspace: 'GG', label: 'test', chain: 1 },
        { codegen }
      )
      const opsSafe = eth.safe['Ops Safe']({
        nonce: 0n,
        threshold: 1,
        owners: [],
      })
      const dao = eth.safe['GG DAO']

      await push(
        {
          opsSafe,
          dao,
          roles: eth.roles['New Roles']({
            nonce: 0n,
            target: dao,
            roles: {
              treasury_ops: {
                members: [],
                permissions: [
                  transfer({
                    label: 'Rebalance',
                    tokens: [USDC],
                    to: [opsSafe, dao],
                  }),
                ],
              },
            },
          }),
        },
        { api }
      )

      expect(
        lastPayload().specification[2].roles.treasury_ops.permissions[0].action
          .to
      ).toEqual(['$opsSafe', '0xcccc00000000000000000000000000000000cccc'])
    })

    it('sends an uninvoked accessor named as a recipient as a reference', async () => {
      const { api, lastPayload } = mockApi()
      const eth = constellation(
        { workspace: 'GG', label: 'test', chain: 1 },
        { codegen }
      )
      const dao = eth.safe['GG DAO']

      await push(
        {
          dao,
          roles: eth.roles['New Roles']({
            nonce: 0n,
            target: dao,
            roles: {
              treasury_ops: {
                members: [],
                permissions: [
                  transfer({
                    label: 'Rebalance',
                    tokens: [USDC],
                    to: [eth.safe['Ops Safe']],
                  }),
                ],
              },
            },
          }),
          opsSafe: eth.safe['Ops Safe']({
            nonce: 0n,
            threshold: 1,
            owners: [],
          }),
        },
        { api }
      )

      expect(
        lastPayload().specification[1].roles.treasury_ops.permissions[0].action
          .to
      ).toEqual(['$opsSafe'])
    })

    it('renders a DeFi Kit entry into the annotation for the role"s chain', async () => {
      const { api, lastPayload } = mockApi()

      await push(
        rolesWith([
          defikit.aave_v3.deposit({
            label: 'Aave deposits',
            market: 'Core',
            targets: ['WETH', 'USDC'],
          }),
        ]),
        { api }
      )

      expect(rolesSpec(lastPayload()).permissions).toEqual([
        {
          label: 'Aave deposits',
          annotation: {
            uri: 'https://kit.kpk.io/api/v1/permissions/eth/aave_v3/deposit?market=Core&targets=WETH&targets=USDC',
            schema: 'https://kit.kpk.io/api/v1/openapi.json',
          },
        },
      ])
    })

    it('addresses the chain the constellation is on', async () => {
      const { api, lastPayload } = mockApi()

      await push(
        rolesWith(
          [defikit.aave_v3.stake({ label: 'Aave staking', targets: ['AAVE'] })],
          100
        ),
        { api }
      )

      expect(rolesSpec(lastPayload()).permissions[0].annotation.uri).toContain(
        '/permissions/gno/aave_v3/stake'
      )
    })

    it('refuses a DeFi Kit entry on a chain DeFi Kit does not serve', async () => {
      const { api } = mockApi()

      expect(() =>
        push(
          rolesWith(
            [defikit.aave_v3.stake({ label: 'x', targets: [] })],
            137 as any
          ),
          { api }
        )
      ).toThrow('DeFi Kit does not serve chain "137"')
    })
  })
})
