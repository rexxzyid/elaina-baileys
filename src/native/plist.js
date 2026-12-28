/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
const escapeXml = (text) => String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const unescapeXml = (text) => String(text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");

const encodeValue = (value) => {
    if (value === true) return '<true/>';
    if (value === false) return '<false/>';
    if (value === null || value === undefined) return '<string></string>';
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
        return `<data>${Buffer.from(value).toString('base64')}</data>`;
    }
    if (typeof value === 'bigint') return `<integer>${value}</integer>`;
    if (typeof value === 'number') {
        return Number.isInteger(value) ? `<integer>${value}</integer>` : `<real>${value}</real>`;
    }
    if (value instanceof Date) return `<date>${value.toISOString()}</date>`;
    if (Array.isArray(value)) return `<array>${value.map(encodeValue).join('')}</array>`;
    if (typeof value === 'object') {
        return `<dict>${Object.keys(value).map(k => `<key>${escapeXml(k)}</key>${encodeValue(value[k])}`).join('')}</dict>`;
    }
    return `<string>${escapeXml(value)}</string>`;
};

export const writeXml = (value) => '<?xml version="1.0" encoding="UTF-8"?>' +
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">' +
    `<plist version="1.0">${encodeValue(value)}</plist>`;

export const parse = (input) => {
    const xml = Buffer.isBuffer(input) ? input.toString('utf8') : String(input);
    let pos = 0;
    const skip = () => {
        for (;;) {
            while (pos < xml.length && /\s/.test(xml[pos])) pos++;
            if (xml.startsWith('<!--', pos)) {
                const end = xml.indexOf('-->', pos);
                pos = end < 0 ? xml.length : end + 3;
                continue;
            }
            if (xml.startsWith('<?', pos)) {
                const end = xml.indexOf('?>', pos);
                pos = end < 0 ? xml.length : end + 2;
                continue;
            }
            if (xml.startsWith('<!DOCTYPE', pos)) {
                const end = xml.indexOf('>', pos);
                pos = end < 0 ? xml.length : end + 1;
                continue;
            }
            break;
        }
    };
    const readTag = () => {
        skip();
        if (xml[pos] !== '<') {
            throw new Error('plist: expected tag');
        }
        const end = xml.indexOf('>', pos);
        if (end < 0) {
            throw new Error('plist: unterminated tag');
        }
        const raw = xml.slice(pos + 1, end).trim();
        pos = end + 1;
        const selfClosing = raw.endsWith('/');
        const content = selfClosing ? raw.slice(0, -1).trim() : raw;
        const space = content.indexOf(' ');
        const name = space < 0 ? content : content.slice(0, space);
        return { name, selfClosing };
    };
    const readText = (name) => {
        const end = xml.indexOf(`</${name}>`, pos);
        if (end < 0) {
            throw new Error(`plist: missing </${name}>`);
        }
        const text = xml.slice(pos, end);
        pos = end + name.length + 3;
        return text;
    };
    const parseValue = () => {
        const tag = readTag();
        switch (tag.name) {
            case 'true':
                return true;
            case 'false':
                return false;
            case 'string':
                return tag.selfClosing ? '' : unescapeXml(readText('string'));
            case 'data':
                return tag.selfClosing ? Buffer.alloc(0) : Buffer.from(readText('data').replace(/\s+/g, ''), 'base64');
            case 'integer':
                return tag.selfClosing ? 0 : Number(readText('integer').trim());
            case 'real':
                return tag.selfClosing ? 0 : Number(readText('real').trim());
            case 'date':
                return tag.selfClosing ? new Date(0) : new Date(readText('date').trim());
            case 'array': {
                const out = [];
                if (tag.selfClosing) return out;
                for (;;) {
                    skip();
                    if (xml.startsWith('</array>', pos)) {
                        pos += 8;
                        return out;
                    }
                    out.push(parseValue());
                }
            }
            case 'dict': {
                const out = {};
                if (tag.selfClosing) return out;
                for (;;) {
                    skip();
                    if (xml.startsWith('</dict>', pos)) {
                        pos += 7;
                        return out;
                    }
                    const keyTag = readTag();
                    if (keyTag.name !== 'key') {
                        throw new Error('plist: expected key');
                    }
                    const key = keyTag.selfClosing ? '' : unescapeXml(readText('key'));
                    out[key] = parseValue();
                }
            }
            case 'plist': {
                if (tag.selfClosing) return null;
                const value = parseValue();
                skip();
                if (xml.startsWith('</plist>', pos)) {
                    pos += 8;
                }
                return value;
            }
            default:
                throw new Error(`plist: unsupported tag ${tag.name}`);
        }
    };
    return parseValue();
};
