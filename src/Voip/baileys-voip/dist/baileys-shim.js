/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
export { assertMeId } from '../../../auth/utils.js';
export { DEF_TAG_PREFIX } from '../../../Defaults/index.js';
export { encodeSignedDeviceIdentity } from '../../../protocol/validate-connection.js';
export { issueTcTokenIfNeeded, readTcToken } from '../../../protocol/tc-token.js';
export { decodeBinaryNode } from '../../../WABinary/decode.js';
export { encodeBinaryNode } from '../../../WABinary/encode.js';
export { isHostedLidUser, isHostedPnUser, isLidUser, isPnUser, jidDecode, jidEncode, jidNormalizedUser, transferDevice } from '../../../WABinary/jid-utils.js';
