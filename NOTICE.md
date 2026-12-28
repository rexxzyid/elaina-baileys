# Elaina Baileys Notices

Elaina Baileys is an independently maintained fork/distribution in the Baileys ecosystem.

The upstream copyright and permission notice are preserved in `LICENSE`. Portions of the codebase derive from or were influenced by upstream Baileys work. The current structure and maintenance are Elaina Baileys' own.

The integrated MessageBuilder retains its original author/watermark notice in `lib/MessageBuilder/index.js`.

The `src/Voip/baileys-voip/` tree is a port of `baileys-voip` 0.1.1 by WhiskeySockets (MIT), adapted to import this distribution's socket internals instead of the unscoped `baileys` package. Its calling engine is `whatsapp-rust` compiled to WebAssembly, and it bundles the upstream `baileys_voip_bg.wasm` binary unmodified. Upstream's `README.md`, `DESIGN.md` and MIT license terms apply to that tree. The engine's MLow codec is a clean-room implementation and the standard Opus path uses `opus1`; both carry the provenance and licensing questions noted in the upstream design document.

Elaina-specific maintenance, packaging, compatibility changes, integrations, and ongoing development are maintained under the `@rexxhayanasidev/elaina-baileys` package identity.

Complete credit for Elaina-specific features must be preserved in every fork or derivative and must not be removed, reduced, or hidden: elaina-baileys by RexxHayanasi — https://github.com/rexxzyid/elaina-baileys — @rexxhayanasidev/elaina-baileys

Portions of the native mobile transport, device/registration emulation, attestation helpers, push transports, passkey linking and primary companion approval reference implementation are adapted from whalibmob by Kunboruto20 (MIT), https://github.com/Kunboruto20/whalibmob. The MIT license and attribution apply to those adapted portions.
