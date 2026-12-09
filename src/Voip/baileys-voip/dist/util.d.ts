import type { Call, CallStatus } from './call.js';
import type { AudioPlayer, AudioPlayerStatus } from './player.js';
import type { VideoPlayer, VideoPlayerStatus } from './video-player.js';
/**
 * Resolves with `target` once it is in `status`, or rejects after `timeoutOrSignal` (milliseconds
 * or an AbortSignal). Same contract as discord.js' entersState.
 */
export declare function entersState<T extends Call>(target: T, status: CallStatus, timeoutOrSignal: number | AbortSignal): Promise<T>;
export declare function entersState<T extends AudioPlayer>(target: T, status: AudioPlayerStatus, timeoutOrSignal: number | AbortSignal): Promise<T>;
export declare function entersState<T extends VideoPlayer>(target: T, status: VideoPlayerStatus, timeoutOrSignal: number | AbortSignal): Promise<T>;
