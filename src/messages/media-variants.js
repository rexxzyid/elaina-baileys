import { proto } from '../../WAProto/index.js'
import { normalizeMessageContent } from './build.js'

const VARIANT_ASSOCIATIONS = new Set([
    proto.MessageAssociation.AssociationType.HD_IMAGE_DUAL_UPLOAD,
    proto.MessageAssociation.AssociationType.HD_VIDEO_DUAL_UPLOAD,
    proto.MessageAssociation.AssociationType.HEVC_VIDEO_DUAL_UPLOAD,
    proto.MessageAssociation.AssociationType.MOTION_PHOTO
])

const QUALITY_RANK = {
    original: 5,
    hd: 4,
    hevc: 3,
    motion: 2,
    sd: 1
}

const contentOf = message => normalizeMessageContent(message?.message)

const mediaOf = message => {
    const content = contentOf(message)
    if (!content) {
        return null
    }
    if (content.imageMessage) {
        return { kind: 'image', media: content.imageMessage }
    }
    if (content.videoMessage) {
        return { kind: 'video', media: content.videoMessage }
    }
    return null
}

const associationOf = message => contentOf(message)?.messageContextInfo?.messageAssociation

const groupIdOf = key => {
    if (!key?.id) {
        return undefined
    }
    return `${key.remoteJid ?? ''}|${key.id}`
}

const qualityOf = (message, association) => {
    const media = mediaOf(message)
    if (!media) {
        return undefined
    }
    const paired = media.media.contextInfo?.pairedMediaType
    switch (paired) {
        case proto.ContextInfo.PairedMediaType.SD_VIDEO_PARENT:
        case proto.ContextInfo.PairedMediaType.SD_IMAGE_PARENT:
            return 'sd'
        case proto.ContextInfo.PairedMediaType.HD_VIDEO_CHILD:
        case proto.ContextInfo.PairedMediaType.HD_IMAGE_CHILD:
            return 'hd'
        case proto.ContextInfo.PairedMediaType.HEVC_VIDEO_PARENT:
        case proto.ContextInfo.PairedMediaType.HEVC_VIDEO_CHILD:
            return 'hevc'
        case proto.ContextInfo.PairedMediaType.MOTION_PHOTO_PARENT:
        case proto.ContextInfo.PairedMediaType.MOTION_PHOTO_CHILD:
            return 'motion'
        default:
            break
    }
    switch (association?.associationType) {
        case proto.MessageAssociation.AssociationType.HD_IMAGE_DUAL_UPLOAD:
        case proto.MessageAssociation.AssociationType.HD_VIDEO_DUAL_UPLOAD:
            return 'hd'
        case proto.MessageAssociation.AssociationType.HEVC_VIDEO_DUAL_UPLOAD:
            return 'hevc'
        case proto.MessageAssociation.AssociationType.MOTION_PHOTO:
            return 'motion'
        default:
            return 'sd'
    }
}

const asList = messages => {
    if (!messages) {
        return []
    }
    if (Array.isArray(messages)) {
        return messages
    }
    if (messages instanceof Map) {
        return [...messages.values()]
    }
    return Object.values(messages)
}

const bestOf = variants => variants.reduce((best, variant) => {
    if (!best) {
        return variant
    }
    return QUALITY_RANK[variant.quality] > QUALITY_RANK[best.quality] ? variant : best
}, null)

export const getMediaVariants = messages => {
    const groups = new Map()
    for (const message of asList(messages)) {
        const media = mediaOf(message)
        if (!media) {
            continue
        }
        const association = associationOf(message)
        const child = association?.parentMessageKey && VARIANT_ASSOCIATIONS.has(association.associationType)
        const id = child ? groupIdOf(association.parentMessageKey) : groupIdOf(message.key)
        if (!id) {
            continue
        }
        const group = groups.get(id) ?? { parent: undefined, variants: [] }
        const variant = {
            message,
            quality: qualityOf(message, association),
            kind: media.kind,
            associationType: association?.associationType
        }
        if (child) {
            group.variants.push(variant)
        }
        else {
            group.parent = message
            group.variants.unshift(variant)
        }
        groups.set(id, group)
    }
    return [...groups.values()]
        .filter(group => group.variants.length > 1 || !group.parent)
        .map(group => ({ ...group, best: bestOf(group.variants) }))
}

export const getMediaVariant = (message, messages, { quality = 'best' } = {}) => {
    const id = groupIdOf(message?.key)
    if (!id) {
        return message
    }
    const group = getMediaVariants(messages).find(entry => {
        if (groupIdOf(entry.parent?.key) === id) {
            return true
        }
        return entry.variants.some(variant => groupIdOf(variant.message.key) === id)
    })
    if (!group) {
        return message
    }
    if (quality === 'best') {
        return group.best?.message ?? message
    }
    const variant = group.variants.find(entry => entry.quality === quality)
    return variant?.message ?? group.best?.message ?? message
}
