import type * as Glue from '@rexxhayanasidev/wangcap-id-bridge';
export type WasmCall = Glue.VoipCall;
export type VoipEngine = Glue.VoipEngine;
/** The generated bindings, once `loadEngine()` initialised them. */
export type WasmModule = typeof Glue;
type EngineLogger = {
    level?: string;
    child?: (bindings: Record<string, unknown>) => EngineLogger;
} & Partial<Record<'trace' | 'debug' | 'info' | 'warn' | 'error', (obj: unknown, msg?: string) => void>>;
/** Sends the engine's Rust log records to `logger` at its level, tagged `module: baileys-voip`. */
export declare function forwardEngineLogs(wasm: WasmModule, logger: EngineLogger | undefined): void;
/**
 * Loads the calling engine once. Node reads the file; browsers and bundlers fetch it. The glue is
 * imported here rather than at module load, so code that injects a fake engine (the tests) never
 * needs the generated `pkg/`. A failed load is forgotten, so the next call retries it.
 */
export declare function loadEngine(): Promise<WasmModule>;
export {};
