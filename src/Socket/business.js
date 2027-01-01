/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { getRawMediaUploadData } from '../public-api.js';
import { parseCatalogGraphQL, parseCollectionsGraphQL, parseOrderDetailsNode, parseProductNode, toProductNode, uploadingNecessaryImagesOfProduct } from '../business/index.js';
import { QueryIds, XWAPaths } from '../Types/Mex.js';
import { jidNormalizedUser, S_WHATSAPP_NET } from '../WABinary/index.js';
import { getBinaryNodeChild } from '../WABinary/generic-utils.js';
import { makeMessagesRecvSocket } from './messages-recv.js';
import { executeWMexQuery } from './mex.js';
export const makeBusinessSocket = (config) => {
    const sock = makeMessagesRecvSocket(config);
    const { authState, query, waUploadToServer, generateMessageTag } = sock;
    const updateBussinesProfile = async (args) => {
        const node = [];
        const simpleFields = ['address', 'email', 'description'];
        node.push(...simpleFields
            .filter(key => args[key] !== undefined && args[key] !== null)
            .map(key => ({
            tag: key,
            attrs: {},
            content: args[key]
        })));
        if (args.websites !== undefined) {
            node.push(...args.websites.map(website => ({
                tag: 'website',
                attrs: {},
                content: website
            })));
        }
        if (args.hours !== undefined) {
            node.push({
                tag: 'business_hours',
                attrs: { timezone: args.hours.timezone },
                content: args.hours.days.map(dayConfig => {
                    const base = {
                        tag: 'business_hours_config',
                        attrs: {
                            day_of_week: dayConfig.day,
                            mode: dayConfig.mode
                        }
                    };
                    if (dayConfig.mode === 'specific_hours') {
                        return {
                            ...base,
                            attrs: {
                                ...base.attrs,
                                open_time: dayConfig.openTimeInMinutes,
                                close_time: dayConfig.closeTimeInMinutes
                            }
                        };
                    }
                    return base;
                })
            });
        }
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:biz'
            },
            content: [
                {
                    tag: 'business_profile',
                    attrs: {
                        v: '3',
                        mutation_type: 'delta'
                    },
                    content: node
                }
            ]
        });
        return result;
    };
    const updateCoverPhoto = async (photo) => {
        const { fileSha256, filePath } = await getRawMediaUploadData(photo, 'biz-cover-photo');
        const fileSha256B64 = fileSha256.toString('base64');
        const { meta_hmac, fbid, ts } = await waUploadToServer(filePath, {
            fileEncSha256B64: fileSha256B64,
            mediaType: 'biz-cover-photo'
        });
        await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:biz'
            },
            content: [
                {
                    tag: 'business_profile',
                    attrs: {
                        v: '3',
                        mutation_type: 'delta'
                    },
                    content: [
                        {
                            tag: 'cover_photo',
                            attrs: { id: String(fbid), op: 'update', token: meta_hmac, ts: String(ts) }
                        }
                    ]
                }
            ]
        });
        return fbid;
    };
    const removeCoverPhoto = async (id) => {
        return await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:biz'
            },
            content: [
                {
                    tag: 'business_profile',
                    attrs: {
                        v: '3',
                        mutation_type: 'delta'
                    },
                    content: [
                        {
                            tag: 'cover_photo',
                            attrs: { op: 'delete', id }
                        }
                    ]
                }
            ]
        });
    };
    const catalogJid = (jid) => jidNormalizedUser(jid || authState.creds.me?.lid || authState.creds.me?.id);
    const withCatalogFallback = async (jid, run) => {
        try {
            return await run(catalogJid(jid));
        }
        catch (error) {
            const pn = authState.creds.me?.id ? jidNormalizedUser(authState.creds.me.id) : undefined;
            const status = error?.output?.statusCode || error?.statusCode || error?.status;
            if (!jid && pn && pn !== catalogJid(jid) && (!status || status === 400)) {
                return run(pn);
            }
            throw error;
        }
    };
    const getCatalog = async ({ jid, limit, cursor }) => withCatalogFallback(jid, async (resolvedJid) => {
        const response = await executeWMexQuery({
            request: {
                product_catalog: {
                    jid: resolvedJid,
                    allow_shop_source: 'ALLOWSHOPSOURCE_TRUE',
                    width: '100',
                    height: '100',
                    limit: String(limit || 10),
                    ...(cursor ? { after: cursor } : {})
                }
            }
        }, QueryIds.CATALOG, XWAPaths.xwa_product_catalog_get_product_catalog, query, generateMessageTag);
        return parseCatalogGraphQL(response);
    });
    const getCollections = async (jid, limit = 51) => withCatalogFallback(jid, async (resolvedJid) => {
        const response = await executeWMexQuery({
            request: {
                collections: {
                    biz_jid: resolvedJid,
                    collection_limit: String(limit),
                    item_limit: String(limit),
                    width: '100',
                    height: '100'
                }
            }
        }, QueryIds.CATALOG_COLLECTIONS, XWAPaths.xwa_product_catalog_get_collections, query, generateMessageTag);
        return parseCollectionsGraphQL(response);
    });
    const getOrderDetails = async (orderId, tokenBase64) => {
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'get',
                xmlns: 'fb:thrift_iq',
                smax_id: '5'
            },
            content: [
                {
                    tag: 'order',
                    attrs: {
                        op: 'get',
                        id: orderId
                    },
                    content: [
                        {
                            tag: 'image_dimensions',
                            attrs: {},
                            content: [
                                {
                                    tag: 'width',
                                    attrs: {},
                                    content: Buffer.from('100')
                                },
                                {
                                    tag: 'height',
                                    attrs: {},
                                    content: Buffer.from('100')
                                }
                            ]
                        },
                        {
                            tag: 'token',
                            attrs: {},
                            content: Buffer.from(tokenBase64)
                        }
                    ]
                }
            ]
        });
        return parseOrderDetailsNode(result);
    };
    const productUpdate = async (productId, update) => {
        update = await uploadingNecessaryImagesOfProduct(update, waUploadToServer);
        const editNode = toProductNode(productId, update);
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:biz:catalog'
            },
            content: [
                {
                    tag: 'product_catalog_edit',
                    attrs: { v: '1' },
                    content: [
                        editNode,
                        {
                            tag: 'width',
                            attrs: {},
                            content: '100'
                        },
                        {
                            tag: 'height',
                            attrs: {},
                            content: '100'
                        }
                    ]
                }
            ]
        });
        const productCatalogEditNode = getBinaryNodeChild(result, 'product_catalog_edit');
        const productNode = getBinaryNodeChild(productCatalogEditNode, 'product');
        return parseProductNode(productNode);
    };
    const productCreate = async (create) => {

        create.isHidden = !!create.isHidden;
        create = await uploadingNecessaryImagesOfProduct(create, waUploadToServer);
        const createNode = toProductNode(undefined, create);
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:biz:catalog'
            },
            content: [
                {
                    tag: 'product_catalog_add',
                    attrs: { v: '1' },
                    content: [
                        createNode,
                        {
                            tag: 'width',
                            attrs: {},
                            content: '100'
                        },
                        {
                            tag: 'height',
                            attrs: {},
                            content: '100'
                        }
                    ]
                }
            ]
        });
        const productCatalogAddNode = getBinaryNodeChild(result, 'product_catalog_add');
        const productNode = getBinaryNodeChild(productCatalogAddNode, 'product');
        return parseProductNode(productNode);
    };
    const productDelete = async (productIds) => {
        const result = await query({
            tag: 'iq',
            attrs: {
                to: S_WHATSAPP_NET,
                type: 'set',
                xmlns: 'w:biz:catalog'
            },
            content: [
                {
                    tag: 'product_catalog_delete',
                    attrs: { v: '1' },
                    content: productIds.map(id => ({
                        tag: 'product',
                        attrs: {},
                        content: [
                            {
                                tag: 'id',
                                attrs: {},
                                content: Buffer.from(id)
                            }
                        ]
                    }))
                }
            ]
        });
        const productCatalogDelNode = getBinaryNodeChild(result, 'product_catalog_delete');
        return {
            deleted: +(productCatalogDelNode?.attrs.deleted_count || 0)
        };
    };
    return {
        ...sock,
        logger: config.logger,
        getOrderDetails,
        getCatalog,
        getCollections,
        productCreate,
        productDelete,
        productUpdate,
        updateBussinesProfile,
        updateBusinessProfile: updateBussinesProfile,
        updateCoverPhoto,
        removeCoverPhoto
    };
};
