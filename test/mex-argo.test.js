import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    ArgoError,
    ArgoWire,
    decodeArgoMessage,
    decodeArgoWireTypeStore,
    encodeArgoHeader,
    encodeArgoMessage,
    encodeArgoWireTypeStore,
    parseArgoHeader
} from '../src/protocol/argo.js';
import {
    executeWMexQuery,
    loadArgoWireTypeStore,
    parseArgoAdminCapabilities,
    parseArgoMexResult,
    parseArgoNewsletterMetadata,
    parseMexNotificationPayload,
    registerArgoSchema,
    unregisterArgoSchema
} from '../src/Socket/mex.js';
import { QueryIds, XWAPaths } from '../src/Types/Mex.js';

const LIVE_ADMIN_CAPABILITIES_PAYLOAD = Buffer.from(
    '04f001494e53494748545341444d494e5f434f4e544558545f434152445f315155455354494f4e5f524553504f4e53455f4c494b455341444d494e5f4e4f54494649434154494f4e5350484f544f5f504f4c4c5350494e4e45445f4d455353414745535155455354494f4e535155495a5448524541445f4d454e553a313230333633343130313534363036373935406e6577736c65747465721e00001210282e26161e1208163a0303',
    'hex'
);

const ADMIN_CAPABILITIES_SCHEMA = ArgoWire.executionResult(
    ArgoWire.record([
        ArgoWire.field('xwa2_newsletter_admin', ArgoWire.nullable(ArgoWire.record([
            ArgoWire.field('capabilities', ArgoWire.array(ArgoWire.block(ArgoWire.string(), 'XWA2NewsletterAdminCapability', true))),
            ArgoWire.field('id', ArgoWire.block(ArgoWire.string(), 'ID', true))
        ])))
    ])
);

const NEWSLETTER_METADATA_SCHEMA = ArgoWire.executionResult(
    ArgoWire.record([
        ArgoWire.field('xwa2_newsletter', ArgoWire.nullable(ArgoWire.record([
            ArgoWire.field('id', ArgoWire.block(ArgoWire.string(), 'ID', true)),
            ArgoWire.field('state', ArgoWire.nullable(ArgoWire.record([
                ArgoWire.field('type', ArgoWire.block(ArgoWire.string(), 'XWA2NewsletterStateType', true))
            ]))),
            ArgoWire.field('thread_metadata', ArgoWire.nullable(ArgoWire.record([
                ArgoWire.field('creation_time', ArgoWire.nullable(ArgoWire.block(ArgoWire.string(), 'String', true)), true),
                ArgoWire.field('name', ArgoWire.nullable(ArgoWire.record([
                    ArgoWire.field('id', ArgoWire.block(ArgoWire.string(), 'ID', true)),
                    ArgoWire.field('text', ArgoWire.block(ArgoWire.string(), 'String', true)),
                    ArgoWire.field('update_time', ArgoWire.block(ArgoWire.string(), 'String', true))
                ]))),
                ArgoWire.field('subscribers_count', ArgoWire.nullable(ArgoWire.block(ArgoWire.varint(), 'Int', false))),
                ArgoWire.field('verification', ArgoWire.nullable(ArgoWire.block(ArgoWire.string(), 'XWA2NewsletterVerificationState', true)))
            ]))),
            ArgoWire.field('viewer_metadata', ArgoWire.nullable(ArgoWire.record([
                ArgoWire.field('role', ArgoWire.block(ArgoWire.string(), 'XWA2NewsletterRole', true)),
                ArgoWire.field('muted', ArgoWire.block(ArgoWire.boolean(), 'Boolean', false))
            ])), true)
        ])))
    ])
);

