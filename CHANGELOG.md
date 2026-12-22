# Changelog

## [2.17.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.16.0...v2.17.0) (2026-12-22)


### Features

* name addresses in code, with pull and push ([#130](https://github.com/zodiaceco/zodiac-sdk/issues/130)) ([f762549](https://github.com/zodiaceco/zodiac-sdk/commit/f76254906675997c3ba879a8c78bcdf29f427461))

## [2.16.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.15.0...v2.16.0) (2026-12-21)


### Features

* refer to a node you don't push by its address ([#128](https://github.com/zodiaceco/zodiac-sdk/issues/128)) ([08e0ff2](https://github.com/zodiaceco/zodiac-sdk/commit/08e0ff21d14d15e957ff7b6af8206638bc28a30d))

## [2.15.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.14.0...v2.15.0) (2026-12-18)


### Features

* plan the transactions that deploy a constellation ([#124](https://github.com/zodiaceco/zodiac-sdk/issues/124)) ([417822f](https://github.com/zodiaceco/zodiac-sdk/commit/417822fca6d7c460be181b0ca346981cafa7685c))


### Bug Fixes

* **cli:** write a GitHub workflow whose actions run on Node.js 24 ([#122](https://github.com/zodiaceco/zodiac-sdk/issues/122)) ([51b0aaa](https://github.com/zodiaceco/zodiac-sdk/commit/51b0aaa58b28cffbec040a2af93d71a4b92c0e89))

## [2.14.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.13.0...v2.14.0) (2026-12-17)


### Features

* push constellations from GitHub Actions with the workflow's OIDC token ([#120](https://github.com/zodiaceco/zodiac-sdk/issues/120)) ([63e40a3](https://github.com/zodiaceco/zodiac-sdk/commit/63e40a3e7c99f644c273952f5f857c8936534aa4))

## [2.13.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.12.0...v2.13.0) (2026-12-10)


### Features

* declare caps and floors on mandates ([#118](https://github.com/zodiaceco/zodiac-sdk/issues/118)) ([d4f3381](https://github.com/zodiaceco/zodiac-sdk/commit/d4f33813a65883796b1844af53e3c85c8cf2320b))

## [2.12.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.11.2...v2.12.0) (2026-12-09)


### Features

* **cli:** have Zodiac check a dry run ([#110](https://github.com/zodiaceco/zodiac-sdk/issues/110)) ([fedc926](https://github.com/zodiaceco/zodiac-sdk/commit/fedc926b7e8ca3fde7d0da8106195e9b782ae9b6))
* make it possible to also create organization tokens with the CLI ([#112](https://github.com/zodiaceco/zodiac-sdk/issues/112)) ([05e0a7b](https://github.com/zodiaceco/zodiac-sdk/commit/05e0a7b526824a4382fa54e01882864e024ea821))
* manage mandates from the SDK and CLI ([#114](https://github.com/zodiaceco/zodiac-sdk/issues/114)) ([8b83b12](https://github.com/zodiaceco/zodiac-sdk/commit/8b83b12481d4403544fb2c84cd7a1868c12d01ee))
* push mandates from GitHub Actions with the workflow's OIDC token ([#115](https://github.com/zodiaceco/zodiac-sdk/issues/115)) ([6654d8b](https://github.com/zodiaceco/zodiac-sdk/commit/6654d8b77de300c200d3eb1d60846b63109d2605))


### Bug Fixes

* **cli:** look the organization up in the app `--app-url` names ([#116](https://github.com/zodiaceco/zodiac-sdk/issues/116)) ([f02692c](https://github.com/zodiaceco/zodiac-sdk/commit/f02692c7812d7e570a46a0a687182e188714bae4))
* **cli:** only push mandates from the default branch in the GitHub workflow ([#117](https://github.com/zodiaceco/zodiac-sdk/issues/117)) ([f8a3984](https://github.com/zodiaceco/zodiac-sdk/commit/f8a398458b9c9b3159bf38d4694db031a25ff8de))
* **cli:** only show success in the browser once the key is saved ([#113](https://github.com/zodiaceco/zodiac-sdk/issues/113)) ([fe81b0b](https://github.com/zodiaceco/zodiac-sdk/commit/fe81b0b5d037dda416ed58ebfa682753f0d597e3))
* **cli:** quote numeric-looking keys that don't read back as themselves ([#108](https://github.com/zodiaceco/zodiac-sdk/issues/108)) ([22a2628](https://github.com/zodiaceco/zodiac-sdk/commit/22a26283ebeff6665fb3fc0009c41e845684b4d3))

## [2.11.2](https://github.com/zodiaceco/zodiac-sdk/compare/v2.11.1...v2.11.2) (2026-11-12)


### Bug Fixes

* **deps:** stop installing ts-morph with the SDK ([#106](https://github.com/zodiaceco/zodiac-sdk/issues/106)) ([683c402](https://github.com/zodiaceco/zodiac-sdk/commit/683c40232a2d600081ee9c17d8e4747758aaad89))

## [2.11.1](https://github.com/zodiaceco/zodiac-sdk/compare/v2.11.0...v2.11.1) (2026-11-12)


### Bug Fixes

* **deps:** stop installing defi-kit with the SDK ([#104](https://github.com/zodiaceco/zodiac-sdk/issues/104)) ([3c1066b](https://github.com/zodiaceco/zodiac-sdk/commit/3c1066b8b2a634f49b6d9282e32ceb0293b4f265))

## [2.11.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.10.0...v2.11.0) (2026-10-30)


### Features

* let an allowance declare the decimals its amounts are shown in ([#99](https://github.com/zodiaceco/zodiac-sdk/issues/99)) ([e5e9066](https://github.com/zodiaceco/zodiac-sdk/commit/e5e9066a7a781e008a0a886f70ef171fc6178bc0))

## [2.10.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.9.0...v2.10.0) (2026-10-21)


### Features

* bind any node by address, and pin a deployed one ([#97](https://github.com/zodiaceco/zodiac-sdk/issues/97)) ([17d6814](https://github.com/zodiaceco/zodiac-sdk/commit/17d681419acecac4541d7ea59c6401f468932693))

## [2.9.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.8.1...v2.9.0) (2026-10-20)


### Features

* let a transfer name a Safe created in the same deployment ([#92](https://github.com/zodiaceco/zodiac-sdk/issues/92)) ([61b63d2](https://github.com/zodiaceco/zodiac-sdk/commit/61b63d2201b1f8f399ed859fd665569f475350d0))


### Bug Fixes

* default a new modifier's owner and avatar to its target, as documented ([#93](https://github.com/zodiaceco/zodiac-sdk/issues/93)) ([fb76fab](https://github.com/zodiaceco/zodiac-sdk/commit/fb76fabc9f799dcb560defd81feb0db32775d0cb))
* **release:** release the SDK on its own ([#90](https://github.com/zodiaceco/zodiac-sdk/issues/90)) ([421b358](https://github.com/zodiaceco/zodiac-sdk/commit/421b3580116473a688301b270280c1e245f07cfe))

## [2.8.1](https://github.com/zodiaceco/zodiac-sdk/compare/v2.8.0...v2.8.1) (2026-10-19)


### Bug Fixes

* surface Zodiac's refusals of a push, and keep label references within their constellation ([#88](https://github.com/zodiaceco/zodiac-sdk/issues/88)) ([ebf8b0a](https://github.com/zodiaceco/zodiac-sdk/commit/ebf8b0ada560cd4a8d6aae6c567402c398919d83))

## [2.8.0](https://github.com/zodiaceco/zodiac-sdk/compare/v2.7.0...v2.8.0) (2026-10-19)


### Features

* **cli:** head the .env written by init with a do-not-commit note ([#81](https://github.com/zodiaceco/zodiac-sdk/issues/81)) ([6ff8e77](https://github.com/zodiaceco/zodiac-sdk/commit/6ff8e773e00c224b20f41b30203bd0fea4cc6599))
* **cli:** point the .env revoke link at the profile's API keys page ([#82](https://github.com/zodiaceco/zodiac-sdk/issues/82)) ([4b29f26](https://github.com/zodiaceco/zodiac-sdk/commit/4b29f26818e1799df2040c14eb5d0c52df18c58c))
* npm create [@zodiaceco](https://github.com/zodiaceco), with projects that import from the SDK and run under Node and Bun ([#83](https://github.com/zodiaceco/zodiac-sdk/issues/83)) ([56b9072](https://github.com/zodiaceco/zodiac-sdk/commit/56b9072e6a8d0371e762904dff660514c69641a7))

## [2.7.0](https://github.com/gnosisguild/zodiac-sdk/compare/v2.6.0...v2.7.0) (2026-10-14)


### Features

* **cli:** pull-contracts needs no API key and can export its types ([#79](https://github.com/gnosisguild/zodiac-sdk/issues/79)) ([dfe564f](https://github.com/gnosisguild/zodiac-sdk/commit/dfe564ff3281dccd83e3306e84a404a4fc726d31))

## [2.6.0](https://github.com/gnosisguild/zodiac-sdk/compare/v2.5.0...v2.6.0) (2026-10-13)


### Features

* push where the constellation is defined ([#77](https://github.com/gnosisguild/zodiac-sdk/issues/77)) ([f1d9a8f](https://github.com/gnosisguild/zodiac-sdk/commit/f1d9a8f608b5cf3132a23cca10c4c7e647561434))

## [2.5.0](https://github.com/gnosisguild/zodiac-sdk/compare/v2.4.1...v2.5.0) (2026-10-06)


### Features

* cap each side of a swap with an allowance ([#75](https://github.com/gnosisguild/zodiac-sdk/issues/75)) ([4d58331](https://github.com/gnosisguild/zodiac-sdk/commit/4d583318fe2caeccc4de701a93806017b4323796))

## [2.4.1](https://github.com/gnosisguild/zodiac-sdk/compare/v2.4.0...v2.4.1) (2026-10-01)


### Bug Fixes

* encode the allowance keys named in allow kit options ([#72](https://github.com/gnosisguild/zodiac-sdk/issues/72)) ([7be32ed](https://github.com/gnosisguild/zodiac-sdk/commit/7be32ed232830bf93948eeaa462c46d1cca916ad))
* settle hand-written permissions before they are pushed ([#73](https://github.com/gnosisguild/zodiac-sdk/issues/73)) ([c76372c](https://github.com/gnosisguild/zodiac-sdk/commit/c76372c11cc8c0d072a5edce04843807497935f1))

## [2.4.0](https://github.com/gnosisguild/zodiac-sdk/compare/v2.3.0...v2.4.0) (2026-09-29)


### Features

* mark a role as a policy ([#70](https://github.com/gnosisguild/zodiac-sdk/issues/70)) ([6570572](https://github.com/gnosisguild/zodiac-sdk/commit/6570572b124c5c483d17a789d0bcb74970253993))

## [2.3.0](https://github.com/gnosisguild/zodiac-sdk/compare/v2.2.0...v2.3.0) (2026-09-15)


### Features

* declare delay modifiers in a constellation ([#68](https://github.com/gnosisguild/zodiac-sdk/issues/68)) ([7bf447c](https://github.com/gnosisguild/zodiac-sdk/commit/7bf447cae9d38fdb1263c663df2dad8bbc82ed80))

## [2.2.0](https://github.com/gnosisguild/zodiac-sdk/compare/v2.1.3...v2.2.0) (2026-09-07)


### Features

* **cli:** say when a newer release is available, and how to get it ([#66](https://github.com/gnosisguild/zodiac-sdk/issues/66)) ([1a9a0db](https://github.com/gnosisguild/zodiac-sdk/commit/1a9a0db2c9a177ec9da72d84b3da2b1924ccaef3))

## [2.1.3](https://github.com/gnosisguild/zodiac-sdk/compare/v2.1.2...v2.1.3) (2026-09-07)


### ⚠ BREAKING CHANGES

* `.zodiac/` codegen nests accounts under a chain id (`accounts[ws].safes[chain][label]`). Regenerated on every pull, which `prepush` forces, but anything importing the generated module directly has to follow.

### Bug Fixes

* resolve accounts by address, push only what a constellation declares ([#64](https://github.com/gnosisguild/zodiac-sdk/issues/64)) ([e347cd7](https://github.com/gnosisguild/zodiac-sdk/commit/e347cd7b1608208b65a90671a904aa4f7b8d9456))


### Miscellaneous Chores

* release 2.1.3 ([22cafc9](https://github.com/gnosisguild/zodiac-sdk/commit/22cafc99af7c284b039494c3027f1079d0a54c1a))

## [2.1.2](https://github.com/gnosisguild/zodiac-sdk/compare/v2.1.1...v2.1.2) (2026-08-27)


### Bug Fixes

* reject invalid constellation refs ([#61](https://github.com/gnosisguild/zodiac-sdk/issues/61)) ([de5ffbd](https://github.com/gnosisguild/zodiac-sdk/commit/de5ffbd11c6d2798e0894e465eca384e4ac68572))

## [2.1.1](https://github.com/gnosisguild/zodiac-sdk/compare/v2.1.0...v2.1.1) (2026-08-26)


### Bug Fixes

* **actions:** accept a forward reference as a permission target ([#59](https://github.com/gnosisguild/zodiac-sdk/issues/59)) ([6eaf021](https://github.com/gnosisguild/zodiac-sdk/commit/6eaf0219fd9d88e06359fa6c4674a011f115a4ca))

## [2.1.0](https://github.com/gnosisguild/zodiac-sdk/compare/v2.0.0...v2.1.0) (2026-08-26)


### Features

* **actions:** let a permission name a node as its target ([#57](https://github.com/gnosisguild/zodiac-sdk/issues/57)) ([ff66bc9](https://github.com/gnosisguild/zodiac-sdk/commit/ff66bc9b0edc30bce07f223388c52291f52f1f27))

## [2.0.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.13.2...v2.0.0) (2026-08-25)


### ⚠ BREAKING CHANGES

* `RoleDef.permissions` no longer accepts `PermissionSet` or `Promise<PermissionSet>`, and `RoleDef.annotations` is gone. Write permissions through the helpers in `@zodiaceco/sdk/actions`: `custom()` labels a bag of `allow`-kit permissions, and `defikit` replaces calling the DeFi Kit package directly.

### Features

* describe role permissions, never compile them ([#54](https://github.com/gnosisguild/zodiac-sdk/issues/54)) ([923ade6](https://github.com/gnosisguild/zodiac-sdk/commit/923ade68a190dd00d3c0d9c360c33c5fd382ffd8))


### Bug Fixes

* **allow:** type and explain overloaded functions ([#56](https://github.com/gnosisguild/zodiac-sdk/issues/56)) ([fa1e222](https://github.com/gnosisguild/zodiac-sdk/commit/fa1e2224f2d85a8af6c2e6633c397cb392f496bf))

## [1.13.2](https://github.com/gnosisguild/zodiac-sdk/compare/v1.13.1...v1.13.2) (2026-08-20)


### Bug Fixes

* **cli:** resolve the implementation ABI for proxy contracts ([#51](https://github.com/gnosisguild/zodiac-sdk/issues/51)) ([d85bc47](https://github.com/gnosisguild/zodiac-sdk/commit/d85bc47db89d066e845894bb57eef9027a24f674))

## [1.13.1](https://github.com/gnosisguild/zodiac-sdk/compare/v1.13.0...v1.13.1) (2026-08-18)


### Bug Fixes

* README told you to create a config file init already writes ([#49](https://github.com/gnosisguild/zodiac-sdk/issues/49)) ([9345a2b](https://github.com/gnosisguild/zodiac-sdk/commit/9345a2bb77ef150e946b144f5ebb8930dd3c86ef))

## [1.13.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.12.2...v1.13.0) (2026-08-18)


### Features

* re-export roles-sdk types and consolidate generated imports ([#46](https://github.com/gnosisguild/zodiac-sdk/issues/46)) ([abe8192](https://github.com/gnosisguild/zodiac-sdk/commit/abe8192ddec7c2d6b513a4ec075ebbf44c4121a2))


### Bug Fixes

* drop registry-url so npm publish reaches the OIDC exchange ([#47](https://github.com/gnosisguild/zodiac-sdk/issues/47)) ([11f556d](https://github.com/gnosisguild/zodiac-sdk/commit/11f556da0458ef37c3b0aad6cc6e88109d9ef572))

## [1.12.2](https://github.com/gnosisguild/zodiac-sdk/compare/v1.12.1...v1.12.2) (2026-08-18)


### Bug Fixes

* publish under the [@zodiaceco](https://github.com/zodiaceco) scope ([#44](https://github.com/gnosisguild/zodiac-sdk/issues/44)) ([ca2dd63](https://github.com/gnosisguild/zodiac-sdk/commit/ca2dd633722765b8d128389390c180533664a778))

## [1.12.1](https://github.com/gnosisguild/zodiac-sdk/compare/v1.12.0...v1.12.1) (2026-07-01)


### Bug Fixes

* adopt @zodiac-os/api-types v4-compatible types (^1.6.2) ([#42](https://github.com/gnosisguild/zodiac-sdk/issues/42)) ([30166d3](https://github.com/gnosisguild/zodiac-sdk/commit/30166d309dfead6c08cab57e8d72ecdc67333550))

## [1.12.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.11.2...v1.12.0) (2026-07-01)


### Features

* adopt zodiac-roles-sdk v4 (+ CLI pull-flow fixes) ([#40](https://github.com/gnosisguild/zodiac-sdk/issues/40)) ([37cf7d3](https://github.com/gnosisguild/zodiac-sdk/commit/37cf7d34a58b842873e47440b258c5daa012d849))

## [1.11.2](https://github.com/gnosisguild/zodiac-sdk/compare/v1.11.1...v1.11.2) (2026-06-23)


### Bug Fixes

* **cli:** respect ZODIAC_API_URL, make pull primary, bind roles by address ([#38](https://github.com/gnosisguild/zodiac-sdk/issues/38)) ([6f6768b](https://github.com/gnosisguild/zodiac-sdk/commit/6f6768ba1b81cc7a867841366171550cfe891657))

## [1.11.1](https://github.com/gnosisguild/zodiac-sdk/compare/v1.11.0...v1.11.1) (2026-05-13)


### Bug Fixes

* **config:** narrow resolveAbisDir param so callers don't need apiKey ([#35](https://github.com/gnosisguild/zodiac-sdk/issues/35)) ([47ff081](https://github.com/gnosisguild/zodiac-sdk/commit/47ff0816db965391dec30a2ebb53e07d201537a0))

## [1.11.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.10.0...v1.11.0) (2026-05-13)


### Features

* **cli:** accept zodiac.config.{ts,mts,cts,js,mjs,cjs} ([#32](https://github.com/gnosisguild/zodiac-sdk/issues/32)) ([e728b37](https://github.com/gnosisguild/zodiac-sdk/commit/e728b37ea75cac8813cd7637fa19f1cd0795a412))


### Bug Fixes

* **push:** preserve Record-form roles and allowances ([#34](https://github.com/gnosisguild/zodiac-sdk/issues/34)) ([3239e75](https://github.com/gnosisguild/zodiac-sdk/commit/3239e7598d84886774bdd14b3da8850f19a2d21c))

## [1.10.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.9.0...v1.10.0) (2026-05-12)


### Features

* **cli:** auto-create zodiac.config.ts at project root on first run ([#30](https://github.com/gnosisguild/zodiac-sdk/issues/30)) ([8c32ae1](https://github.com/gnosisguild/zodiac-sdk/commit/8c32ae1909f1626a671b5f205e0e02f4dcf92d6b))

## [1.9.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.8.0...v1.9.0) (2026-05-12)


### Features

* **cli:** PKCE auth-code flow for zodiac init ([#27](https://github.com/gnosisguild/zodiac-sdk/issues/27)) ([161861f](https://github.com/gnosisguild/zodiac-sdk/commit/161861f4e505537ca82e0def59dfe6e01bc8459d))

## [1.8.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.7.1...v1.8.0) (2026-05-11)


### Features

* **cli:** zodiac init — browser-flow API key setup ([#25](https://github.com/gnosisguild/zodiac-sdk/issues/25)) ([d51525f](https://github.com/gnosisguild/zodiac-sdk/commit/d51525fdd146f807da044ab5917314a03043c3eb))

## [1.7.1](https://github.com/gnosisguild/zodiac-sdk/compare/v1.7.0...v1.7.1) (2026-04-28)


### Bug Fixes

* **cli:** update pull-org description to mention accounts (not vaults) ([#23](https://github.com/gnosisguild/zodiac-sdk/issues/23)) ([81ed2f7](https://github.com/gnosisguild/zodiac-sdk/commit/81ed2f71523a8eba1c84828cffe210fab4125ca9))

## [1.7.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.6.1...v1.7.0) (2026-04-28)


### Features

* unified accounts API + push() rename ([#20](https://github.com/gnosisguild/zodiac-sdk/issues/20)) ([5280a85](https://github.com/gnosisguild/zodiac-sdk/commit/5280a853b8095d5b4fa983671d82e3784823461a))

## [1.6.1](https://github.com/gnosisguild/zodiac-sdk/compare/v1.6.0...v1.6.1) (2026-04-20)


### Bug Fixes

* codegen output dir ([#17](https://github.com/gnosisguild/zodiac-sdk/issues/17)) ([ae883b1](https://github.com/gnosisguild/zodiac-sdk/commit/ae883b19849341b5b1dbe991025a7ee67f03a0a6))
* rename env var ([#19](https://github.com/gnosisguild/zodiac-sdk/issues/19)) ([43afa46](https://github.com/gnosisguild/zodiac-sdk/commit/43afa46b75de2375c3ce4a3a28b411fcc1847318))

## [1.6.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.5.0...v1.6.0) (2026-04-17)


### Features

* publish codegen consolidation (node_modules/.zodiac-os) ([#15](https://github.com/gnosisguild/zodiac-sdk/issues/15)) ([964f707](https://github.com/gnosisguild/zodiac-sdk/commit/964f707cfd812ebef93f4e031526190a40431e2f))

## [1.5.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.4.0...v1.5.0) (2026-04-16)


### Features

* type-check contract addresses in defineConfig ([#12](https://github.com/gnosisguild/zodiac-sdk/issues/12)) ([61b9a02](https://github.com/gnosisguild/zodiac-sdk/commit/61b9a02b4225a1b3a20f637bba8fc8418bc90e43))

## [1.4.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.3.0...v1.4.0) (2026-04-16)


### Features

* roles permissions + checksum addresses ([#10](https://github.com/gnosisguild/zodiac-sdk/issues/10)) ([fa38515](https://github.com/gnosisguild/zodiac-sdk/commit/fa3851507c1dfeb77a105355ffd11823239bb458))

## [1.3.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.2.0...v1.3.0) (2026-04-16)


### Features

* allow kit, canonical roles, and circular refs ([#8](https://github.com/gnosisguild/zodiac-sdk/issues/8)) ([27cf42e](https://github.com/gnosisguild/zodiac-sdk/commit/27cf42ebc0c272b6b9be920af8554d14cd265a0c))

## [1.2.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.1.1...v1.2.0) (2026-03-26)


### Features

* add `constellation()` and `apply()` ([#7](https://github.com/gnosisguild/zodiac-sdk/issues/7)) ([d0ee4f6](https://github.com/gnosisguild/zodiac-sdk/commit/d0ee4f63ae0e68d6e67d3a114c1cfadd1d86f5bd))


### Bug Fixes

* point exports at the correct files ([730492f](https://github.com/gnosisguild/zodiac-sdk/commit/730492fa202513fe6e38033193dde8281f2c9829))

## [1.1.1](https://github.com/gnosisguild/zodiac-sdk/compare/v1.1.0...v1.1.1) (2025-11-07)


### Bug Fixes

* add repository url ([7643fa9](https://github.com/gnosisguild/zodiac-sdk/commit/7643fa9dc401c9d127bc96b5f2f082f3791c24b5))

## [1.1.0](https://github.com/gnosisguild/zodiac-sdk/compare/v1.0.0...v1.1.0) (2025-11-07)


### Features

* improve readme ([451c6b5](https://github.com/gnosisguild/zodiac-sdk/commit/451c6b5d560e801eae11036d0c15f05f642d7b10))

## 1.0.0 (2025-11-06)


### Features

* basics for typegen ([#1](https://github.com/gnosisguild/zodiac-sdk/issues/1)) ([4d93735](https://github.com/gnosisguild/zodiac-sdk/commit/4d93735f9a77917e5036f33189712f90e0ac7a37))
* implement initial api client ([ec814f6](https://github.com/gnosisguild/zodiac-sdk/commit/ec814f676eb3cb1929b54a77321347c51060db46))


### Bug Fixes

* add auth header ([90cbbc8](https://github.com/gnosisguild/zodiac-sdk/commit/90cbbc8c5b26ba6c9c47a3a4a6eeb73534d235f9))
* fix error handling ([a9a4cf5](https://github.com/gnosisguild/zodiac-sdk/commit/a9a4cf5f9158e3dd83b1e2ac4fe1cc87e69a837a))
