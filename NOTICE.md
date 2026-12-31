# Elaina Baileys Notices

Elaina Baileys is an independently maintained fork/distribution in the Baileys ecosystem.

The upstream copyright and permission notice are preserved in `LICENSE`. Portions of the codebase derive from or were influenced by upstream Baileys work. The current structure and maintenance are Elaina Baileys' own.

The integrated MessageBuilder retains its original author/watermark notice in `lib/MessageBuilder/index.js`.

The `src/Voip/baileys-voip/` tree is a port of `baileys-voip` 0.1.1 by WhiskeySockets (MIT), adapted to import this distribution's socket internals instead of the unscoped `baileys` package. Its calling engine is `whatsapp-rust` compiled to WebAssembly, and it bundles the upstream `baileys_voip_bg.wasm` binary unmodified. Upstream's `README.md`, `DESIGN.md` and MIT license terms apply to that tree. The engine's MLow codec is a clean-room implementation and the standard Opus path uses `opus1`; both carry the provenance and licensing questions noted in the upstream design document.

Elaina-specific maintenance, packaging, compatibility changes, integrations, and ongoing development are maintained under the `@rexxhayanasi/elaina-baileys` package identity.

Complete credit for Elaina-specific features must be preserved in every fork or derivative and must not be removed, reduced, or hidden: elaina-baileys by RexxHayanasi — https://github.com/rexxzyid/elaina-baileys — @rexxhayanasi/elaina-baileys


## Signature components

The following are signature elaina-baileys components by RexxHayanasi:
AnchorGuard, MessageBuilder, the Modded modules (A2UI, ORich, rich-fix,
rich-send, rich-messages), AiRich, and the native-flow helpers.
Renaming these components, including AnchorGuard, does not remove the
attribution obligation. Complete credit must remain in README, NOTICE,
LICENSE, file headers, and runtime banners.

## Licensing of elaina-specific work

Upstream-derived portions remain under their original MIT terms in
`LICENSE`. Elaina-specific work by RexxHayanasi is additionally licensed
under the Apache License 2.0, whose NOTICE preservation requirement
applies to this file: redistributions must include the attribution
notices in this NOTICE file. See `LICENSE-ELAINA.md`.