test('argo admin capabilities decodes live WhatsApp capture and round-trips byte-for-byte', () => {
    const header = parseArgoHeader(LIVE_ADMIN_CAPABILITIES_PAYLOAD);
    assert.deepEqual(header, {
        inlineEverything: false,
        selfDescribing: false,
        outOfBandFieldErrors: true,
        selfDescribingErrors: false,
        nullTerminatedStrings: false,
        noDeduplication: false,
        hasUserFlags: false,
        userFlags: undefined,
        byteLength: 1
    });

    const decoded = parseArgoAdminCapabilities(
        LIVE_ADMIN_CAPABILITIES_PAYLOAD,
        QueryIds.ADMIN_CAPABILITIES,
        XWAPaths.xwa2_newsletter_admin_capabilities
    );
    assert.deepEqual(decoded, {
        data: {
            xwa2_newsletter_admin: {
                capabilities: [
                    'INSIGHTS',
                    'ADMIN_CONTEXT_CARD_1',
                    'QUESTION_RESPONSE_LIKES',
                    'ADMIN_NOTIFICATIONS',
                    'PHOTO_POLLS',
                    'PINNED_MESSAGES',
                    'QUESTIONS',
                    'QUIZ',
                    'THREAD_MENU'
                ],
                id: '120363410154606795@newsletter'
            }
        }
    });

    const reencoded = encodeArgoMessage(decoded, ADMIN_CAPABILITIES_SCHEMA, { outOfBandFieldErrors: true });
    assert.equal(reencoded.toString('hex'), LIVE_ADMIN_CAPABILITIES_PAYLOAD.toString('hex'));
});

test('argo string backreferences use -4 offset per block (regression for -3 off-by-one bug)', () => {
    const expected = {
        data: {
            xwa2_newsletter_admin: {
                capabilities: ['INSIGHTS', 'QUIZ', 'INSIGHTS', 'QUIZ'],
                id: '120363410154606795@newsletter'
            }
        }
    };
    const encoded = encodeArgoMessage(expected, ADMIN_CAPABILITIES_SCHEMA, { outOfBandFieldErrors: true });
    const decoded = parseArgoAdminCapabilities(encoded, QueryIds.ADMIN_CAPABILITIES, 'xwa2_newsletter_admin');
    assert.deepEqual(decoded, expected);

    const schemaWithTwoBlocks = ArgoWire.record([
        ArgoWire.field('a', ArgoWire.array(ArgoWire.block(ArgoWire.string(), 'BlockA', true))),
        ArgoWire.field('b', ArgoWire.array(ArgoWire.block(ArgoWire.string(), 'BlockB', true)))
    ]);
    const twoBlockValue = {
        a: ['alpha', 'beta', 'alpha'],
        b: ['gamma', 'delta', 'gamma', 'delta']
    };
    const twoBlockEncoded = encodeArgoMessage(twoBlockValue, schemaWithTwoBlocks);
    assert.deepEqual(decodeArgoMessage(twoBlockEncoded, schemaWithTwoBlocks), twoBlockValue);
});

test('argo admin capabilities rejects truncated payload and invalid header', () => {
    assert.throws(
        () => parseArgoAdminCapabilities(LIVE_ADMIN_CAPABILITIES_PAYLOAD.subarray(0, 20), QueryIds.ADMIN_CAPABILITIES, 'xwa2_newsletter_admin'),
        /Argo MEX/
    );
    assert.throws(
        () => parseArgoHeader(Buffer.from([0x80])),
        ArgoError
    );
});

test('argo header parses all flags including multi-byte varbit user flags', () => {
    const encoded = encodeArgoHeader({
        inlineEverything: true,
        selfDescribing: true,
        outOfBandFieldErrors: true,
        selfDescribingErrors: true,
        nullTerminatedStrings: true,
        noDeduplication: true,
        userFlags: [0x55, 0x2a]
    });
    assert.equal(encoded.length, 3);
    assert.equal(encoded[0], 0x7f);
    assert.equal(encoded[1] & 1, 1);
    assert.equal(encoded[2] & 1, 0);

    const parsed = parseArgoHeader(encoded);
    assert.equal(parsed.inlineEverything, true);
    assert.equal(parsed.selfDescribing, true);
    assert.equal(parsed.outOfBandFieldErrors, true);
    assert.equal(parsed.selfDescribingErrors, true);
    assert.equal(parsed.nullTerminatedStrings, true);
    assert.equal(parsed.noDeduplication, true);
    assert.equal(parsed.hasUserFlags, true);
    assert.deepEqual(parsed.userFlags, { chunks: [0x55, 0x2a], bitLength: 14 });
    assert.equal(parsed.byteLength, 3);
});

