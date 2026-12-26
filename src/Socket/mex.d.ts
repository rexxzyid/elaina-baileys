/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import type { ArgoWireType } from '../protocol/argo.js';

export interface RegisterArgoSchemaOptions {
    wrapExecutionResult?: boolean;
}

export function registerArgoSchema(key: string, wireType: ArgoWireType, options?: RegisterArgoSchemaOptions): ArgoWireType;
export function unregisterArgoSchema(key: string): boolean;
export function getArgoSchema(queryId?: string, dataPath?: string): ArgoWireType | undefined;
export function loadArgoWireTypeStore(input: Buffer | Uint8Array, aliasMap?: Map<string, string> | Record<string, string>): Map<string, ArgoWireType>;
export function parseArgoAdminCapabilities(content: Buffer | Uint8Array, queryId?: string, dataPath?: string): any;
export function parseArgoNewsletterMetadata(content: Buffer | Uint8Array, queryId?: string, dataPath?: string): any;
export function parseArgoMexResult(content: Buffer | Uint8Array, queryId?: string, dataPath?: string): any;
export function parseMexNotificationPayload(payloadNode: any, opName?: string, fallbackFormat?: string): any;
export function executeWMexQuery(variables: any, queryId: any, dataPath: any, query: any, generateMessageTag: any): Promise<any>;
