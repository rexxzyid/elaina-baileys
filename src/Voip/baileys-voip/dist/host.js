/**
 * Contract between the TypeScript layer and the WASM module built from packages/voip/rust.
 *
 * The WASM module wraps whatsapp-rust's `voip::direct` API (DirectCallHost + call_pcm / accept_pcm /
 * ingest / terminate) and its resident media engine (WacoreVoipMediaBackend::with_host). Everything
 * in this file is implemented in TypeScript and handed to the WASM module as plain JS objects.
 *
 * Nodes cross the boundary as WhatsApp binary-encoded bytes (the same bytes Baileys'
 * `encodeBinaryNode` produces and `decodeBinaryNode` reads, leading flag byte included), so no JSON
 * node shape has to be kept in sync with wacore.
 */
export {};