test('argo codec round-trips all scalar, block, nullable, omittable, and flag combinations', () => {
    const complexSchema = ArgoWire.executionResult(
        ArgoWire.record([
            ArgoWire.field('str', ArgoWire.block(ArgoWire.string(), 'String', true)),
            ArgoWire.field('strRepeat', ArgoWire.block(ArgoWire.string(), 'String', true)),
            ArgoWire.field('flagTrue', ArgoWire.block(ArgoWire.boolean(), 'Boolean', false)),
            ArgoWire.field('flagFalse', ArgoWire.block(ArgoWire.boolean(), 'Boolean', false)),
            ArgoWire.field('count', ArgoWire.block(ArgoWire.varint(), 'Int', false)),
            ArgoWire.field('bigCount', ArgoWire.block(ArgoWire.varint(), 'Int', false)),
            ArgoWire.field('ratio', ArgoWire.block(ArgoWire.float64(), 'Float', false)),
            ArgoWire.field('raw', ArgoWire.block(ArgoWire.bytes(), 'Bytes', true)),
            ArgoWire.field('rawRepeat', ArgoWire.block(ArgoWire.bytes(), 'Bytes', true)),
            ArgoWire.field('tag', ArgoWire.block(ArgoWire.fixed(4), 'Fixed4', false)),
            ArgoWire.field('nullStr', ArgoWire.nullable(ArgoWire.block(ArgoWire.string(), 'String', true))),
            ArgoWire.field('nullInt', ArgoWire.nullable(ArgoWire.block(ArgoWire.varint(), 'Int', false))),
            ArgoWire.field('presentInt', ArgoWire.nullable(ArgoWire.block(ArgoWire.varint(), 'Int', false))),
            ArgoWire.field('omittedField', ArgoWire.block(ArgoWire.string(), 'String', true), true),
            ArgoWire.field('presentOmitUnlabeled', ArgoWire.block(ArgoWire.varint(), 'Int', false), true),
            ArgoWire.field('meta', ArgoWire.desc())
        ])
    );

    const payloadValue = {
        data: {
            str: 'elaina-baileys',
            strRepeat: 'elaina-baileys',
            flagTrue: true,
            flagFalse: false,
            count: -42,
            bigCount: 9007199254740995n,
            ratio: 3.141592653589793,
            raw: Buffer.from([0xde, 0xad, 0xbe, 0xef]),
            rawRepeat: Buffer.from([0xde, 0xad, 0xbe, 0xef]),
            tag: Buffer.from([1, 2, 3, 4]),
            nullStr: null,
            nullInt: null,
            presentInt: 777,
            presentOmitUnlabeled: 99,
            meta: { nested: [1, true, false, null, 'ok', 2.5] }
        },
        extensions: { trace_id: 'abc-123', latency_ms: 12 }
    };

    const flagSets = [
        {},
        { inlineEverything: true },
        { nullTerminatedStrings: true },
        { noDeduplication: true },
        { selfDescribing: true },
        { inlineEverything: true, nullTerminatedStrings: true, hasUserFlags: true, userFlags: [0x13] },
        { outOfBandFieldErrors: true, selfDescribingErrors: true }
    ];

    for (const flags of flagSets) {
        const encoded = encodeArgoMessage(payloadValue, complexSchema, flags);
        const decoded = decodeArgoMessage(encoded, complexSchema);
        assert.deepEqual(decoded, payloadValue, `failed for flags ${JSON.stringify(flags)}`);
    }
});

test('argo decodes out-of-band errors, self-describing errors, and inline field errors with paths', async () => {
    const oobErrorResult = {
        data: { xwa2_newsletter_admin: null },
        errors: [
            {
                message: 'Not Authorized',
                locations: [{ line: 2, column: 3 }],
                path: ['xwa2_newsletter_admin'],
                extensions: { error_code: 403, is_summary: false }
            }
        ]
    };

    for (const selfDescribingErrors of [false, true]) {
        const encoded = encodeArgoMessage(oobErrorResult, ADMIN_CAPABILITIES_SCHEMA, {
            outOfBandFieldErrors: true,
            selfDescribingErrors
        });
        const decoded = parseArgoAdminCapabilities(encoded, QueryIds.ADMIN_CAPABILITIES, 'xwa2_newsletter_admin');
        assert.deepEqual(decoded, oobErrorResult);

        await assert.rejects(
            () => executeWMexQuery(
                { newsletter_id: '120363410154606795@newsletter' },
                QueryIds.ADMIN_CAPABILITIES,
                'xwa2_newsletter_admin',
                async () => ({
                    tag: 'iq',
                    attrs: { type: 'result' },
                    content: [{ tag: 'result', attrs: { format: 'argo' }, content: encoded }]
                }),
                () => 'tag-1'
            ),
            (err) => err.output?.statusCode === 403 && /Not Authorized/.test(err.message)
        );
    }

    const inlineErrPayload = encodeArgoMessage(
        {
            data: {
                xwa2_newsletter_admin: {
                    __argoFieldErrors: [
                        {
                            message: 'Capability fetch failed',
                            path: ['capabilities', 0],
                            extensions: { error_code: 500 }
                        }
                    ]
                }
            }
        },
        ADMIN_CAPABILITIES_SCHEMA,
        { outOfBandFieldErrors: false, selfDescribingErrors: false }
    );
    const decodedInline = parseArgoAdminCapabilities(inlineErrPayload, QueryIds.ADMIN_CAPABILITIES, 'xwa2_newsletter_admin');
    assert.equal(decodedInline.data.xwa2_newsletter_admin, null);
    assert.deepEqual(decodedInline.errors, [
        {
            message: 'Capability fetch failed',
            path: ['xwa2_newsletter_admin', 'capabilities', 0],
            extensions: { error_code: 500 }
        }
    ]);
});

