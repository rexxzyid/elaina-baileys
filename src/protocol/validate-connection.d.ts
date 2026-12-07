/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export function generateLoginNode(userJid: any, config: any): proto.ClientPayload;
export function generateRegistrationNode({ registrationId, signedPreKey, signedIdentityKey }: {
    registrationId: any;
    signedPreKey: any;
    signedIdentityKey: any;
}, config: any): proto.ClientPayload;
export function configureSuccessfulPairing(stanza: any, { advSecretKey, signedIdentityKey, signalIdentities, noiseKey }: {
    advSecretKey: any;
    signedIdentityKey: any;
    signalIdentities: any;
    noiseKey?: {
        public: any;
    };
}): {
    creds: {
        account: proto.ADVSignedDeviceIdentity;
        me: {
            id: any;
            name: any;
            lid: any;
        };
        signalIdentities: any[];
        platform: any;
        registered: boolean;
    };
    reply: {
        tag: string;
        attrs: {
            to: string;
            type: string;
            id: any;
        };
        content: {
            tag: string;
            attrs: {};
            content: {
                tag: string;
                attrs: {
                    'key-index': string;
                };
                content: any;
            }[];
        }[];
    };
    canonical: import('./canonical-registration.js').CanonicalRegistration;
};
export function encodeSignedDeviceIdentity(account: any, includeSignatureKey: any): any;
import { proto } from '../../WAProto/index.js';
