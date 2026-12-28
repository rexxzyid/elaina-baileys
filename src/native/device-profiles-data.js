/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
/* Native device profile data adapted from whalibmob (MIT, Kunboruto20). */
import { randomInt } from 'crypto';
import { Boom } from '@hapi/boom';

export const PLATFORM = {
  "ANDROID": 0,
  "IOS": 1,
  "ANDROID_BUSINESS": 10,
  "IOS_BUSINESS": 12,
  "WEB": 14
};
export const WHATSAPP_PACKAGE = "com.whatsapp";
export const WHATSAPP_BUSINESS_PACKAGE = "com.whatsapp.w4b";
export const IOS_BUNDLE_ID = "net.whatsapp.WhatsApp";
export const IOS_BUSINESS_BUNDLE_ID = "net.whatsapp.WhatsAppSMB";
export const IOS_STATIC_TOKEN = "0a1mLfGUIBVrMKF1RdvLI5lkRBvof6vn0fD2QRSM";
export const IOS_BUSINESS_STATIC_TOKEN = "USUDuDYDeQhY4RF2fCSp5m3F6kJ1M2J8wS7bbNA2";
export const IOS_VERSION_FALLBACK = "2.26.49.75";
export const ANDROID_VERSION_FALLBACK = "2.26.49.78";
export const IOS_USER_AGENT = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1";
export const IOS_DEVICE = {
  "os": "ios",
  "platform": 1,
  "model": "iPhone 18 Pro Max",
  "manufacturer": "Apple",
  "osVersion": "27.3",
  "osBuildNumber": "24C69",
  "modelId": "iPhone19,7",
  "deviceModelType": 2
};
export const IOS_DEVICE_PROFILES = {
  "iphoneduo": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone Duo",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone19,4",
    "deviceModelType": 2
  },
  "iphone18promax": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 18 Pro Max",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone19,7",
    "deviceModelType": 2
  },
  "iphone18pro": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 18 Pro",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone19,2",
    "deviceModelType": 2
  },
  "iphone17promax": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 17 Pro Max",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone18,2",
    "deviceModelType": 2
  },
  "iphone17pro": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 17 Pro",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone18,1",
    "deviceModelType": 2
  },
  "iphone17": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 17",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone18,3",
    "deviceModelType": 2
  },
  "iphone17e": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 17e",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone18,5",
    "deviceModelType": 2
  },
  "iphoneair": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone Air",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone18,4",
    "deviceModelType": 2
  },
  "iphone16promax": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 16 Pro Max",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone17,2",
    "deviceModelType": 2
  },
  "iphone16pro": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 16 Pro",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone17,1",
    "deviceModelType": 2
  },
  "iphone15pro": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 15 Pro",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone16,1",
    "deviceModelType": 2
  },
  "iphone15": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 15",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone15,4",
    "deviceModelType": 2
  },
  "iphone14": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 14",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone14,7",
    "deviceModelType": 2
  },
  "iphone14pro": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 14 Pro",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone15,2",
    "deviceModelType": 2
  },
  "iphone13": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 13",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone14,5",
    "deviceModelType": 2
  },
  "iphone12": {
    "os": "ios",
    "platform": 1,
    "model": "iPhone 12",
    "manufacturer": "Apple",
    "osVersion": "27.3",
    "osBuildNumber": "24C69",
    "modelId": "iPhone13,2",
    "deviceModelType": 1
  }
};
export const ANDROID_DEVICE_PROFILES = {
  "samsung-s26-ultra": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy S26 Ultra",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-S948B",
    "codename": "m3q",
    "deviceModelType": 2,
    "ram": "10.83",
    "firstApiLevel": 36
  },
  "samsung-s26": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy S26",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-S942B",
    "codename": "m1s",
    "deviceModelType": 2,
    "ram": "11.36",
    "firstApiLevel": 36
  },
  "samsung-a57": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A57 5G",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-A576B",
    "codename": "a57x",
    "deviceModelType": 1,
    "ram": "7.26",
    "firstApiLevel": 36
  },
  "samsung-a56": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A56 5G",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-A566B",
    "codename": "a56x",
    "deviceModelType": 1,
    "ram": "7.25",
    "firstApiLevel": 35
  },
  "samsung-a36": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A36 5G",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-A366B",
    "codename": "a36xq",
    "deviceModelType": 1,
    "ram": "7.18",
    "firstApiLevel": 35
  },
  "samsung-a17-5g": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A17 5G",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-A176B",
    "codename": "a17x",
    "deviceModelType": 1,
    "ram": "7.29",
    "firstApiLevel": 35
  },
  "pixel11pro": {
    "os": "android",
    "platform": 0,
    "model": "Pixel 11 Pro",
    "manufacturer": "Google",
    "osVersion": "17",
    "osBuildNumber": "CP4A.261205.008.B2",
    "modelId": "Pixel 11 Pro",
    "codename": "grizzly",
    "deviceModelType": 2,
    "ram": "15.29",
    "firstApiLevel": 37
  },
  "pixel10pro": {
    "os": "android",
    "platform": 0,
    "model": "Pixel 10 Pro",
    "manufacturer": "Google",
    "osVersion": "17",
    "osBuildNumber": "CP4A.261205.008.B3",
    "modelId": "Pixel 10 Pro",
    "codename": "blazer",
    "deviceModelType": 2,
    "ram": "15.21",
    "firstApiLevel": 36
  },
  "pixel9pro": {
    "os": "android",
    "platform": 0,
    "model": "Pixel 9 Pro",
    "manufacturer": "Google",
    "osVersion": "17",
    "osBuildNumber": "CP4A.261205.008.B2",
    "modelId": "Pixel 9 Pro",
    "codename": "caiman",
    "deviceModelType": 2,
    "ram": "15.19",
    "firstApiLevel": 34
  },
  "samsung-s25-ultra": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy S25 Ultra",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-S938B",
    "codename": "pa3q",
    "deviceModelType": 2,
    "ram": "11.55",
    "firstApiLevel": 35
  },
  "samsung-s25": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy S25",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-S931B",
    "codename": "pa1q",
    "deviceModelType": 2,
    "ram": "11.55",
    "firstApiLevel": 35
  },
  "samsung-s24": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy S24",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-S921B",
    "codename": "e1s",
    "deviceModelType": 2,
    "ram": "7.63",
    "firstApiLevel": 34
  },
  "samsung-s23": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy S23",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-S911B",
    "codename": "dm1q",
    "deviceModelType": 2,
    "ram": "7.63",
    "firstApiLevel": 33
  },
  "samsung-s23-ultra": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy S23 Ultra",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-S918B",
    "codename": "dm3q",
    "deviceModelType": 2,
    "ram": "11.55",
    "firstApiLevel": 33
  },
  "samsung-a55": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A55",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-A556B",
    "codename": "a55x",
    "deviceModelType": 1,
    "ram": "7.44",
    "firstApiLevel": 34
  },
  "samsung-a16-5g": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A16 5G",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-A166B",
    "codename": "a16x",
    "deviceModelType": 1,
    "ram": "5.62",
    "firstApiLevel": 34
  },
  "samsung-a15-5g": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A15 5G",
    "manufacturer": "samsung",
    "osVersion": "16",
    "osBuildNumber": "BP4A.251205.006",
    "modelId": "SM-A156B",
    "codename": "a15x",
    "deviceModelType": 1,
    "ram": "5.62",
    "firstApiLevel": 34
  },
  "samsung-a35-5g": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A35 5G",
    "manufacturer": "samsung",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "SM-A356B",
    "codename": "a35x",
    "deviceModelType": 1,
    "ram": "7.44",
    "firstApiLevel": 34
  },
  "samsung-a14": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A14",
    "manufacturer": "samsung",
    "osVersion": "15",
    "osBuildNumber": "AP3A.240905.015.A2",
    "modelId": "SM-A145F",
    "codename": "a14",
    "deviceModelType": 1,
    "ram": "3.63",
    "firstApiLevel": 33
  },
  "samsung-a05s": {
    "os": "android",
    "platform": 0,
    "model": "Samsung Galaxy A05s",
    "manufacturer": "samsung",
    "osVersion": "15",
    "osBuildNumber": "AP3A.240905.015.A2",
    "modelId": "SM-A057F",
    "codename": "a05s",
    "deviceModelType": 1,
    "ram": "3.63",
    "firstApiLevel": 33
  },
  "redmi-note-13": {
    "os": "android",
    "platform": 0,
    "model": "Redmi Note 13 5G",
    "manufacturer": "Xiaomi",
    "osVersion": "15",
    "osBuildNumber": "AP3A.240905.015.A2",
    "modelId": "2312DRAABG",
    "codename": "gold",
    "deviceModelType": 1,
    "ram": "5.62",
    "firstApiLevel": 33
  },
  "pixel8pro": {
    "os": "android",
    "platform": 0,
    "model": "Pixel 8 Pro",
    "manufacturer": "Google",
    "osVersion": "17",
    "osBuildNumber": "CP4A.261205.008.B2",
    "modelId": "Pixel 8 Pro",
    "codename": "husky",
    "deviceModelType": 2,
    "ram": "11.44",
    "firstApiLevel": 34
  },
  "pixel8": {
    "os": "android",
    "platform": 0,
    "model": "Pixel 8",
    "manufacturer": "Google",
    "osVersion": "17",
    "osBuildNumber": "CP4A.261205.008.B2",
    "modelId": "Pixel 8",
    "codename": "shiba",
    "deviceModelType": 2,
    "ram": "7.53",
    "firstApiLevel": 34
  },
  "pixel7": {
    "os": "android",
    "platform": 0,
    "model": "Pixel 7",
    "manufacturer": "Google",
    "osVersion": "17",
    "osBuildNumber": "CP4A.261205.008.B2",
    "modelId": "Pixel 7",
    "codename": "panther",
    "deviceModelType": 2,
    "ram": "7.53",
    "firstApiLevel": 33
  },
  "pixel7a": {
    "os": "android",
    "platform": 0,
    "model": "Pixel 7a",
    "manufacturer": "Google",
    "osVersion": "17",
    "osBuildNumber": "CP4A.261205.008.B2",
    "modelId": "Pixel 7a",
    "codename": "lynx",
    "deviceModelType": 1,
    "ram": "7.44",
    "firstApiLevel": 33
  },
  "xiaomi14": {
    "os": "android",
    "platform": 0,
    "model": "Xiaomi 14",
    "manufacturer": "Xiaomi",
    "osVersion": "16",
    "osBuildNumber": "BP2A.250605.031.A3",
    "modelId": "23127PN0CG",
    "codename": "houji",
    "deviceModelType": 2,
    "ram": "11.36",
    "firstApiLevel": 34
  },
  "xiaomi13": {
    "os": "android",
    "platform": 0,
    "model": "Xiaomi 13",
    "manufacturer": "Xiaomi",
    "osVersion": "16",
    "osBuildNumber": "BP2A.250605.031.A3",
    "modelId": "2211133G",
    "codename": "fuxi",
    "deviceModelType": 2,
    "ram": "7.51",
    "firstApiLevel": 33
  },
  "oneplus12": {
    "os": "android",
    "platform": 0,
    "model": "OnePlus 12",
    "manufacturer": "OnePlus",
    "osVersion": "17",
    "osBuildNumber": "CP2A.260605.016",
    "modelId": "CPH2573",
    "codename": "OP595DL1",
    "deviceModelType": 2,
    "ram": "11.48",
    "firstApiLevel": 34
  },
  "oneplus11": {
    "os": "android",
    "platform": 0,
    "model": "OnePlus 11",
    "manufacturer": "OnePlus",
    "osVersion": "16",
    "osBuildNumber": "TP1A.220905.001",
    "modelId": "CPH2449",
    "codename": "OP594DL1",
    "deviceModelType": 2,
    "ram": "15.32",
    "firstApiLevel": 33
  },
  "oppo-find-x7": {
    "os": "android",
    "platform": 0,
    "model": "OPPO Find X7",
    "manufacturer": "OPPO",
    "osVersion": "16",
    "osBuildNumber": "BP2A.250605.015",
    "modelId": "CPH2599",
    "deviceModelType": 2,
    "ram": "11.40",
    "firstApiLevel": 34
  },
  "realme-gt5": {
    "os": "android",
    "platform": 0,
    "model": "realme GT 5 Pro",
    "manufacturer": "realme",
    "osVersion": "16",
    "osBuildNumber": "BP2A.250605.015",
    "modelId": "RMX3888",
    "codename": "RE5C37",
    "deviceModelType": 2,
    "ram": "15.28",
    "firstApiLevel": 34
  }
};
export const DEFAULT_IOS_KEY = "iphone18promax";
export const DEFAULT_ANDROID_KEY = "samsung-a16-5g";
export const DEFAULT_ANDROID_POOL = [
  "samsung-a16-5g",
  "samsung-a15-5g",
  "samsung-a35-5g",
  "samsung-a14",
  "redmi-note-13",
  "samsung-s25-ultra",
  "samsung-s24",
  "pixel8"
];