test('argo self-describing payload decodes arbitrary MEX queries without pre-registered schema', async () => {
    const payload = encodeArgoMessage(
        {
            data: {
                xwa2_username_get: {
                    username: 'elaina_dev',
                    available: true
                }
            }
        },
        undefined,
        { selfDescribing: true, outOfBandFieldErrors: true }
    );

    const response = await executeWMexQuery(
        {},
        QueryIds.USERNAME_GET,
        XWAPaths.xwa2_username_get,
        async () => ({
            tag: 'iq',
            attrs: { type: 'result' },
            content: [{ tag: 'result', attrs: { format: 'argo' }, content: payload }]
        }),
        () => 'tag-2'
    );
    assert.deepEqual(response, { username: 'elaina_dev', available: true });
});

test('argo wire type store round-trip and full newsletterMetadata decoding via loadArgoWireTypeStore', async () => {
    const storeBuf = encodeArgoWireTypeStore(new Map([
        ['WAWebMexFetchNewsletterJobQuery', NEWSLETTER_METADATA_SCHEMA],
        ['WAWebMexFetchNewsletterAdminCapabilitiesJobQuery', ADMIN_CAPABILITIES_SCHEMA]
    ]));

    const decodedStore = decodeArgoWireTypeStore(storeBuf);
    assert.deepEqual(decodedStore.get('WAWebMexFetchNewsletterJobQuery'), NEWSLETTER_METADATA_SCHEMA);
    assert.deepEqual(decodedStore.get('WAWebMexFetchNewsletterAdminCapabilitiesJobQuery'), ADMIN_CAPABILITIES_SCHEMA);

    try {
        loadArgoWireTypeStore(storeBuf, {
            WAWebMexFetchNewsletterJobQuery: QueryIds.METADATA
        });

        const metadataResult = {
            data: {
                xwa2_newsletter: {
                    id: '120363410154606795@newsletter',
                    state: { type: 'ACTIVE' },
                    thread_metadata: {
                        creation_time: '1700000000',
                        name: { id: '1', text: 'Elaina Updates', update_time: '1700000001' },
                        subscribers_count: 15420,
                        verification: 'VERIFIED'
                    },
                    viewer_metadata: {
                        role: 'OWNER',
                        muted: false
                    }
                }
            }
        };
        const wirePayload = encodeArgoMessage(metadataResult, NEWSLETTER_METADATA_SCHEMA, { outOfBandFieldErrors: true });

        const response = await executeWMexQuery(
            { input: { key: '120363410154606795@newsletter', type: 'JID' } },
            QueryIds.METADATA,
            XWAPaths.xwa2_newsletter_metadata,
            async () => ({
                tag: 'iq',
                attrs: { type: 'result' },
                content: [{ tag: 'result', attrs: { format: 'argo' }, content: wirePayload }]
            }),
            () => 'tag-3'
        );
        assert.deepEqual(response, metadataResult.data.xwa2_newsletter);
    }
    finally {
        unregisterArgoSchema('WAWebMexFetchNewsletterJobQuery');
        unregisterArgoSchema('WAWebMexFetchNewsletterAdminCapabilitiesJobQuery');
        unregisterArgoSchema(QueryIds.METADATA);
    }
});

