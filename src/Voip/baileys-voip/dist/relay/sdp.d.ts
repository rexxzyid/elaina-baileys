import type { RelayEndpoint } from '../host.js';
/** The UDP, passive-relay answer from WAWebVoipRelayConnectionUtils.createAnswerSdp. */
export declare function buildRelayAnswerSdp(offer: string, { ip, port, iceUfrag, icePwd }: RelayEndpoint): string;
