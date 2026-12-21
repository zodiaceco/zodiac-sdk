export declare const addressBook: {
  readonly entries: readonly { readonly address: `0x${string}`; readonly name: string; readonly chains: "all" | readonly number[] }[]
  readonly names: ZodiacAddressBook["names"]
  readonly hidden: { readonly [chain: number]: readonly string[] }
}
declare global {
  interface ZodiacAddressBook {
    names: { readonly "all": { readonly "Ops wallet": "0xbbbb00000000000000000000000000000000bbbb"; readonly "Binance deposit": "0xcccc00000000000000000000000000000000cccc" }; readonly "1": { readonly "Partner treasury": "0xaaaa00000000000000000000000000000000aaaa" }; readonly "100": { readonly "Ops wallet (Gnosis)": "0xbbbb00000000000000000000000000000000bbbb" }; readonly "hidden": { readonly "1": never; readonly "100": "Ops wallet" } }
    shown: { readonly "Partner treasury": { readonly "0xaaaa00000000000000000000000000000000aaaa": { readonly "on": 1; readonly "every": false; readonly "except": never } }; readonly "Ops wallet": { readonly "0xbbbb00000000000000000000000000000000bbbb": { readonly "on": never; readonly "every": true; readonly "except": 100 } }; readonly "Ops wallet (Gnosis)": { readonly "0xbbbb00000000000000000000000000000000bbbb": { readonly "on": 100; readonly "every": false; readonly "except": never } }; readonly "Binance deposit": { readonly "0xcccc00000000000000000000000000000000cccc": { readonly "on": never; readonly "every": true; readonly "except": never } } }
    hints: { readonly "0xaaaa00000000000000000000000000000000aaaa": "“Partner treasury” on chain 1"; readonly "0xbbbb00000000000000000000000000000000bbbb": "“Ops wallet” on every chain and “Ops wallet (Gnosis)” on chain 100"; readonly "0xcccc00000000000000000000000000000000cccc": "“Binance deposit” on every chain" }
    docs: { readonly "0xaaaa00000000000000000000000000000000aaaa": {
      /** @deprecated In the address book as “Partner treasury” on chain 1. Pushing this declaration renames it. Ignore this if that is what you want, or use the address book's name. */
      readonly address: "0xaaaa00000000000000000000000000000000aaaa"
    }; readonly "0xbbbb00000000000000000000000000000000bbbb": {
      /** @deprecated In the address book as “Ops wallet” on every chain and “Ops wallet (Gnosis)” on chain 100. Pushing this declaration renames it. Ignore this if that is what you want, or use the address book's name. */
      readonly address: "0xbbbb00000000000000000000000000000000bbbb"
    }; readonly "0xcccc00000000000000000000000000000000cccc": {
      /** @deprecated In the address book as “Binance deposit” on every chain. Pushing this declaration renames it. Ignore this if that is what you want, or use the address book's name. */
      readonly address: "0xcccc00000000000000000000000000000000cccc"
    } }
  }
}