test('argo newsletter metadata schema-less fallback extracts channel id and rejects invalid payloads', () => {
    assert.deepEqual(parseArgoNewsletterMetadata(LIVE_ADMIN_CAPABILITIES_PAYLOAD, QueryIds.METADATA, 'xwa2_newsletter'), {
        data: { xwa2_newsletter: { id: '120363410154606795@newsletter' } }
    });

    const inlinePayload = encodeArgoMessage(
        { data: { xwa2_newsletter_admin: { capabilities: ['INSIGHTS'], id: '120363410154606795@newsletter' } } },
        ADMIN_CAPABILITIES_SCHEMA,
        { inlineEverything: true }
    );
    assert.deepEqual(parseArgoNewsletterMetadata(inlinePayload, QueryIds.METADATA, 'xwa2_newsletter'), {
        data: { xwa2_newsletter: { id: '120363410154606795@newsletter' } }
    });

    assert.throws(
        () => parseArgoNewsletterMetadata(Buffer.from('no channel here'), QueryIds.METADATA, 'xwa2_newsletter'),
        /Argo MEX/
    );
});

test('argo decoder rejects malformed UTF-8, missing NUL terminators, bad backrefs, and unregistered non-self-describing queries', () => {
    const simpleStr = ArgoWire.block(ArgoWire.string(), 'String', true);
    const badUtf8 = Buffer.concat([
        Buffer.from([0x00]),
        Buffer.from([0x04, 0xff, 0xfe]),
        Buffer.from([0x02, 0x04])
    ]);
    assert.throws(() => decodeArgoMessage(badUtf8, simpleStr), /UTF-8/);

    const missingNul = Buffer.concat([
        Buffer.from([0x10]),
        Buffer.from([0x04, 0x61, 0x62]),
        Buffer.from([0x02, 0x04])
    ]);
    assert.throws(() => decodeArgoMessage(missingNul, simpleStr), /NUL/);

    const badBackrefInNoDedupe = Buffer.concat([
        Buffer.from([0x20]),
        Buffer.from([0x02, 0x61]),
        Buffer.from([0x04, 0x02, 0x07])
    ]);
    assert.throws(() => decodeArgoMessage(badBackrefInNoDedupe, ArgoWire.array(simpleStr)), /backreference|length/);

    assert.throws(
        () => parseArgoMexResult(LIVE_ADMIN_CAPABILITIES_PAYLOAD, '9999999999999999', 'xwa2_unknown'),
        (err) => err.output?.statusCode === 502 && err.data?.argoHeader?.outOfBandFieldErrors === true
    );

    const customSchema = ArgoWire.record([
        ArgoWire.field('xwa2_custom', ArgoWire.block(ArgoWire.string(), 'String', true))
    ]);
    try {
        registerArgoSchema('9999999999999999', customSchema, { wrapExecutionResult: true });
        const customBuf = encodeArgoMessage(
            { data: { xwa2_custom: 'hello-argo' } },
            ArgoWire.executionResult(customSchema),
            { outOfBandFieldErrors: true }
        );
        assert.deepEqual(
            parseArgoMexResult(customBuf, '9999999999999999', 'xwa2_custom'),
            { data: { xwa2_custom: 'hello-argo' } }
        );
    }
    finally {
        unregisterArgoSchema('9999999999999999');
    }
});

test('argo codec and MEX schema helpers are exported from the package root', async () => {
    const root = await import('../src/index.js');
    for (const name of [
        'ArgoError',
        'ArgoLabel',
        'ArgoWire',
        'parseArgoHeader',
        'encodeArgoHeader',
        'sliceArgoMessage',
        'wirePathToPath',
        'pathToWirePath',
        'decodeArgoMessage',
        'encodeArgoMessage',
        'decodeArgoWireType',
        'decodeArgoWireTypeStore',
        'encodeArgoWireTypeStore',
        'registerArgoSchema',
        'unregisterArgoSchema',
        'getArgoSchema',
        'loadArgoWireTypeStore',
        'parseArgoAdminCapabilities',
        'parseArgoNewsletterMetadata',
        'parseArgoMexResult'
    ]) {
        assert.ok(name in root, `missing package root export: ${name}`);
    }
});

