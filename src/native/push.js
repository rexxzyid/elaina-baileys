/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { getFcmPushToken, receiveFcmCode, isFcmEnabled } from './fcm.js';
import { getApnsPushToken, receiveApnsCode, isApnsEnabled } from './apns.js';

export const supportsNativePush = (device) => Boolean(device && (device.os === 'android' || device.os === 'ios'));

export const getPushToken = async (store, device) => {
    if (device?.os === 'android') {
        return getFcmPushToken(store, device);
    }
    if (device?.os === 'ios') {
        return getApnsPushToken(store, device);
    }
    return null;
};

export const receivePushCode = async (store, device, opts = {}) => {
    if (device?.os === 'android') {
        return receiveFcmCode(store, device, opts);
    }
    if (device?.os === 'ios') {
        return receiveApnsCode(store, device, opts);
    }
    return null;
};

export const isNativePushEnabled = (device) => device?.os === 'android'
    ? isFcmEnabled()
    : device?.os === 'ios'
        ? isApnsEnabled()
        : false;
