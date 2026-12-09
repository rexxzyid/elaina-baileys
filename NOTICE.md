# Elaina Baileys Notices

Elaina Baileys is an independently maintained fork/distribution in the Baileys ecosystem.

The upstream copyright and permission notice are preserved in `LICENSE`. Portions of the codebase derive from or were influenced by upstream Baileys work and subsequent forks, including the ItsLia lineage used as a development base.

The integrated MessageBuilder retains its original author/watermark notice in `lib/MessageBuilder/index.js`.

The VoIP calling stack in `src/Voip/` derives from work by ShellTear, whose `baileys-caller` project first showed the WhatsApp Web VoIP WASM engine could be driven from Node. It has been ported to ESM, reworked to run on the caller's existing socket, and maintained here since. The WhatsApp Web resources it drives are vendored unmodified under `src/assets/wasm/`, with their provenance, checksums and capability surface described in the README there.

The `src/Voip/baileys-voip/` tree is a port of `baileys-voip` 0.1.1 by WhiskeySockets (MIT), adapted to import this distribution's socket internals instead of the unscoped `baileys` package. Its calling engine is `whatsapp-rust` compiled to WebAssembly, and it bundles the upstream `baileys_voip_bg.wasm` binary unmodified. Upstream's `README.md`, `DESIGN.md` and MIT license terms apply to that tree. The engine's MLow codec is a clean-room implementation and the standard Opus path uses `opus1`; both carry the provenance and licensing questions noted in the upstream design document.

Elaina-specific maintenance, packaging, compatibility changes, integrations, and ongoing development are maintained under the `@rexxhayanasi/elaina-baileys` package identity.