test('parseMexNotificationPayload decodes JSON and Argo notification payloads', () => {
    const jsonPayload = { data: { xwa2_notify_account_reachout_timelock: { is_active: true } } };
    const jsonBytes = Buffer.from(JSON.stringify(jsonPayload), 'utf8');
    assert.deepEqual(
        parseMexNotificationPayload({ tag: 'update', attrs: { op_name: 'NotificationUserReachoutTimelockUpdate' }, content: jsonBytes }, 'NotificationUserReachoutTimelockUpdate'),
        jsonPayload
    );
    assert.deepEqual(
        parseMexNotificationPayload({ tag: 'update', attrs: {}, content: new Uint8Array(jsonBytes) }, 'NotificationUserReachoutTimelockUpdate'),
        jsonPayload
    );
    assert.deepEqual(
        parseMexNotificationPayload({ tag: 'update', attrs: {}, content: JSON.stringify(jsonPayload) }, 'NotificationUserReachoutTimelockUpdate'),
        jsonPayload
    );

    const selfDescribingNotif = {
        data: {
            xwa2_notify_new_chat_messages_capping_info_update: {
                capping_status: 'FIRST_WARNING',
                total_quota: 10
            }
        }
    };
    const selfDescribingBytes = encodeArgoMessage(selfDescribingNotif, undefined, { selfDescribing: true });
    assert.deepEqual(
        parseMexNotificationPayload(
            { tag: 'update', attrs: { op_name: 'MessageCappingInfoNotification', format: 'argo' }, content: selfDescribingBytes },
            'MessageCappingInfoNotification'
        ),
        selfDescribingNotif
    );
    assert.deepEqual(
        parseMexNotificationPayload(
            { tag: 'mex', attrs: {}, content: selfDescribingBytes },
            undefined,
            'argo'
        ),
        selfDescribingNotif
    );

    const opName = 'NotificationArgoCustomTest';
    const notifSchema = ArgoWire.record([
        ArgoWire.field('xwa2_notify_custom', ArgoWire.nullable(ArgoWire.record([
            ArgoWire.field('id', ArgoWire.block(ArgoWire.string(), 'ID', true)),
            ArgoWire.field('active', ArgoWire.block(ArgoWire.boolean(), 'Boolean', false))
        ])))
    ]);
    try {
        registerArgoSchema(opName, notifSchema, { wrapExecutionResult: true });
        const argoBuf = encodeArgoMessage(
            { data: { xwa2_notify_custom: { id: '120363410154606795@newsletter', active: true } } },
            ArgoWire.executionResult(notifSchema),
            { outOfBandFieldErrors: true }
        );
        assert.deepEqual(
            parseMexNotificationPayload(
                { tag: 'update', attrs: { op_name: opName, format: 'argo' }, content: argoBuf },
                opName
            ),
            { data: { xwa2_notify_custom: { id: '120363410154606795@newsletter', active: true } } }
        );
    }
    finally {
        unregisterArgoSchema(opName);
    }

    assert.throws(
        () => parseMexNotificationPayload({ tag: 'update', attrs: {}, content: [] }, 'BadNotif'),
        (err) => err.output?.statusCode === 400
    );
    assert.throws(
        () => parseMexNotificationPayload({ tag: 'update', attrs: { format: 'argo' }, content: LIVE_ADMIN_CAPABILITIES_PAYLOAD }, 'UnknownArgoNotif'),
        (err) => err.output?.statusCode === 502 && err.data?.queryId === 'UnknownArgoNotif'
    );
});

test('verifyargo script decodes binary .argo wire type stores structurally', () => {
    const dir = mkdtempSync(join(tmpdir(), 'elaina-verifyargo-'));
    try {
        const argoFile = join(dir, 'sample.argo');
        const storeBytes = encodeArgoWireTypeStore({
            WAWebMexFetchNewsletterAdminCapabilitiesJobQuery: ADMIN_CAPABILITIES_SCHEMA
        });
        writeFileSync(argoFile, storeBytes);
        writeFileSync(join(dir, 'whatsapp-android-mex_client_persist_ids.json'), JSON.stringify({
            WidgetThing: { operation_name: 'WidgetThing', doc_id: 123 }
        }));
        writeFileSync(join(dir, 'whatsapp-android-facebook-schema_client_persist_ids.json'), JSON.stringify({
            WrongThing: { operation_name: 'WrongThing', doc_id: 456 },
            AlsoWrong: { operation_name: 'AlsoWrong', doc_id: 789 }
        }));
        const scriptPath = fileURLToPath(new URL('../script/verifyargo.js', import.meta.url));
        const output = execFileSync(process.execPath, [scriptPath, argoFile, '--strict'], { encoding: 'utf8' });
        assert.match(output, /argo store terdekode: 1 skema/);
        assert.match(output, /token xwa2_\*: 1/);
        assert.match(output, /doc_id APK: 1, sudah ada di QueryIds: 0/);
        assert.match(output, /- WidgetThing 123/);
    }
    finally {
        rmSync(dir, { recursive: true, force: true });
    }
});
