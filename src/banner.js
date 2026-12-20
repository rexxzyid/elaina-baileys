/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { existsSync, readFileSync } from 'fs';
import { sep } from 'path';
import { fileURLToPath } from 'url';
import { DEFAULT_CONNECTION_CONFIG } from './Defaults/index.js';

const RESET = '\x1b[0m';
const DECORATION = '═'.repeat(54);

const STYLES = {
    red: '91',
    green: '92',
    yellow: '93',
    white: '97',
    dim: '2'
};

const readPackage = () => {
    try {
        return JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    }
    catch {
        return { name: '@rexxhayanasidev/elaina-baileys', version: 'unknown', engines: {} };
    }
};

const detectSource = () => {
    const location = fileURLToPath(import.meta.url);
    if (location.includes(`${sep}node_modules${sep}`)) {
        return 'npm';
    }
    try {
        if (existsSync(new URL('../.git', import.meta.url))) {
            return 'github';
        }
    }
    catch {
        return 'local';
    }
    return 'local';
};

const minimumNode = (engines = {}) => {
    const match = /(\d+)/.exec(engines.node || '');
    return match ? Number(match[1]) : null;
};

const paintFor = (enabled) => (style, text) => enabled ? `\x1b[${STYLES[style]}m${text}${RESET}` : text;

export const buildStartupBanner = (options = {}) => {
    const pkg = options.packageJson || readPackage();
    const env = options.env || process.env;
    const source = options.source || detectSource();
    const clientVersion = options.clientVersion || DEFAULT_CONNECTION_CONFIG.version;
    const nodeVersion = options.nodeVersion || process.version;
    const enabled = options.color ?? (env.NO_COLOR == null && Boolean(process.stdout.isTTY));
    const paint = paintFor(enabled);
    const minimum = minimumNode(pkg.engines);
    const nodeMajor = Number(nodeVersion.replace(/^v/, '').split('.')[0]);
    const nodeOk = minimum === null || nodeMajor >= minimum;
    const name = pkg.name || '@rexxhayanasidev/elaina-baileys';
    const version = pkg.version || 'unknown';
    const nodeStatus = nodeOk
        ? paint('green', '✔')
        : paint('red', `✖ butuh >=${minimum}`);
    let timeZone = null;
    try {
        timeZone = typeof Intl !== 'undefined' && Intl.DateTimeFormat
            ? Intl.DateTimeFormat().resolvedOptions().timeZone
            : null;
    }
    catch {
        timeZone = null;
    }
    const environment = [`NODE_ENV=${env.NODE_ENV || 'development'}`, `TZ=${env.TZ || timeZone || 'system'}`].join(' · ');
    return [
        `${paint('red', '🎄')} ${paint('red', DECORATION)} ${paint('red', '🎄')}`,
        `   ${paint('green', '❄')}  ${paint('white', 'Selamat Natal dari Elaina Baileys')}`,
        `   ${paint('yellow', '🎁')}  ${paint('dim', 'Paket')}      ${paint('white', `${name}@${version}`)} ${paint('dim', `(${source})`)}`,
        `   ${paint('yellow', '⭐')}  ${paint('dim', 'Node')}       ${paint('white', nodeVersion)} · ${process.platform} ${process.arch} ${nodeStatus}`,
        `   ${paint('yellow', '🔔')}  ${paint('dim', 'WA Web')}     ${paint('white', clientVersion.join('.'))}`,
        `   ${paint('yellow', '🎅')}  ${paint('dim', 'Lingkungan')} ${paint('white', environment)}`,
        `   ${paint('yellow', '⭐')}  ${paint('dim', 'Maintainer')} ${paint('white', 'RexxHayanasi')} ${paint('dim', 'github.com/rexxzyid/elaina-baileys')}`,
        `${paint('red', '🎄')} ${paint('red', DECORATION)} ${paint('red', '🎄')}`
    ].join('\n');
};

let printed = false;

export const printStartupBanner = (options = {}) => {
    const env = options.env || process.env;
    if (printed || env.ELAINA_BANNER === '0' || env.ELAINA_BANNER === 'false') {
        return false;
    }
    printed = true;
    console.log(buildStartupBanner({ ...options, env }));
    return true;
};
