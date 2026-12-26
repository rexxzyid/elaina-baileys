/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { randomUUID } from 'crypto'
import { AIRich } from './index.js'
import { extractMessageContent, generateWAMessageFromContent, prepareWAMessageMedia } from '../messages/build.js'
import { getBizNodeForMessage } from '../messages/interactive.js'
import { checkHtmlApp } from '../features/html-app.js'

export const AI_RICH_LAYOUTS = Object.freeze([
    'Single',
    'HScroll',
    'ActionRow',
    'VStack',
    'Grid',
    'FlexibleCountGrid',
    'RichListItem',
    'AddonAction',
    'MultipleResponse',
    'IGSuggestedBloomCard'
])

export const AI_RICH_PRIMITIVES = Object.freeze([
    'GenAIMarkdownTextUXPrimitive',
    'GenAICodeUXPrimitive',
    'GenATableUXPrimitive',
    'GenAIMetadataTextPrimitive',
    'GenAISearchResultPrimitive',
    'GenAIReelPrimitive',
    'GenAIPostPrimitive',
    'GenAIProductItemCardPrimitive',
    'GenAIImaginePrimitive',
    'GenAIFollowUpSuggestionPillPrimitive',
    'FOATextPrimitive',
    'FOABloksPrimitive',
    'GenAIImagePrimitive',
    'GenAIDividerPrimitive',
    'GenAISpacerPrimitive',
    'GenAITaskPrimitive',
    'GenAILatexUXPrimitive',
    'GenAIBotThinkingStatusPrimitive',
    'GenAIBotProgressStatusPrimitive',
    'GenAIMetaSubsQuotaUpsellPrimitive',
    'GenAIMapPrimitive',
    'GenAIVideoPrimitive',
    'GenAIReminderPrimitive',
    'GenAICommentPrimitive',
    'GenAICompactEntityPrimitive',
    'GenAIActionListPrimitive',
    'GenAISportsWidgetPrimitive',
    'GenAISearchAdPrimitive',
    'GenAISearchResultV2Primitive',
    'GenAISearchPlannerStepsPrimitive',
    'GenAISearchPlannerStepSnippetPrimitive',
    'GenAIChainOfThoughtStepPrimitive',
    'GenAIChainingSuggestionPrimitive',
    'GenAILocationPermissionPrimitive',
    'GenAITimestampPlaceholderPrimitive',
    'GenAIP13NTransparencyPrimitive',
    'GenAIProfessionalConsentPrimitive',
    'GenAI3PAccountLinkingUpsellPrimitive',
    'GenAI3PExtWidgetPrimitive',
    'GenAIFilePrimitive',
    'GenAIFileLinkPrimitive',
    'GenAIFooterActionPrimitive',
    'GenAIClippyWidgetPrimitive',
    'GenAIClippyFollowUpPrimitive',
    'GenAIaeacdsnwHtmlPrimitive',
    'GenAIQuizPrimitive',
    'GenAIActionGroupPrimitive',
    'GenAIFusedComparisonTablePrimitive',
    'GenAIBrowserTaskPrimitive',
    'GenAIDeclarativeUIPrimitive',
    'GenAIHtmlCardPrimitive',
    'GenAILabelPrimitive',
    'GenAIListPrimitive',
    'GenAILocalMediaPrimitive',
    'GenAIMuseConnectorActionCardPrimitive',
    'GenAINativeWidgetPrimitive',
    'GenAIReadAloudPrimitive',
    'GenAISecureCredentialRequestPrimitive',
    'GenAISelectableTextPrimitive',
    'GenAISpaceCardPrimitive',
    'GenAISportsScheduleWidgetPrimitive',
    'GenAIWeatherWidgetPrimitive',
    'GenAIWritingBlockPrimitive'
])

export const AI_RICH_PRIMITIVE_INTERFACE = 'GenAIUXPrimitive'

export const AI_RICH_PRIMITIVES_WITHOUT_SCHEMA = Object.freeze([
    'GenAIClippyWidgetPrimitive',
    'GenAIClippyFollowUpPrimitive'
])

export const AI_RICH_ITEMS = Object.freeze([
    'GenAIMediaItem',
    'GenAIPlaceDetailsItem',
    'GenAIPlaceEntityItem',
    'GenAISocialEntityItem',
    'GenAIProductEntityItem',
    'GenAISourcedItem',
    'GenAITopicLinkItem',
    'GenAIThreadSurfingItem',
    'GenAISideBySideSurveyItem',
    'GenAIIGCoachSuggestedPromptItem',
    'GenAI3PExtCalendarEventItem',
    'GenAI3PAccountLinkingBottomsheetAppItem',
    'GenAIActionListRow',
    'GenAISportsTeam',
    'GenAISportsVenue',
    'GenAISportsGroup',
    'GenAIContextualSourcesViewModel',
    'GenAIAdsReferenceItem',
    'GenAIClientResolvedValueItem',
    'GenAIEncryptedMediaItem',
    'GenAIEventDetailsItem',
    'GenAIEventEntityItem',
    'GenAIP13NTransparencySectionContent',
    'GenAISelectableTextItem',
    'GenAIWeatherWidgetForecastItem'
])

export const AI_RICH_HTML_PRIMITIVE = 'GenAIaeacdsnwHtmlPrimitive'
export const AI_RICH_HTML_PRIMITIVE_CLASS = 'FOAHtmlPrimitive'
export const AI_RICH_HTML_CARD_PRIMITIVE = 'GenAIHtmlCardPrimitive'

export const AI_RICH_INLINE_ENTITIES = Object.freeze([
    'GenAIInlineLinkItem',
    'GenAISearchCitationItem',
    'GenAILatexItem',
    'GenAIDeeplinkItem'
])

export const AI_RICH_PRIMITIVES_WEB_RENDERED = Object.freeze([
    'GenAIMarkdownTextUXPrimitive',
    'GenAICodeUXPrimitive',
    'GenAILatexUXPrimitive',
    'GenATableUXPrimitive',
    'GenAIMetadataTextPrimitive',
    'GenAIDividerPrimitive',
    'GenAISpacerPrimitive',
    'GenAIImagePrimitive',
    'GenAIImaginePrimitive',
    'GenAIReelPrimitive',
    'GenAIPostPrimitive',
    'GenAIProductItemCardPrimitive',
    'GenAISearchResultPrimitive',
    'GenAIBotThinkingStatusPrimitive',
    'GenAIBotProgressStatusPrimitive',
    'GenAIMetaSubsQuotaUpsellPrimitive',
    'GenAIBrowserTaskPrimitive',
    'GenAIMuseConnectorActionCardPrimitive',
    'GenAISecureCredentialRequestPrimitive',
    'GenAISpaceCardPrimitive',
    'FOATextPrimitive',
    'FOABloksPrimitive'
])

export const DividerType = Object.freeze({ DOT: 'DOT', HORIZONTAL_LINE: 'HORIZONTAL_LINE' })
export const ImagineType = Object.freeze({ IMAGE: 'IMAGE', IMAGINE: 'IMAGINE', ANIMATE: 'ANIMATE', MEMU: 'MEMU' })
export const ImagineStatus = Object.freeze({ GENERATING: 'GENERATING', READY: 'READY', FAILED: 'FAILED' })
export const ThinkingIcon = Object.freeze({ THINKING: 'THINKING', WEB_SEARCH: 'WEB_SEARCH', META_SEARCH: 'META_SEARCH' })
export const TaskStatus = Object.freeze({ PENDING: 'PENDING', RUNNING: 'RUNNING', DONE: 'DONE' })
export const FooterActionType = Object.freeze({
    OPEN_FULL_VIEW: 'OPEN_FULL_VIEW',
    DOWNLOAD_MEDIA: 'DOWNLOAD_MEDIA',
    GENERATE_IMAGE: 'GENERATE_IMAGE',
    CANCEL_REASONING: 'CANCEL_REASONING',
    UPGRADE_TO_SUBS: 'UPGRADE_TO_SUBS',
    COPY_LINK: 'COPY_LINK',
    REMIX_MEDIA: 'REMIX_MEDIA',
    USE_TEMPLATE: 'USE_TEMPLATE'
})
export const AddonActionType = Object.freeze({
    COPY_TO_CLIPBOARD: 'COPY_TO_CLIPBOARD',
    SEND_TO_CHAT: 'SEND_TO_CHAT',
    FOLLOW_UP_PROMPT: 'FOLLOW_UP_PROMPT'
})

const trimEmpty = (object) => {
    for (const key of Object.keys(object)) {
        if (object[key] === undefined) {
            delete object[key]
        }
    }
    return object
}

export const dividerSection = ({ dividerType = DividerType.HORIZONTAL_LINE } = {}) =>
    AIRich.newLayout('Single', {
        divider_type: dividerType,
        __typename: 'GenAIDividerPrimitive'
    })

export const spacerSection = ({ spacing = 1 } = {}) =>
    AIRich.newLayout('Single', {
        spacing,
        __typename: 'GenAISpacerPrimitive'
    })

export const imageSection = (url, { fallbackUrl, previewUrl, previewFallbackUrl } = {}) =>
    AIRich.newLayout('Single', {
        full_image: { url, url_fallback: fallbackUrl ?? '' },
        preview_image: { url: previewUrl ?? url, url_fallback: previewFallbackUrl ?? fallbackUrl ?? '' },
        __typename: 'GenAIImagePrimitive'
    })

export const taskSection = ({ taskId, title = '', subtitle = '', status = TaskStatus.PENDING }) => {
    if (!taskId) {
        throw new TypeError('taskSection requires taskId, an empty id makes WhatsApp drop the item')
    }
    return AIRich.newLayout('Single', {
        task_id: String(taskId),
        title,
        subtitle,
        status,
        __typename: 'GenAITaskPrimitive'
    })
}

export const latexSection = (expression, { image, width = 100, height = 100, fontHeight = 83.333333333333, padding = 15 } = {}) =>
    AIRich.newLayout('Single', {
        latex_expression: expression,
        ...(image
            ? {
                latex_image: { url: image, width, height },
                font_height: fontHeight,
                padding
            }
            : {}),
        __typename: 'GenAILatexUXPrimitive'
    })

const statusSection = (typename) => (title, { icon = ThinkingIcon.THINKING, inProgress = true, metaSearchApps = [], thoughtDurationSec } = {}) =>
    AIRich.newLayout('Single', trimEmpty({
        title,
        icon,
        is_in_progress: inProgress,
        meta_search_apps: metaSearchApps,
        thought_duration_sec: thoughtDurationSec === undefined ? undefined : Number(thoughtDurationSec),
        __typename: typename
    }))

export const thinkingSection = statusSection('GenAIBotThinkingStatusPrimitive')
export const progressSection = statusSection('GenAIBotProgressStatusPrimitive')

export const lockHeight = (height) => {
    const px = Number(height)
    if (!Number.isFinite(px) || px <= 0) {
        throw new TypeError('height must be a positive number of pixels')
    }
    return '<style>html,body{margin:0;padding:0;height:' + px + 'px;max-height:' + px + 'px;overflow:hidden}'
        + '#__wrap{height:' + px + 'px;overflow-y:auto;-webkit-overflow-scrolling:touch;touch-action:pan-y}</style>'
        + '<script>document.addEventListener("DOMContentLoaded",function(){'
        + 'var w=document.createElement("div");w.id="__wrap";'
        + 'while(document.body.firstChild)w.appendChild(document.body.firstChild);'
        + 'document.body.appendChild(w)});<' + '/script>'
}

export const HTML_APP_BRIDGE = 'AndroidBridge'

export const dataUri = (bytes, mimetype) => {
    if (typeof mimetype !== 'string' || !mimetype.includes('/')) {
        throw new TypeError('dataUri needs a mimetype like video/mp4')
    }
    const buffer = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
    if (!buffer.length) {
        throw new TypeError('dataUri needs a non-empty buffer')
    }
    return 'data:' + mimetype + ';base64,' + buffer.toString('base64')
}

const MEDIA_TAGS = new Set(['video', 'audio', 'img'])

export const htmlMedia = (bytes, { mimetype, tag = 'video', label = 'Tap untuk memuat media', poster, id = 'm' + randomUUID().slice(0, 8), attributes = '' } = {}) => {
    if (!MEDIA_TAGS.has(tag)) {
        throw new TypeError('htmlMedia tag must be one of ' + [...MEDIA_TAGS].join(', '))
    }
    if (typeof id !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]*$/.test(id)) {
        throw new TypeError('htmlMedia id must start with a letter and stay alphanumeric')
    }

    const uri = dataUri(bytes, mimetype)
    const controls = tag === 'img' ? '' : ' controls preload="none" playsinline'
    const cover = poster && tag === 'video' ? ' poster="' + String(poster).replace(/"/g, '&quot;') + '"' : ''
    const json = JSON.stringify(uri).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')

    return '<' + tag + ' id="' + id + '"' + controls + cover + (attributes ? ' ' + attributes : '') + '></' + tag + '>'
        + '<button id="' + id + '_go" type="button">' + String(label).replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' })[c]) + '</button>'
        + '<script>(function(){'
        + 'var src=' + json + ',el=document.getElementById(' + JSON.stringify(id) + '),go=document.getElementById(' + JSON.stringify(id + '_go') + ');'
        + 'go.addEventListener("click",function(){'
        + 'if(el.src)return;el.src=src;go.disabled=true;go.textContent="\\u2713";'
        + 'if(el.play)el.play().catch(function(){})});'
        + '})();<' + '/script>'
}

export const scrollControls = ({ target = '#__wrap', step = 140, holdMs = 70, size = 36, side = 'right', inset = 6 } = {}) => {
    const px = Number(step)
    const hold = Number(holdMs)
    const box = Number(size)
    const edge = Number(inset)
    if (typeof target !== 'string' || target.trim() === '') {
        throw new TypeError('scrollControls target must be a CSS selector')
    }
    if (!Number.isFinite(px) || px <= 0) {
        throw new TypeError('scrollControls step must be a positive number of pixels')
    }
    if (!Number.isFinite(hold) || hold < 16) {
        throw new TypeError('scrollControls holdMs must be at least 16')
    }
    if (!Number.isFinite(box) || box < 24) {
        throw new TypeError('scrollControls size must be at least 24 pixels')
    }
    if (side !== 'right' && side !== 'left') {
        throw new TypeError('scrollControls side must be "right" or "left"')
    }
    if (!Number.isFinite(edge) || edge < 0) {
        throw new TypeError('scrollControls inset must not be negative')
    }
    return '<style>'
        + '#__sc{position:fixed;' + side + ':' + edge + 'px;bottom:' + edge + 'px;z-index:2147483647;'
        + 'display:none;flex-direction:column;gap:' + Math.round(box / 6) + 'px}'
        + '#__sc button{width:' + box + 'px;height:' + box + 'px;padding:0;border:0;'
        + 'border-radius:' + Math.round(box / 4) + 'px;background:rgba(0,0,0,.6);color:#fff;'
        + 'font:' + Math.round(box / 2) + 'px/1 system-ui;touch-action:none;cursor:pointer;'
        + '-webkit-tap-highlight-color:transparent}'
        + '#__sc button:disabled{opacity:.3}'
        + '</style>'
        + '<script>(function(){'
        + 'var STEP=' + px + ',HOLD=' + hold + ',SEL=' + JSON.stringify(target) + ';'
        + 'var box,up,down,timer=null;'
        + 'function pane(){return document.querySelector(SEL)||document.scrollingElement||document.body}'
        + 'function room(){var p=pane();return p?p.scrollHeight-p.clientHeight:0}'
        + 'function sync(){if(!box)return;var p=pane(),r=room();'
        + 'box.style.display=r>4?"flex":"none";if(r<=4)return;'
        + 'up.disabled=p.scrollTop<=0;down.disabled=p.scrollTop>=r-1}'
        + 'function move(by){var p=pane();if(!p)return;p.scrollTop+=by;sync()}'
        + 'function stop(){if(timer!==null){clearInterval(timer);timer=null}}'
        + 'function press(e,by){e.preventDefault();e.stopPropagation();stop();move(by);'
        + 'timer=setInterval(function(){move(by)},HOLD)}'
        + 'function make(label,by){var b=document.createElement("button");b.type="button";'
        + 'b.textContent=label;b.setAttribute("aria-label",by<0?"scroll up":"scroll down");'
        + 'b.addEventListener("touchstart",function(e){press(e,by)},{passive:false});'
        + 'b.addEventListener("touchend",function(e){e.preventDefault();stop()},{passive:false});'
        + 'b.addEventListener("touchcancel",stop);'
        + 'b.addEventListener("mousedown",function(e){press(e,by)});'
        + 'b.addEventListener("mouseup",stop);b.addEventListener("mouseleave",stop);'
        + 'b.addEventListener("click",function(e){e.preventDefault();e.stopPropagation()});'
        + 'return b}'
        + 'function start(){if(box)return;'
        + 'box=document.createElement("div");box.id="__sc";'
        + 'up=make("\\u25b2",-STEP);down=make("\\u25bc",STEP);'
        + 'box.appendChild(up);box.appendChild(down);document.body.appendChild(box);'
        + 'var p=pane();if(p&&p.addEventListener)p.addEventListener("scroll",sync,{passive:true});'
        + 'if(typeof ResizeObserver==="function"){try{new ResizeObserver(sync).observe(document.body)}catch(e){}}'
        + 'addEventListener("load",sync);sync()}'
        + 'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);else start();'
        + 'window.__scrollControls={by:move,sync:sync};'
        + '})();<' + '/script>'
}

export const autoHeight = ({ min = 60, max = 900, settleMs = 120, maxReports = 24 } = {}) => {
    const low = Number(min)
    const high = Number(max)
    const wait = Number(settleMs)
    const cap = Number(maxReports)
    if (!Number.isFinite(low) || low <= 0) {
        throw new TypeError('autoHeight min must be a positive number of pixels')
    }
    if (!Number.isFinite(high) || high <= low) {
        throw new TypeError('autoHeight max must be greater than min')
    }
    if (!Number.isFinite(wait) || wait < 0) {
        throw new TypeError('autoHeight settleMs must not be negative')
    }
    if (!Number.isFinite(cap) || cap < 1) {
        throw new TypeError('autoHeight maxReports must be at least 1')
    }
    return '<style>html,body{margin:0;padding:0}</style>'
        + '<script>(function(){'
        + 'var LOW=' + low + ',HIGH=' + high + ',WAIT=' + wait + ',CAP=' + cap + ';'
        + 'var sent=[],timer=null,stopped=false;'
        + 'function measure(){var d=document.documentElement,b=document.body;'
        + 'var h=Math.max(d?d.scrollHeight:0,b?b.scrollHeight:0,b?b.offsetHeight:0);'
        + 'return Math.min(HIGH,Math.max(LOW,Math.ceil(h)))}'
        + 'function report(){if(stopped)return;var h=measure();'
        + 'if(sent.length&&sent[sent.length-1]===h)return;'
        + 'if(sent.length>=2&&sent[sent.length-2]===h){stopped=true;return}'
        + 'sent.push(h);if(sent.length>=CAP)stopped=true;'
        + 'try{window.AndroidBridge.updateSize(h)}catch(e){stopped=true}}'
        + 'function schedule(){if(stopped)return;'
        + 'if(timer!==null)clearTimeout(timer);timer=setTimeout(function(){timer=null;report()},WAIT)}'
        + 'function start(){report();'
        + 'if(typeof ResizeObserver==="function"&&document.body){'
        + 'try{new ResizeObserver(schedule).observe(document.body)}catch(e){}}'
        + 'addEventListener("load",schedule)}'
        + 'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",start);else start();'
        + '})();<' + '/script>'
}

export const htmlSection = (html, { trustedSources = [], height, typename = AI_RICH_HTML_PRIMITIVE } = {}) => {
    if (typeof html !== 'string' || html.trim() === '') {
        throw new TypeError('htmlSection requires a non-empty HTML string')
    }
    if (!Array.isArray(trustedSources)) {
        throw new TypeError('htmlSection trustedSources must be an array of strings')
    }
    if (typeof typename !== 'string' || typename.trim() === '') {
        throw new TypeError('htmlSection typename must be a non-empty string')
    }
    return AIRich.newLayout('Single', {
        payload: height === undefined ? html : lockHeight(height) + html,
        trusted_sources: trustedSources.map(String),
        __typename: typename
    })
}

export const sendHtmlApp = async (sock, jid, html, { title = '', label, trustedSources, height, autoHeight: auto, scrollButtons, typename, id, bypassDownload = false, guard = 'warn', ...options } = {}) => {
    if (!sock) {
        throw new TypeError('sendHtmlApp requires a socket as the first argument')
    }
    if (!jid) {
        throw new TypeError('sendHtmlApp requires a target jid')
    }
    if (auto && height !== undefined) {
        throw new TypeError('sendHtmlApp takes either height or autoHeight, not both')
    }

    if (auto) {
        html = autoHeight(auto === true ? undefined : auto) + html
    }

    if (scrollButtons) {
        html += scrollControls(scrollButtons === true ? undefined : scrollButtons)
    }

    if (guard !== false) {
        const report = checkHtmlApp(html, { height })
        if (!report.ok && guard === true) {
            throw new TypeError('this html app will not behave in the WebView:\n  ' + report.problems.join('\n  '))
        }
        if (guard === 'warn') {
            for (const problem of report.problems) {
                sock.logger?.warn({ jid }, 'html app: ' + problem)
            }
            for (const warning of report.warnings) {
                sock.logger?.warn({ jid }, 'html app: ' + warning)
            }
        }
    }

    const rich = new AIRich(sock)

    if (title) {
        rich.setTitle(title)
    }

    rich._addContent(
        htmlSection(html, { trustedSources, height, ...(typename ? { typename } : {}) }),
        label ? { messageType: 2, messageText: String(label) } : undefined,
        id ? { id } : {}
    )

    return rich.send(jid, { bypassDownload, ...options })
}

export const HTML_MIME_TYPE = 'text/html'

export const sendHtmlDocument = async (sock, jid, html, { fileName = 'app.html', caption, ...options } = {}) => {
    if (!sock) {
        throw new TypeError('sendHtmlDocument requires a socket as the first argument')
    }
    if (!jid) {
        throw new TypeError('sendHtmlDocument requires a target jid')
    }
    if (typeof html !== 'string' || html.trim() === '') {
        throw new TypeError('sendHtmlDocument requires a non-empty HTML string')
    }
    const name = String(fileName)
    if (!/\.html?$/i.test(name)) {
        throw new TypeError('sendHtmlDocument fileName must end with .html or .htm')
    }
    return sock.sendMessage(jid, {
        document: Buffer.from(html, 'utf-8'),
        mimetype: HTML_MIME_TYPE,
        fileName: name,
        ...(caption ? { caption: String(caption) } : {}),
        ...options
    })
}

const fileArtifact = (typename) => (url, { title = '', fileExtension = 'html', fileLength = 0, pageCount, previewImage } = {}) => {
    if (typeof url !== 'string' || url.trim() === '') {
        throw new TypeError('a file section requires a non-empty url')
    }
    return AIRich.newLayout('Single', trimEmpty({
        title: String(title),
        url,
        file_extension: String(fileExtension).replace(/^\./, ''),
        file_length: Number(fileLength) || 0,
        page_count: pageCount === undefined ? undefined : Number(pageCount) || 0,
        preview_image: previewImage,
        __typename: typename
    }))
}

export const fileSection = fileArtifact('GenAIFilePrimitive')
export const fileLinkSection = fileArtifact('GenAIFileLinkPrimitive')

const b64 = (value) => (value === undefined || value === null ? undefined : Buffer.isBuffer(value) || value instanceof Uint8Array ? Buffer.from(value).toString('base64') : String(value))

export const botMediaMetadata = (documentMessage) => {
    if (!documentMessage) {
        throw new TypeError('botMediaMetadata requires a prepared document message')
    }
    return trimEmpty({
        fileSha256: b64(documentMessage.fileSha256),
        mediaKey: b64(documentMessage.mediaKey),
        fileEncSha256: b64(documentMessage.fileEncSha256),
        directPath: documentMessage.directPath,
        mediaKeyTimestamp: documentMessage.mediaKeyTimestamp ? Number(documentMessage.mediaKeyTimestamp) : undefined,
        mimetype: documentMessage.mimetype
    })
}

export const prepareFileArtifact = async (sock, content, { mimetype = HTML_MIME_TYPE, fileName = 'app.html', title, id } = {}) => {
    if (!sock) {
        throw new TypeError('prepareFileArtifact requires a socket as the first argument')
    }
    const body = typeof content === 'string' ? Buffer.from(content, 'utf-8') : content
    if (!Buffer.isBuffer(body) && !(body instanceof Uint8Array)) {
        throw new TypeError('prepareFileArtifact content must be a string or a buffer')
    }

    const prepared = await prepareWAMessageMedia(
        { document: Buffer.from(body), mimetype, fileName },
        { upload: sock.waUploadToServer }
    )
    const documentMessage = prepared.documentMessage
    const media = botMediaMetadata(documentMessage)
    const mediaId = id ?? randomUUID()

    return {
        mediaId,
        media,
        documentMessage,
        section: AIRich.newLayout('Single', {
            title: String(title || fileName),
            url: documentMessage.url ?? '',
            file_extension: fileName.includes('.') ? fileName.split('.').pop() : '',
            file_length: Number(documentMessage.fileLength) || 0,
            preview_image: {
                media_id: mediaId,
                mime_type: mimetype,
                url: documentMessage.url ?? '',
                url_fallback: ''
            },
            __typename: 'GenAIFilePrimitive'
        }),
        mediaDetails: { id: mediaId, previewMedia: media, highResMedia: media }
    }
}

export const sendHtmlArtifact = async (sock, jid, html, { fileName = 'app.html', title, label, id, bypassDownload = false, ...options } = {}) => {
    if (!jid) {
        throw new TypeError('sendHtmlArtifact requires a target jid')
    }

    const artifact = await prepareFileArtifact(sock, html, { mimetype: HTML_MIME_TYPE, fileName, title, id })
    const rich = new AIRich(sock)

    if (title) {
        rich.setTitle(title)
    }
    rich.setBotMetadata({ unifiedResponseMutation: { mediaDetailsMetadataList: [artifact.mediaDetails] } })
    rich._addContent(
        artifact.section,
        label ? { messageType: 2, messageText: String(label) } : undefined,
        {}
    )

    const message = await rich.send(jid, { bypassDownload, ...options })
    return { message, mediaId: artifact.mediaId }
}

export const SourceProvider = Object.freeze({ UNKNOWN: 0, BING: 1, GOOGLE: 2, SUPPORT: 3, OTHER: 4 })

export const botSourcesMetadata = (sources) => {
    if (!Array.isArray(sources) || sources.length === 0) {
        throw new TypeError('botSourcesMetadata requires a non-empty array of sources')
    }
    return {
        sources: sources.map((source, index) => {
            if (!source || typeof source !== 'object' || Array.isArray(source)) {
                throw new TypeError('each source must be a plain object')
            }
            if (!source.url) {
                throw new TypeError('each source requires a url')
            }
            return trimEmpty({
                provider: source.provider ?? SourceProvider.OTHER,
                sourceProviderUrl: String(source.url),
                sourceTitle: source.title === undefined ? undefined : String(source.title),
                sourceQuery: source.query === undefined ? undefined : String(source.query),
                faviconCdnUrl: source.favicon === undefined ? undefined : String(source.favicon),
                thumbnailCdnUrl: source.thumbnail === undefined ? undefined : String(source.thumbnail),
                citationNumber: source.citation === undefined ? index + 1 : Number(source.citation)
            })
        })
    }
}

export const EMBEDDED_SCREEN_PRESENTATION = Object.freeze({
    HALF_HEIGHT: 'HALF_HEIGHT',
    FULL_HEIGHT: 'FULL_HEIGHT'
})

export const EMBEDDED_SCREEN_TYPENAME = 'FOAUnifiedResponseEmbeddedScreen'
export const EMBEDDED_SCREEN_TABBED_TYPENAME = 'FOAEmbeddedScreenContentTabbed'
export const EMBEDDED_SCREEN_SINGLE_TYPENAME = 'FOAEmbeddedSingleScreen'
export const EMBEDDED_SCREEN_CONTEXTUAL_TYPENAME = 'GenAIEmbeddedContextualScreenContent'
export const EMBEDDED_SCREEN_TAB_TYPENAME = 'FOAUnifiedResponseTab'
export const AI_RICH_SECTION_TYPENAME = AIRich.SECTION_TYPENAME
export const AI_RICH_UNIFIED_RESPONSE_TYPENAME = AIRich.UNIFIED_RESPONSE_TYPENAME
export const AI_RICH_UNIFIED_RESPONSE_TYPENAME_APP = 'GenAIUnifiedResponse'
export const AI_RICH_NESTED_UNIFIED_RESPONSE_TYPENAME = 'GenAINestedUnifiedResponse'

export const AI_RICH_NODES = Object.freeze([
    'GenAIQuizQuestion',
    'GenAIActionButton',
    'GenAIFusedComparisonColumn',
    'GenAIFusedComparisonRow',
    'GenAIFusedComparisonCTA',
    'FOAEmbeddedSingleScreen',
    'GenAI3PAccountLinkingBottomsheet',
    'GenAI3PExtArtifactConfirmation',
    'GenAI3PExtCalendarAttendee',
    'GenAI3PExtCalendarDateSection',
    'GenAI3PExtCalendarEventList',
    'GenAI3PExtConnectorPendingToolCall',
    'GenAI3PExtWidgetCTA',
    'GenAI3PExtWidgetStandardHeader',
    'GenAI3PExtWidgetToast',
    'GenAIAmericanFootballGameContent',
    'GenAIChainOfThoughtStepMarkdownText',
    'GenAICodeBlockData',
    'GenAIEmbeddedContextualScreenContent',
    'GenAIImaginePrimitiveStatusUpdate',
    'GenAIImagineThumbnail',
    'GenAIMapItemLocation',
    'GenAIMapItemStaticMap',
    'GenAIMarketplaceMetadata',
    'GenAIMetaSubsQuotaUpsellButton',
    'GenAINestedUnifiedResponse',
    'GenAIP13nUiSignalValue',
    'GenAIP13nUiSignals',
    'GenAIPlaceDetailsItemCategory',
    'GenAIPlaceDetailsItemOpeningHours',
    'GenAIPlaceDetailsItemOpeningHoursTime',
    'GenAIPlaceDetailsItemRating',
    'GenAISearchPlannerInstruction',
    'GenAISearchPlannerStep',
    'GenAISoccerGameContent',
    'GenAISportsTeamIcon',
    'GenAISportsTeamRecord',
    'GenAIStepDeepResearchEntry',
    'GenAIStepSkillEntry',
    'GenAIStepSubagentEntry',
    'GenAIStepThoughtEntry',
    'GenAIStepWebLinkSource',
    'GenAITableCell',
    'GenAITableRow',
    'GenAITextInlineEntity',
    'GenAIThreadSurfingPrompt',
    'GenAIUnifiedResponse',
    'GenAIVideoMusicClipInfo',
    'GenAIVideoTextToSpeechInfo',
    'GenAIWidgetPlacesItemAddress'
])

const readTypename = (label, value) => {
    if (value === undefined) {
        return undefined
    }
    if (typeof value !== 'string' || value.trim() === '') {
        throw new TypeError(label + ' typename must be a non-empty string')
    }
    return value
}

export const embeddedTab = ({ id, header, tabHeader, sections = [], typename } = {}) => {
    if (!Array.isArray(sections)) {
        throw new TypeError('embeddedTab sections must be an array of sections')
    }
    return trimEmpty({
        __typename: readTypename('embeddedTab', typename),
        id: id ?? randomUUID(),
        header,
        tab_header: tabHeader,
        sections
    })
}

export const embeddedTabbedContent = (tabs, { typename = EMBEDDED_SCREEN_TABBED_TYPENAME } = {}) => {
    if (!Array.isArray(tabs)) {
        throw new TypeError('embeddedTabbedContent tabs must be an array of tabs')
    }
    return { __typename: readTypename('embeddedTabbedContent', typename), tabs }
}

export const AI_RICH_RESPONSE_KEYS = Object.freeze([
    'chunk_id', 'surface', 'product', 'thread_type', 'is_forwarded', 'is_optimistic', 'nested_responses'
])

export const embeddedScreen = ({ id, title, content, tabs, tabsTypename, typename, header, body, artifacts, steps, stepEntries, sources, pollId } = {}) => {
    if (content !== undefined && !Array.isArray(content)) {
        throw new TypeError('embeddedScreen content must be an array of sections')
    }
    if (tabs !== undefined && !Array.isArray(tabs)) {
        throw new TypeError('embeddedScreen tabs must be an array of tabs')
    }
    for (const [name, value] of [['artifacts', artifacts], ['steps', steps], ['stepEntries', stepEntries], ['sources', sources]]) {
        if (value !== undefined && !Array.isArray(value)) {
            throw new TypeError('embeddedScreen ' + name + ' must be an array')
        }
    }
    const entries = content === undefined ? [] : [...content]
    if (tabs !== undefined) {
        entries.push(embeddedTabbedContent(tabs, { typename: tabsTypename ?? EMBEDDED_SCREEN_TABBED_TYPENAME }))
    }
    return trimEmpty({
        __typename: readTypename('embeddedScreen', typename),
        id: id ?? randomUUID(),
        title: title === undefined ? undefined : String(title),
        content: entries.length ? entries : undefined,
        header,
        body,
        artifacts,
        steps,
        step_entries: stepEntries,
        sources,
        poll_id: pollId
    })
}

export const readEmbeddedTabs = (screen) => {
    const tabs = []
    if (Array.isArray(screen?.tabs)) {
        tabs.push(...screen.tabs)
    }
    for (const entry of Array.isArray(screen?.content) ? screen.content : []) {
        if (Array.isArray(entry?.tabs)) {
            tabs.push(...entry.tabs)
        }
    }
    return tabs
}

export const readEmbeddedSections = (screen) => {
    const sections = []
    for (const entry of Array.isArray(screen?.content) ? screen.content : []) {
        if (entry?.view_model) {
            sections.push(entry)
            continue
        }
        for (const section of Array.isArray(entry?.sections) ? entry.sections : []) {
            sections.push(section)
        }
    }
    for (const tab of readEmbeddedTabs(screen)) {
        for (const section of Array.isArray(tab?.sections) ? tab.sections : []) {
            sections.push(section)
        }
    }
    return sections
}

export const footerActionSection = (actionType, { buttonText = '', url } = {}) => {
    if (!Object.values(FooterActionType).includes(actionType)) {
        throw new TypeError('footerActionSection actionType must be one of ' + Object.values(FooterActionType).join(', '))
    }
    return AIRich.newLayout('Single', {
        cta_text: String(buttonText),
        cta_type: actionType,
        ...(url ? { cta_url: String(url) } : {}),
        __typename: 'GenAIFooterActionPrimitive'
    })
}

export const BrowserTaskState = Object.freeze({
    COMPLETED: 'COMPLETED',
    FAILED: 'FAILED',
    NEEDS_USER: 'NEEDS_USER',
    PAUSED: 'PAUSED',
    QUEUED: 'QUEUED',
    STARTING: 'STARTING',
    STOPPED: 'STOPPED',
    WAITING: 'WAITING',
    WORKING: 'WORKING'
})
export const MuseConnectorAction = Object.freeze({ ADD_ACCOUNT: 'ADD_ACCOUNT', ADD_SCOPE: 'ADD_SCOPE', CONNECT: 'CONNECT' })
export const SpaceCardSource = Object.freeze({ LOCAL: 'LOCAL', SAVED: 'SAVED' })
export const SpaceCardStatus = Object.freeze({ CONSTRUCTING: 'CONSTRUCTING', READY: 'READY' })
export const SecureCredentialRequestStatus = Object.freeze({ PENDING: 'PENDING' })
export const ClientResolvedValueType = Object.freeze({ VIEWER_NAME: 'VIEWER_NAME' })
export const EventDetailsItemType = Object.freeze({ FACEBOOK_EVENT: 'FACEBOOK_EVENT', WEB_EVENT: 'WEB_EVENT' })

const nonEmptyText = (value, what) => {
    if (typeof value !== 'string' || value.trim() === '') {
        throw new TypeError(what + ' must be a non-empty string')
    }
    return value
}

const httpsUrl = (value, what) => {
    if (typeof value !== 'string') {
        throw new TypeError(what + ' must be an https url')
    }
    let parsed
    try {
        parsed = new URL(value)
    }
    catch {
        throw new TypeError(what + ' must be an https url')
    }
    if (parsed.protocol !== 'https:' || !parsed.hostname) {
        throw new TypeError(what + ' must be an https url')
    }
    return value
}

const primitiveSection = (typename, fields) => AIRich.newLayout('Single', { ...trimEmpty(fields), __typename: typename })
const richItem = (typename, fields) => trimEmpty({ ...fields, __typename: typename })

export const encryptedMediaItem = ({ directPath, mediaKey, fileSha256, fileEncSha256, mimeType, ...extra } = {}) =>
    richItem('GenAIEncryptedMediaItem', {
        direct_path: directPath,
        media_key: mediaKey,
        file_sha256: fileSha256,
        file_enc_sha256: fileEncSha256,
        mime_type: mimeType,
        ...extra
    })

export const adsReferenceItem = ({ displayName, ...extra } = {}) => {
    nonEmptyText(displayName, 'adsReferenceItem displayName')
    return richItem('GenAIAdsReferenceItem', { display_name: displayName, ...extra })
}

export const clientResolvedValueItem = ({ type = ClientResolvedValueType.VIEWER_NAME, value, ...extra } = {}) => {
    if (!Object.values(ClientResolvedValueType).includes(type)) {
        throw new TypeError('clientResolvedValueItem type must be one of ' + Object.values(ClientResolvedValueType).join(', '))
    }
    nonEmptyText(value, 'clientResolvedValueItem value')
    return richItem('GenAIClientResolvedValueItem', { type, value, ...extra })
}

export const eventDetailsItem = ({ id, title, type = EventDetailsItemType.WEB_EVENT, startTime, endTime, ...extra } = {}) => {
    if (!Object.values(EventDetailsItemType).includes(type)) {
        throw new TypeError('eventDetailsItem type must be one of ' + Object.values(EventDetailsItemType).join(', '))
    }
    return richItem('GenAIEventDetailsItem', {
        ...(id !== undefined ? { id: String(id) } : {}),
        title,
        type,
        start_time: startTime,
        end_time: endTime,
        ...extra
    })
}

export const eventEntityItem = ({ name, ...extra } = {}) => {
    nonEmptyText(name, 'eventEntityItem name')
    return richItem('GenAIEventEntityItem', { name, ...extra })
}

export const p13nTransparencySectionContent = ({ annotation, signals = [], responseId, ...extra } = {}) => {
    if (!Array.isArray(signals)) {
        throw new TypeError('p13nTransparencySectionContent signals must be an array')
    }
    return richItem('GenAIP13NTransparencySectionContent', {
        annotation,
        signals,
        response_id: responseId,
        ...extra
    })
}

export const selectableTextItem = ({ id, text, label, ...extra } = {}) => {
    nonEmptyText(text, 'selectableTextItem text')
    return richItem('GenAISelectableTextItem', {
        ...(id !== undefined ? { id: String(id) } : {}),
        text,
        label,
        ...extra
    })
}

export const weatherWidgetForecastItem = ({ id, day, temperature, temperatureUnit, weatherIcon, ...extra } = {}) =>
    richItem('GenAIWeatherWidgetForecastItem', {
        ...(id !== undefined ? { id: String(id) } : {}),
        day,
        temperature,
        temperature_unit: temperatureUnit,
        weather_icon: weatherIcon,
        ...extra
    })

export const browserTaskSection = ({
    browserTaskId,
    title,
    activityTitle,
    statusLabel,
    terminalReason,
    state,
    status,
    previewAvailable,
    currentSite,
    encryptedScreenshot,
    updatedAtMs,
    version,
    ...extra
} = {}) => {
    nonEmptyText(browserTaskId, 'browserTaskSection browserTaskId')
    if (state !== undefined && !Object.values(BrowserTaskState).includes(state)) {
        throw new TypeError('browserTaskSection state must be one of ' + Object.values(BrowserTaskState).join(', '))
    }
    return primitiveSection('GenAIBrowserTaskPrimitive', {
        browser_task_id: browserTaskId,
        title,
        activity_title: activityTitle,
        status_label: statusLabel,
        terminal_reason: terminalReason,
        state,
        status,
        preview_available: previewAvailable,
        current_site: currentSite,
        encrypted_screenshot: encryptedScreenshot,
        updated_at_ms: updatedAtMs,
        version,
        ...extra
    })
}

export const museConnectorActionCardSection = ({
    title,
    subtitle,
    ctaLabel,
    action,
    actionUrl,
    connectorId,
    accountId,
    cardId,
    imageUrl,
    scopeKey,
    status,
    ...extra
} = {}) => {
    nonEmptyText(title, 'museConnectorActionCardSection title')
    nonEmptyText(connectorId, 'museConnectorActionCardSection connectorId')
    if (!Object.values(MuseConnectorAction).includes(action)) {
        throw new TypeError('museConnectorActionCardSection action must be one of ' + Object.values(MuseConnectorAction).join(', '))
    }
    httpsUrl(actionUrl, 'museConnectorActionCardSection actionUrl')
    return primitiveSection('GenAIMuseConnectorActionCardPrimitive', {
        account_id: accountId,
        action,
        action_url: actionUrl,
        card_id: cardId,
        connector_id: connectorId,
        cta_label: ctaLabel,
        image_url: imageUrl,
        scope_key: scopeKey,
        status,
        subtitle,
        title,
        ...extra
    })
}

export const secureCredentialRequestSection = ({
    requestId,
    title,
    subtitle,
    host,
    pageUrl,
    fields,
    status = SecureCredentialRequestStatus.PENDING,
    ...extra
} = {}) => {
    nonEmptyText(requestId, 'secureCredentialRequestSection requestId')
    nonEmptyText(title, 'secureCredentialRequestSection title')
    nonEmptyText(host, 'secureCredentialRequestSection host')
    httpsUrl(pageUrl, 'secureCredentialRequestSection pageUrl')
    if (!Object.values(SecureCredentialRequestStatus).includes(status)) {
        throw new TypeError('secureCredentialRequestSection status must be PENDING')
    }
    if (!Array.isArray(fields) || fields.length === 0) {
        throw new TypeError('secureCredentialRequestSection fields must be a non-empty array')
    }
    const normalized = fields.map(field => {
        if (field === null || typeof field !== 'object' || Array.isArray(field)) {
            throw new TypeError('secureCredentialRequestSection field must be an object')
        }
        nonEmptyText(field.label, 'secureCredentialRequestSection field label')
        return {
            ...field,
            name: field.name ?? field.id ?? field.label
        }
    })
    return primitiveSection('GenAISecureCredentialRequestPrimitive', {
        request_id: requestId,
        title,
        subtitle,
        host,
        page_url: pageUrl,
        fields: normalized,
        status,
        ...extra
    })
}

export const spaceCardSection = ({
    displayName,
    source,
    artifactRef,
    canOpen,
    icon,
    shareUrl,
    slug,
    sourceUrl,
    status,
    thumbnail,
    xmdsIcon,
    ...extra
} = {}) => {
    nonEmptyText(displayName, 'spaceCardSection displayName')
    if (!Object.values(SpaceCardSource).includes(source)) {
        throw new TypeError('spaceCardSection source must be one of ' + Object.values(SpaceCardSource).join(', '))
    }
    if (status !== undefined && !Object.values(SpaceCardStatus).includes(status)) {
        throw new TypeError('spaceCardSection status must be one of ' + Object.values(SpaceCardStatus).join(', '))
    }
    if (shareUrl !== undefined) {
        httpsUrl(shareUrl, 'spaceCardSection shareUrl')
    }
    if (sourceUrl !== undefined) {
        httpsUrl(sourceUrl, 'spaceCardSection sourceUrl')
    }
    return primitiveSection('GenAISpaceCardPrimitive', {
        artifact_ref: artifactRef,
        can_open: canOpen === undefined ? undefined : Boolean(canOpen),
        display_name: displayName,
        icon,
        share_url: shareUrl,
        slug,
        source,
        source_url: sourceUrl,
        status,
        thumbnail,
        xmds_icon: xmdsIcon,
        ...extra
    })
}

export const htmlCardSection = (html, { trustedSources = [], title, ...extra } = {}) => {
    nonEmptyText(html, 'htmlCardSection html')
    if (!Array.isArray(trustedSources)) {
        throw new TypeError('htmlCardSection trustedSources must be an array')
    }
    return primitiveSection(AI_RICH_HTML_CARD_PRIMITIVE, {
        html_content: html,
        trusted_sources: trustedSources.map(String),
        title,
        ...extra
    })
}

export const labelSection = (label, { icon, ...extra } = {}) => {
    nonEmptyText(label, 'labelSection label')
    return primitiveSection('GenAILabelPrimitive', { label, icon, ...extra })
}

export const listSection = (items = [], { title, ...extra } = {}) => {
    if (!Array.isArray(items)) {
        throw new TypeError('listSection items must be an array')
    }
    return primitiveSection('GenAIListPrimitive', {
        title,
        items: items.map(item => (typeof item === 'string' ? { text: item } : item)),
        ...extra
    })
}

export const selectableTextSection = (text, { label, items, ...extra } = {}) => {
    nonEmptyText(text, 'selectableTextSection text')
    if (items !== undefined && !Array.isArray(items)) {
        throw new TypeError('selectableTextSection items must be an array')
    }
    return primitiveSection('GenAISelectableTextPrimitive', {
        text,
        label,
        items: items === undefined ? undefined : items.map(item => (typeof item === 'string' ? selectableTextItem({ text: item }) : item)),
        ...extra
    })
}

export const weatherWidgetSection = ({
    title,
    temperature,
    temperatureUnit,
    weatherIcon,
    description,
    forecast = [],
    ...extra
} = {}) => {
    if (!Array.isArray(forecast)) {
        throw new TypeError('weatherWidgetSection forecast must be an array')
    }
    return primitiveSection('GenAIWeatherWidgetPrimitive', {
        title,
        temperature,
        temperature_unit: temperatureUnit,
        weather_icon: weatherIcon,
        description,
        forecast,
        ...extra
    })
}

export const writingBlockSection = (text, { title, ...extra } = {}) => {
    nonEmptyText(text, 'writingBlockSection text')
    return primitiveSection('GenAIWritingBlockPrimitive', { text, title, ...extra })
}

export const nativeWidgetSection = (fields = {}) => {
    if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) {
        throw new TypeError('nativeWidgetSection fields must be an object')
    }
    return primitiveSection('GenAINativeWidgetPrimitive', fields)
}

export const declarativeUISection = (fields = {}) => {
    if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) {
        throw new TypeError('declarativeUISection fields must be an object')
    }
    return primitiveSection('GenAIDeclarativeUIPrimitive', fields)
}

export const localMediaSection = ({ url, mimetype, title, ...extra } = {}) => {
    nonEmptyText(url, 'localMediaSection url')
    return primitiveSection('GenAILocalMediaPrimitive', { url, mimetype, title, ...extra })
}

export const readAloudSection = (text, { label, ...extra } = {}) => {
    nonEmptyText(text, 'readAloudSection text')
    return primitiveSection('GenAIReadAloudPrimitive', { text, label, ...extra })
}

export const sportsScheduleWidgetSection = ({ title, league, matches = [], ...extra } = {}) => {
    if (!Array.isArray(matches)) {
        throw new TypeError('sportsScheduleWidgetSection matches must be an array')
    }
    return primitiveSection('GenAISportsScheduleWidgetPrimitive', { title, league, matches, ...extra })
}

export const BLOKS_A2UI_TYPE = 'im_a2ui'
export const BLOKS_A2UI_REPLY_ACTION = 'a2ui_reply_action'
export const BLOKS_A2UI_SUPPORTED_ELEMENTS = Object.freeze(['info_card', 'list_card', 'choices', 'confirmation'])

const bloksPayloadData = (data) => {
    if (data === undefined || data === null) {
        return ''
    }
    if (typeof data === 'string') {
        return data
    }
    if (typeof data !== 'object' || Array.isArray(data)) {
        throw new TypeError('bloks data must be a JSON string or a plain object')
    }
    return JSON.stringify(data)
}

const bloksType = (type, caller) => {
    if (typeof type !== 'string' || type.trim() === '') {
        throw new TypeError(caller + ' requires a non-empty bloks type')
    }
    return type
}

export const bloksSection = (type, data, { uuid, initialResponse = '', versioningId = '' } = {}) =>
    AIRich.newLayout('Single', {
        type: bloksType(type, 'bloksSection'),
        data: bloksPayloadData(data),
        uuid: uuid ?? randomUUID(),
        initial_response: String(initialResponse),
        versioning_id: String(versioningId),
        __typename: 'FOABloksPrimitive'
    })

export const bloksWidget = ({ type, data, uuid, fallback = '' } = {}) => ({
    type: bloksType(type, 'bloksWidget'),
    data: bloksPayloadData(data),
    uuid: uuid ?? randomUUID(),
    fallback: String(fallback)
})

export const A2UI_VERSION = 'v0.9'
export const A2UI_BASIC_CATALOG = 'https://meta.ai/a2ui/catalogs/meta_ai/v1/catalog.json'
export const A2UI_ROOT_ID = 'root'

const a2uiNode = (component) => (id, extra = {}) => {
    if (typeof id !== 'string' || id.trim() === '') {
        throw new TypeError('every a2ui component needs a non-empty id')
    }
    return trimEmpty({ id, component, ...extra })
}

export const a2uiText = (id, text, { variant = 'body' } = {}) =>
    a2uiNode('Text')(id, { text: String(text), variant })

export const a2uiImage = (id, url, { variant = 'header', fit = 'cover' } = {}) => {
    if (typeof url !== 'string' || url.trim() === '') {
        throw new TypeError('a2uiImage requires a url')
    }
    return a2uiNode('Image')(id, { url, variant, fit })
}

const a2uiContainer = (component) => (id, children = []) => {
    if (!Array.isArray(children)) {
        throw new TypeError('a2ui container children must be an array of component ids')
    }
    return a2uiNode(component)(id, { children: children.map(String) })
}

export const a2uiColumn = a2uiContainer('Column')
export const a2uiRow = a2uiContainer('Row')

export const a2uiCard = (id, child) => {
    if (typeof child !== 'string' || child.trim() === '') {
        throw new TypeError('a2uiCard takes the id of one child component, not an array')
    }
    return a2uiNode('Card')(id, { child })
}

const a2uiElement = (type) => (element = {}) => {
    if (element === null || typeof element !== 'object' || Array.isArray(element)) {
        throw new TypeError('a2ui ' + type + ' element must be a plain object')
    }
    return { type, ...element }
}

export const a2uiInfoCard = a2uiElement('info_card')
export const a2uiListCard = a2uiElement('list_card')
export const a2uiChoices = a2uiElement('choices')
export const a2uiConfirmation = a2uiElement('confirmation')

const A2UI_FALLBACK_KEYS = Object.freeze(['text', 'title', 'label', 'body'])

export const a2uiFallback = (components) => {
    const list = Array.isArray(components)
        ? components
        : (components && typeof components === 'object' ? [components] : [])
    return list
        .map(component => A2UI_FALLBACK_KEYS
            .map(key => component?.[key])
            .find(value => typeof value === 'string' && value.trim() !== '') ?? '')
        .filter(Boolean)
        .join('\n')
}

export const a2uiSurface = (components, { surfaceId, root = A2UI_ROOT_ID, catalogId, sendDataModel, version = A2UI_VERSION, type, title } = {}) => {
    if (!Array.isArray(components) || components.length === 0) {
        throw new TypeError('a2uiSurface requires at least one component')
    }
    if (!components.some(component => component?.id === root)) {
        throw new TypeError('a2ui components must include one with id "' + root + '" to serve as the root')
    }
    return trimEmpty({
        version,
        type,
        title,
        createSurface: trimEmpty({
            surfaceId: surfaceId ?? 'card-' + randomUUID(),
            root,
            catalogId,
            sendDataModel: sendDataModel === undefined ? undefined : !!sendDataModel,
            components
        })
    })
}

export const a2uiWidget = (components, { uuid, surfaceId, root, catalogId, sendDataModel, version, type, title, fallback, data } = {}) => {
    const id = uuid ?? randomUUID()
    const payload = data ?? a2uiSurface(components, { surfaceId: surfaceId ?? 'card-' + id, root, catalogId, sendDataModel, version, type, title })
    return bloksWidget({
        type: BLOKS_A2UI_TYPE,
        uuid: id,
        fallback: fallback === undefined ? a2uiFallback(Array.isArray(components) && components.length ? components : payload) : fallback,
        data: payload
    })
}

export const sendA2UI = async (sock, jid, components, { buttons = [], contextInfo, messageId, additionalNodes = [], ...options } = {}) => {
    if (!sock) {
        throw new TypeError('sendA2UI requires a socket as the first argument')
    }
    if (!jid) {
        throw new TypeError('sendA2UI requires a target jid')
    }
    if (!Array.isArray(buttons)) {
        throw new TypeError('sendA2UI buttons must be an array of native flow buttons')
    }

    const widget = a2uiWidget(components, options)
    const text = widget.fallback

    const msg = generateWAMessageFromContent(
        jid,
        {
            interactiveMessage: trimEmpty({
                nativeFlowMessage: { buttons, messageParamsJson: JSON.stringify({}), messageVersion: 1 },
                bloksWidget: widget,
                ...(text ? { body: { text } } : {}),
                contextInfo
            })
        },
        { messageId, ...options }
    )

    const bizNode = getBizNodeForMessage(msg.message, { logger: sock.logger })

    await sock.relayMessage(msg.key.remoteJid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [
            bizNode,
            ...additionalNodes
        ],
        ...options
    })

    return msg
}

export const buildA2UISection = (components, { uuid, surfaceId, root, catalogId, sendDataModel, version, type, title, data, initialResponse, versioningId } = {}) =>
    bloksSection(
        BLOKS_A2UI_TYPE,
        data ?? a2uiSurface(components, { surfaceId, root, catalogId, sendDataModel, version, type, title }),
        { uuid, initialResponse, versioningId }
    )

export const sendA2UIBloks = async (sock, jid, components, { uuid, surfaceId, root, catalogId, sendDataModel, version, type, title, data, initialResponse, versioningId, ...options } = {}) => {
    if (!sock) {
        throw new TypeError('sendA2UIBloks requires a socket as the first argument')
    }
    if (!jid) {
        throw new TypeError('sendA2UIBloks requires a target jid')
    }

    const rich = new AIRich(sock)
    rich.addSection(buildA2UISection(components, { uuid, surfaceId, root, catalogId, sendDataModel, version, type, title, data, initialResponse, versioningId }))

    return rich.send(jid, options)
}

export const A2UI_FORM_NATIVE_FLOW = 'form_message'
export const A2UI_FORM_VERSION = '2'
export const A2UI_FORM_PAYLOAD_TYPE = 'a2ui_form'
export const A2UI_FORM_ROOT_ID = 'form'
export const A2UI_FORM_LIMITS = Object.freeze({
    formChildren: 3,
    choiceOptions: 100,
    pillOptions: 14,
    optionChildren: 3,
    inputFields: 5,
    inputFieldLength: 128
})

const A2UI_FORM_RESERVED_IDS = new Set(['__proto__', 'response'])
const A2UI_CHOICE_VARIANTS = new Set(['mutuallyExclusive', 'multipleSelection'])

const a2uiFormId = (value, what) => {
    if (typeof value !== 'string' || value.trim() === '') {
        throw new TypeError(what + ' needs a non-empty id')
    }
    if (A2UI_FORM_RESERVED_IDS.has(value)) {
        throw new TypeError(what + ' id "' + value + '" is reserved')
    }
    return value
}

const a2uiFormText = (value, what) => {
    if (typeof value !== 'string' || value.trim() === '') {
        throw new TypeError(what + ' must be a non-empty string')
    }
    return value
}

const a2uiFormCount = (list, min, max, what) => {
    if (!Array.isArray(list) || list.length < min || list.length > max) {
        throw new TypeError(what + ' takes ' + min + ' to ' + max + ' items')
    }
    return list
}

const a2uiChoiceVariant = (variant) => {
    if (variant === undefined) {
        return 'mutuallyExclusive'
    }
    if (!A2UI_CHOICE_VARIANTS.has(variant)) {
        throw new TypeError('a2ui choice variant must be mutuallyExclusive or multipleSelection')
    }
    return variant
}

const normalizeA2UIChoiceOption = (option, what) => {
    if (option === null || typeof option !== 'object' || Array.isArray(option)) {
        throw new TypeError(what + ' must be an object')
    }
    const id = a2uiFormText(option.id, what + ' id')
    const title = a2uiFormText(option.title, what + ' title')
    if (option.children !== undefined && option.children !== null &&
        !(Array.isArray(option.children) && option.children.length === 0)) {
        throw new TypeError(what + ' children are only allowed on pill options')
    }
    return { id, title }
}

const normalizeA2UIChoiceDefaults = (defaultId, optionIds, variant, what) => {
    if (defaultId === undefined) {
        return undefined
    }
    const list = Array.isArray(defaultId) ? defaultId : [defaultId]
    if (list.length === 0) {
        throw new TypeError(what + ' default cannot be empty')
    }
    if (variant !== 'multipleSelection' && list.length > 1) {
        throw new TypeError(what + ' takes one default unless multipleSelection is used')
    }
    for (const value of list) {
        if (typeof value !== 'string' || value.trim() === '') {
            throw new TypeError(what + ' default must be a non-empty string')
        }
        if (!optionIds.has(value)) {
            throw new TypeError(what + ' default "' + value + '" is not an option')
        }
    }
    return defaultId
}

const normalizeA2UIChoiceFields = (input, { maxOptions, optionParser, requireLabel, what }) => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new TypeError(what + ' must be an object')
    }
    const variant = a2uiChoiceVariant(input.variant)
    const rawOptions = a2uiFormCount(input.options, 1, maxOptions, what + ' options')
    const options = []
    const optionIds = new Set()
    for (const option of rawOptions) {
        const normalized = optionParser(option, what + ' option')
        if (optionIds.has(normalized.id)) {
            throw new TypeError(what + ' option id "' + normalized.id + '" is duplicated')
        }
        optionIds.add(normalized.id)
        options.push(normalized)
    }
    const labelValue = input.label ?? input.title
    const label = labelValue === undefined ? undefined : a2uiFormText(labelValue, what + ' label')
    if (requireLabel && label === undefined) {
        throw new TypeError(what + ' needs a label')
    }
    const allow = input.allowCustomAnswer ?? input.allow_custom_answer ?? input.allow_custom
    if (allow !== undefined && typeof allow !== 'boolean') {
        throw new TypeError(what + ' allowCustomAnswer must be a boolean')
    }
    const defaultId = input.defaultId !== undefined ? input.defaultId : input.default_id
    const normalizedDefault = normalizeA2UIChoiceDefaults(defaultId, optionIds, variant, what)
    const button = input.button === undefined ? undefined : a2uiFormText(input.button, what + ' button')
    return {
        variant,
        options,
        ...(label !== undefined ? { label } : {}),
        allow_custom_answer: allow === true,
        ...(normalizedDefault !== undefined ? { default_id: normalizedDefault } : {}),
        ...(button !== undefined ? { button } : {})
    }
}

const normalizeA2UIChoicePickerComponent = (input, requireLabel = true) => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new TypeError('ChoicePicker must be an object')
    }
    const id = a2uiFormId(input.id, 'ChoicePicker')
    const fields = normalizeA2UIChoiceFields(input, {
        maxOptions: A2UI_FORM_LIMITS.choiceOptions,
        optionParser: normalizeA2UIChoiceOption,
        requireLabel,
        what: 'ChoicePicker'
    })
    return { id, component: 'ChoicePicker', ...fields }
}

const normalizeA2UIPillChild = (child) => {
    if (child === null || typeof child !== 'object' || Array.isArray(child) || child.component !== 'ChoicePicker') {
        throw new TypeError('CompositePillWithChoicePicker children must be ChoicePicker components')
    }
    return normalizeA2UIChoicePickerComponent(child, false)
}

const normalizeA2UIPillOption = (option, what) => {
    if (option === null || typeof option !== 'object' || Array.isArray(option)) {
        throw new TypeError(what + ' must be an object')
    }
    const id = a2uiFormText(option.id, what + ' id')
    const title = a2uiFormText(option.title, what + ' title')
    const rawChildren = option.children === undefined || option.children === null ? [] : option.children
    if (!Array.isArray(rawChildren) || rawChildren.length > A2UI_FORM_LIMITS.optionChildren) {
        throw new TypeError(what + ' takes up to ' + A2UI_FORM_LIMITS.optionChildren + ' children')
    }
    const children = rawChildren.map(normalizeA2UIPillChild)
    const childIds = new Set()
    for (const child of children) {
        if (childIds.has(child.id)) {
            throw new TypeError(what + ' child id "' + child.id + '" is duplicated')
        }
        childIds.add(child.id)
    }
    return { id, title, children }
}

const normalizeA2UICompositePillComponent = (input) => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new TypeError('CompositePillWithChoicePicker must be an object')
    }
    const id = a2uiFormId(input.id, 'CompositePillWithChoicePicker')
    const fields = normalizeA2UIChoiceFields(input, {
        maxOptions: A2UI_FORM_LIMITS.pillOptions,
        optionParser: normalizeA2UIPillOption,
        requireLabel: true,
        what: 'CompositePillWithChoicePicker'
    })
    if (fields.variant !== 'mutuallyExclusive' && fields.options.some(option => option.children.length > 0)) {
        throw new TypeError('CompositePillWithChoicePicker only reveals children when the variant is mutuallyExclusive')
    }
    return { id, component: 'CompositePillWithChoicePicker', ...fields }
}

const normalizeA2UIInputFieldsComponent = (input) => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new TypeError('InputFields must be an object')
    }
    const id = a2uiFormId(input.id, 'InputFields')
    const label = a2uiFormText(input.label ?? input.title, 'InputFields label')
    const rawFields = a2uiFormCount(input.fields, 1, A2UI_FORM_LIMITS.inputFields, 'InputFields fields')
    const fieldIds = new Set()
    const fields = rawFields.map(field => {
        if (field === null || typeof field !== 'object' || Array.isArray(field)) {
            throw new TypeError('InputFields field must be an object')
        }
        const fieldId = a2uiFormId(field.id, 'InputFields field')
        if (fieldIds.has(fieldId)) {
            throw new TypeError('InputFields field id "' + fieldId + '" is duplicated')
        }
        fieldIds.add(fieldId)
        const fieldLabel = a2uiFormText(field.label, 'InputFields field label')
        const type = field.type === undefined ? 'text' : field.type
        if (type !== 'text') {
            throw new TypeError('InputFields field type must be text')
        }
        if (field.required !== undefined && typeof field.required !== 'boolean') {
            throw new TypeError('InputFields field required must be a boolean')
        }
        let defaultValue
        if (field.default !== undefined) {
            if (typeof field.default !== 'string') {
                throw new TypeError('InputFields field default must be a string')
            }
            const trimmed = field.default.trim()
            if (trimmed.length > A2UI_FORM_LIMITS.inputFieldLength) {
                throw new TypeError('InputFields field default is too long')
            }
            if (trimmed !== '') {
                defaultValue = trimmed
            }
        }
        return {
            id: fieldId,
            label: fieldLabel,
            type: 'text',
            required: field.required === true,
            ...(defaultValue !== undefined ? { default: defaultValue } : {})
        }
    })
    const button = input.button === undefined ? undefined : a2uiFormText(input.button, 'InputFields button')
    return { id, component: 'InputFields', label, fields, ...(button !== undefined ? { button } : {}) }
}

const normalizeA2UIFormRoot = (input) => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
        throw new TypeError('form must be an object')
    }
    const id = a2uiFormId(input.id, 'form')
    const rawChildren = a2uiFormCount(input.children, 1, A2UI_FORM_LIMITS.formChildren, 'form children')
    const children = rawChildren.map(child => a2uiFormText(child, 'form child id'))
    if (new Set(children).size !== children.length) {
        throw new TypeError('form children must be unique')
    }
    return { id, component: 'form', children }
}

const normalizeA2UIFormComponent = (component) => {
    if (component === null || typeof component !== 'object' || Array.isArray(component)) {
        throw new TypeError('a2ui form component must be an object')
    }
    switch (component.component) {
        case 'form':
            return normalizeA2UIFormRoot(component)
        case 'ChoicePicker':
            return normalizeA2UIChoicePickerComponent(component, true)
        case 'CompositePillWithChoicePicker':
            return normalizeA2UICompositePillComponent(component)
        case 'InputFields':
            return normalizeA2UIInputFieldsComponent(component)
        default:
            throw new TypeError('unsupported a2ui form component: ' + component.component)
    }
}

export const a2uiForm = (id, children) =>
    normalizeA2UIFormRoot({ id, component: 'form', children })

export const a2uiChoicePicker = (id, { variant, label, title, options, allowCustomAnswer, allow_custom_answer, allow_custom, defaultId, default_id, button } = {}) =>
    normalizeA2UIChoicePickerComponent({ id, component: 'ChoicePicker', variant, label, title, options, allowCustomAnswer, allow_custom_answer, allow_custom, defaultId, default_id, button }, true)

export const a2uiCompositePillWithChoicePicker = (id, { variant, label, title, options, allowCustomAnswer, allow_custom_answer, allow_custom, defaultId, default_id, button } = {}) =>
    normalizeA2UICompositePillComponent({ id, component: 'CompositePillWithChoicePicker', variant, label, title, options, allowCustomAnswer, allow_custom_answer, allow_custom, defaultId, default_id, button })

export const a2uiInputFields = (id, { label, title, fields, button } = {}) =>
    normalizeA2UIInputFieldsComponent({ id, component: 'InputFields', label, title, fields, button })

export const a2uiFormPayload = (components, { root = A2UI_FORM_ROOT_ID } = {}) => {
    if (!Array.isArray(components) || components.length === 0) {
        throw new TypeError('a2uiFormPayload requires at least one component')
    }
    if (typeof root !== 'string' || root.trim() === '') {
        throw new TypeError('a2uiFormPayload root must be a non-empty string')
    }
    const normalized = components.map(normalizeA2UIFormComponent)
    const componentIds = new Set()
    for (const component of normalized) {
        if (componentIds.has(component.id)) {
            throw new TypeError('a2ui form component id "' + component.id + '" is duplicated')
        }
        componentIds.add(component.id)
    }
    const pillChildOwners = new Map()
    for (const component of normalized) {
        if (component.component !== 'CompositePillWithChoicePicker') {
            continue
        }
        for (const option of component.options) {
            for (const child of option.children) {
                const owner = pillChildOwners.get(child.id)
                if (owner !== undefined && owner !== component.id) {
                    throw new TypeError('a2ui form pill child id "' + child.id + '" is duplicated')
                }
                pillChildOwners.set(child.id, component.id)
            }
        }
    }
    const questionIds = new Set()
    for (const component of normalized) {
        if (component.component === 'form') {
            continue
        }
        const ids = component.component === 'InputFields'
            ? component.fields.map(field => field.id)
            : [component.id]
        for (const id of ids) {
            if (pillChildOwners.has(id) || questionIds.has(id)) {
                throw new TypeError('a2ui form question id "' + id + '" is duplicated')
            }
            questionIds.add(id)
        }
    }
    const rootComponent = normalized.find(component => component.component === 'form' && component.id === root)
    if (!rootComponent) {
        throw new TypeError('a2ui form components must include a form root with id "' + root + '"')
    }
    const steps = new Map(normalized.filter(component => component.component !== 'form').map(component => [component.id, component]))
    for (const childId of rootComponent.children) {
        if (!steps.has(childId)) {
            throw new TypeError('a2ui form root child "' + childId + '" does not match a step component')
        }
    }
    return {
        version: A2UI_FORM_VERSION,
        payload: {
            type: A2UI_FORM_PAYLOAD_TYPE,
            data: { root, components: normalized }
        }
    }
}

const resolveA2UIFormPayload = (input, root) => {
    if (Array.isArray(input)) {
        return a2uiFormPayload(input, { root: root ?? A2UI_FORM_ROOT_ID })
    }
    if (input !== null && typeof input === 'object') {
        const data = input.payload?.data ?? input
        if (Array.isArray(data?.components)) {
            return a2uiFormPayload(data.components, { root: root ?? data.root ?? A2UI_FORM_ROOT_ID })
        }
    }
    throw new TypeError('a2ui form needs a components array or an a2uiFormPayload object')
}

export const a2uiFormNativeFlow = (input, { button = 'Open form', root } = {}) => {
    const payload = resolveA2UIFormPayload(input, root)
    if (typeof button !== 'string' || button.trim() === '') {
        throw new TypeError('a2ui form button text must be a non-empty string')
    }
    return {
        buttons: [{ name: A2UI_FORM_NATIVE_FLOW, buttonParamsJson: JSON.stringify({ display_text: button }) }],
        messageParamsJson: JSON.stringify(payload),
        messageVersion: 1
    }
}

export const sendA2UIForm = async (sock, jid, input, { button = 'Open form', root, body, text, footer, contextInfo, messageId, additionalNodes = [], ...options } = {}) => {
    if (!sock) {
        throw new TypeError('sendA2UIForm requires a socket as the first argument')
    }
    if (!jid) {
        throw new TypeError('sendA2UIForm requires a target jid')
    }
    if (!Array.isArray(additionalNodes)) {
        throw new TypeError('sendA2UIForm additionalNodes must be an array')
    }
    const bodyText = body !== undefined ? body : text
    if (bodyText !== undefined && typeof bodyText !== 'string') {
        throw new TypeError('sendA2UIForm body must be a string')
    }
    if (footer !== undefined && typeof footer !== 'string') {
        throw new TypeError('sendA2UIForm footer must be a string')
    }
    const nativeFlowMessage = a2uiFormNativeFlow(input, { button, root })
    const msg = generateWAMessageFromContent(
        jid,
        {
            interactiveMessage: trimEmpty({
                nativeFlowMessage,
                ...(bodyText !== undefined ? { body: { text: bodyText } } : {}),
                ...(footer !== undefined ? { footer: { text: footer } } : {}),
                contextInfo
            })
        },
        { messageId, ...options }
    )
    const bizNode = getBizNodeForMessage(msg.message, { logger: sock.logger })
    await sock.relayMessage(msg.key.remoteJid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [
            bizNode,
            ...additionalNodes
        ],
        ...options
    })
    return msg
}

const isA2UIFormAnswers = value =>
    value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.values(value).every(answer => typeof answer === 'string' || (Array.isArray(answer) && answer.every(item => typeof item === 'string')))

export const parseA2UIFormAnswers = (params) => {
    let value = params
    if (typeof value === 'string') {
        try {
            value = JSON.parse(value)
        }
        catch {
            return undefined
        }
    }
    if (!isA2UIFormAnswers(value)) {
        return undefined
    }
    const keys = Object.keys(value)
    if (keys.length === 1 && keys[0] === 'response' && typeof value.response === 'string') {
        try {
            const inner = JSON.parse(value.response)
            if (isA2UIFormAnswers(inner)) {
                return inner
            }
        }
        catch {
            return value
        }
    }
    return value
}

export const AI_RICH_SUBMESSAGE_GRID_IMAGE = 1
export const AI_RICH_SUBMESSAGE_TEXT = 2
export const AI_RICH_SUBMESSAGE_INLINE_IMAGE = 3
export const AI_RICH_SUBMESSAGE_TABLE = 4
export const AI_RICH_SUBMESSAGE_CODE = 5
export const AI_RICH_SUBMESSAGE_DYNAMIC = 6
export const AI_RICH_SUBMESSAGE_MAP = 7
export const AI_RICH_SUBMESSAGE_LATEX = 8
export const AI_RICH_SUBMESSAGE_CONTENT_ITEMS = 9

const AIRICH_TYPENAME = 'FOABloksPrimitive'

const AI_RICH_SUBMESSAGE_FACTORIES = Object.freeze({
    text: (text) => ({
        messageType: AI_RICH_SUBMESSAGE_TEXT,
        messageText: String(text)
    }),
    inline_image: ({ previewUrl, highResUrl, sourceUrl, text = '', alignment, tapLinkUrl } = {}) => {
        if (typeof previewUrl !== 'string' || previewUrl.trim() === '') {
            throw new TypeError('inline_image requires a previewUrl')
        }
        return {
            messageType: AI_RICH_SUBMESSAGE_INLINE_IMAGE,
            imageMetadata: trimEmpty({
                imageUrl: trimEmpty({
                    imagePreviewUrl: previewUrl,
                    imageHighResUrl: highResUrl,
                    sourceUrl
                }),
                imageText: text,
                alignment,
                tapLinkUrl
            })
        }
    },
    table: ({ rows, title } = {}) => {
        if (!Array.isArray(rows) || rows.length === 0) {
            throw new TypeError('table requires a non-empty rows array')
        }
        return {
            messageType: AI_RICH_SUBMESSAGE_TABLE,
            tableMetadata: trimEmpty({
                rows: rows.map(row => ({ items: row.items.map(String), isHeading: !!row.isHeading })),
                title
            })
        }
    },
    content_items: ({ items, ...rest } = {}) => {
        if (!Array.isArray(items) || items.length === 0) {
            throw new TypeError('content_items requires a non-empty items array')
        }
        return {
            messageType: AI_RICH_SUBMESSAGE_CONTENT_ITEMS,
            contentItemsMetadata: { ...rest, items }
        }
    },
    grid_image: ({ gridImageUrl, imageUrls } = {}) => {
        const urls = Array.isArray(imageUrls) ? imageUrls : []
        if (!gridImageUrl && urls.length === 0) {
            throw new TypeError('grid_image requires gridImageUrl or imageUrls')
        }
        return {
            messageType: AI_RICH_SUBMESSAGE_GRID_IMAGE,
            gridImageMetadata: trimEmpty({ gridImageUrl, imageUrls: urls.length ? urls : undefined })
        }
    },
    code: ({ language, blocks } = {}) => {
        if (!Array.isArray(blocks) || blocks.length === 0) {
            throw new TypeError('code requires a non-empty blocks array')
        }
        return {
            messageType: AI_RICH_SUBMESSAGE_CODE,
            codeMetadata: trimEmpty({
                codeLanguage: language,
                codeBlocks: blocks.map(block => {
                    if (typeof block === 'string') return { codeContent: block }
                    if (!block || typeof block !== 'object') {
                        throw new TypeError('code blocks must be strings or objects')
                    }
                    return trimEmpty({ highlightType: block.highlightType, codeContent: block.codeContent ?? block.content })
                })
            })
        }
    },
    dynamic: ({ type, version, url, loopCount } = {}) => ({
        messageType: AI_RICH_SUBMESSAGE_DYNAMIC,
        dynamicMetadata: trimEmpty({ type, version, url, loopCount })
    }),
    map: ({ centerLatitude, centerLongitude, latitudeDelta, longitudeDelta, annotations, showInfoList } = {}) => ({
        messageType: AI_RICH_SUBMESSAGE_MAP,
        mapMetadata: trimEmpty({ centerLatitude, centerLongitude, latitudeDelta, longitudeDelta, annotations, showInfoList })
    }),
    latex: ({ text, expressions } = {}) => {
        const list = Array.isArray(expressions) ? expressions : []
        if ((typeof text !== 'string' || text === '') && list.length === 0) {
            throw new TypeError('latex requires text or a non-empty expressions array')
        }
        return {
            messageType: AI_RICH_SUBMESSAGE_LATEX,
            latexMetadata: trimEmpty({ text, expressions: list.length ? list : undefined })
        }
    }
})

export const AI_RICH_SUBMESSAGE_KINDS = Object.freeze(Object.keys(AI_RICH_SUBMESSAGE_FACTORIES))

export const aiRichSubmessage = (kind, payload = {}) => {
    const factory = AI_RICH_SUBMESSAGE_FACTORIES[kind]

    if (!factory) {
        throw new TypeError('unknown AIRich submessage kind "' + kind + '"; expected one of ' + AI_RICH_SUBMESSAGE_KINDS.join(', '))
    }

    return factory(payload)
}

export const aiRichText = (text) => aiRichSubmessage('text', text)

export const aiRichInlineImage = (image) => aiRichSubmessage('inline_image', image)

export const aiRichTable = (table) => aiRichSubmessage('table', table)

export const aiRichContentItems = (content) => aiRichSubmessage('content_items', content)

export const aiRichGridImage = (image) => aiRichSubmessage('grid_image', image)

export const aiRichCode = (code) => aiRichSubmessage('code', code)

export const aiRichDynamic = (dynamic) => aiRichSubmessage('dynamic', dynamic)

export const aiRichMap = (map) => aiRichSubmessage('map', map)

export const aiRichLatex = (latex) => aiRichSubmessage('latex', latex)

export const AIRichMessage = {
    SUBMESSAGE_KINDS: AI_RICH_SUBMESSAGE_KINDS,
    text: aiRichText,
    inlineImage: aiRichInlineImage,
    table: aiRichTable,
    contentItems: aiRichContentItems,
    gridImage: aiRichGridImage,
    code: aiRichCode,
    dynamic: aiRichDynamic,
    map: aiRichMap,
    latex: aiRichLatex,
    submessage: aiRichSubmessage,
    textSection: (text) => AIRich.newLayout('Single', {
        __typename: AIRICH_TYPENAME,
        messageText: String(text)
    }),
    nativeFlowSection: (name, params, { uuid, initialResponse = '', versioningId = '' } = {}) =>
        bloksSection(name, params, { uuid, initialResponse, versioningId })
}

export const sendAIRichMessage = async (
    sock,
    jid,
    { sections = [], text, nativeFlow, submessages = [], forwardWrapper, ...options } = {}
) => {
    if (!sock) {
        throw new TypeError('sendAIRichMessage requires a socket as the first argument')
    }
    if (!jid) {
        throw new TypeError('sendAIRichMessage requires a target jid')
    }

    const rich = new AIRich(sock)
    let sectionCount = 0

    if (text !== undefined && text !== null && String(text) !== '') {
        rich.addSection(AIRichMessage.textSection(text))
        sectionCount += 1
    }
    for (const section of sections) {
        rich.addSection(section)
        sectionCount += 1
    }
    if (nativeFlow !== undefined) {
        if (!nativeFlow || typeof nativeFlow !== 'object') {
            throw new TypeError('sendAIRichMessage nativeFlow must be { name, params }')
        }
        rich.addSection(AIRichMessage.nativeFlowSection(nativeFlow.name, nativeFlow.params ?? {}))
        sectionCount += 1
    }
    for (const submessage of submessages) {
        rich.addSubmessage(submessage)
    }
    if (sectionCount === 0 && !submessages.length) {
        throw new TypeError('sendAIRichMessage needs at least one section, text, nativeFlow, or submessage')
    }

    return rich.send(jid, { ...(forwardWrapper === undefined ? {} : { forwardWrapper }), ...options })
}

export const sendBloksWidget = async (sock, jid, { type, data, uuid, fallback = '', body, contextInfo, messageId, additionalNodes = [], ...options } = {}) => {
    if (!sock) {
        throw new TypeError('sendBloksWidget requires a socket as the first argument')
    }
    if (!jid) {
        throw new TypeError('sendBloksWidget requires a target jid')
    }

    const widget = bloksWidget({ type, data, uuid, fallback })
    const text = body === undefined ? widget.fallback : String(body)

    const msg = generateWAMessageFromContent(
        jid,
        {
            interactiveMessage: {
                bloksWidget: widget,
                ...(text ? { body: { text } } : {}),
                ...(contextInfo ? { contextInfo } : {})
            }
        },
        { messageId, ...options }
    )

    const bizNode = getBizNodeForMessage(msg.message, { logger: sock.logger })

    await sock.relayMessage(msg.key.remoteJid, msg.message, {
        messageId: msg.key.id,
        additionalNodes: [
            bizNode,
            ...additionalNodes
        ],
        ...options
    })

    return msg
}

export const decodeBloksWidget = (msg) => {
    const message = msg?.message ?? msg
    const interactive =
        message?.interactiveMessage ??
        message?.viewOnceMessage?.message?.interactiveMessage ??
        message?.viewOnceMessageV2?.message?.interactiveMessage

    const widget = interactive?.bloksWidget
    if (!widget) {
        return null
    }

    let params = null
    try {
        params = widget.data ? JSON.parse(widget.data) : null
    }
    catch {
        params = null
    }

    return {
        type: widget.type ?? '',
        uuid: widget.uuid ?? '',
        fallback: widget.fallback ?? '',
        data: widget.data ?? '',
        params
    }
}

export const collectTypenames = (root, { limit = 20000 } = {}) => {
    const found = new Set()
    const stack = [root]
    let seen = 0

    while (stack.length && seen < limit) {
        const node = stack.pop()
        seen++
        if (Array.isArray(node)) {
            for (const entry of node) {
                if (entry && typeof entry === 'object') {
                    stack.push(entry)
                }
            }
            continue
        }
        if (!node || typeof node !== 'object') {
            continue
        }
        if (typeof node.__typename === 'string' && node.__typename) {
            found.add(node.__typename)
        }
        for (const value of Object.values(node)) {
            if (value && typeof value === 'object') {
                stack.push(value)
            }
        }
    }

    return [...found].sort()
}

export const decodeAIRich = (msg) => {
    const message = msg?.message ?? msg
    const rich =
        message?.botForwardedMessage?.message?.richResponseMessage ??
        message?.botForwardedMessage?.richResponseMessage ??
        message?.richResponseMessage

    if (!rich) {
        return null
    }

    let unified = null
    const data = rich.unifiedResponse?.data
    if (data) {
        try {
            unified = JSON.parse(Buffer.from(data, 'base64').toString('utf-8'))
        }
        catch {
            unified = null
        }
    }

    const sections = Array.isArray(unified?.sections) ? unified.sections : []
    const footerSections = Array.isArray(unified?.footer_sections) ? unified.footer_sections : []
    const embeddedScreens = Array.isArray(unified?.embedded_screens) ? unified.embedded_screens : []

    const readPrimitives = (section) => {
        const view = section?.view_model
        if (Array.isArray(view?.primitives)) return view.primitives
        if (view?.primitive) return [view.primitive]
        return []
    }

    return {
        responseId: unified?.response_id,
        layouts: sections.map(section => String(section?.view_model?.__typename ?? '').replace(/^GenAI(.*)LayoutViewModel$/, '$1')),
        typenames: [...new Set(sections.flatMap(section => readPrimitives(section).map(primitive => primitive?.__typename).filter(Boolean)))],
        footerTypenames: [...new Set(footerSections.flatMap(section => readPrimitives(section).map(primitive => primitive?.__typename).filter(Boolean)))],
        allTypenames: collectTypenames(unified),
        sections,
        footerSections,
        embeddedScreens,
        embeddedTabs: embeddedScreens.flatMap(readEmbeddedTabs),
        embeddedSections: embeddedScreens.flatMap(readEmbeddedSections),
        submessages: rich.submessages ?? [],
        unified
    }
}

const A2UI_TEXT_KEYS = Object.freeze(['text', 'label', 'title'])

const readPrimitiveText = (primitive) => {
    if (!primitive || typeof primitive !== 'object') {
        return ''
    }
    if (typeof primitive.text === 'string') {
        return primitive.text
    }
    if (typeof primitive.title === 'string') {
        return primitive.title
    }
    return ''
}

const readA2UIText = (components) => components
    .filter(component => component?.component === 'Text' || component?.component === 'Heading')
    .map(component => A2UI_TEXT_KEYS.map(key => component[key]).find(value => typeof value === 'string') ?? '')
    .filter(Boolean)

const parseBloksParams = (data) => {
    if (!data || typeof data !== 'string') {
        return null
    }
    try {
        return JSON.parse(data)
    }
    catch {
        return null
    }
}

export const readRichMessage = (msg) => {
    const raw = msg?.message ?? msg
    if (!raw || typeof raw !== 'object') {
        return null
    }

    const content = extractMessageContent(raw) ?? raw
    const rich = decodeAIRich(raw)
    const widget = decodeBloksWidget(raw)
    const interactive =
        content?.interactiveMessage ??
        raw?.interactiveMessage ??
        raw?.viewOnceMessage?.message?.interactiveMessage ??
        raw?.viewOnceMessageV2?.message?.interactiveMessage

    if (!rich && !widget && !interactive) {
        return null
    }

    const buttons = (interactive?.nativeFlowMessage?.buttons ?? []).map(button => {
        let params = null
        try {
            params = button?.buttonParamsJson ? JSON.parse(button.buttonParamsJson) : null
        }
        catch {
            params = null
        }
        return { name: button?.name ?? '', params }
    })

    const isA2UIWidget = widget?.type === BLOKS_A2UI_TYPE

    const sectionPrimitives = sections => sections.flatMap(section => {
        const view = section?.view_model
        if (Array.isArray(view?.primitives)) return view.primitives
        return view?.primitive ? [view.primitive] : []
    })

    const primitives = sectionPrimitives(rich?.sections ?? [])
    const embeddedPrimitives = sectionPrimitives(rich?.embeddedSections ?? [])

    const richBloks = primitives.find(primitive => primitive?.__typename === 'FOABloksPrimitive' && primitive?.type === BLOKS_A2UI_TYPE)
    const a2uiParams = isA2UIWidget ? widget.params : parseBloksParams(richBloks?.data)
    const surface = a2uiParams?.createSurface
    const a2uiComponents = Array.isArray(surface?.components) ? surface.components : []
    const a2uiElement = !surface && a2uiParams && typeof a2uiParams === 'object' ? a2uiParams : undefined
    const isA2UI = isA2UIWidget || !!richBloks

    const a2uiTextLines = readA2UIText(a2uiComponents)
    const bodyText = interactive?.body?.text ?? ''
    const widgetFallback = widget?.fallback ?? ''
    const bodyDuplicatesWidget = bodyText !== '' && bodyText === widgetFallback

    const lines = [
        ...primitives.filter(primitive => primitive !== richBloks).map(readPrimitiveText),
        ...a2uiTextLines,
        bodyDuplicatesWidget && a2uiTextLines.length ? '' : bodyText,
        interactive?.footer?.text ?? ''
    ].filter(Boolean)

    const kind = isA2UI ? 'a2ui' : widget ? 'bloks' : rich ? 'airich' : 'interactive'

    return trimEmpty({
        kind,
        text: lines.join('\n'),
        title: raw?.messageContextInfo?.botMetadata?.messageDisclaimerText || interactive?.header?.title || '',
        buttons,
        html: [...primitives, ...embeddedPrimitives].filter(p => typeof p?.payload === 'string').map(p => p.payload),
        typenames: rich?.typenames ?? [],
        sections: rich?.sections ?? [],
        footerSections: rich?.footerSections ?? [],
        embeddedScreens: rich?.embeddedScreens ?? [],
        embeddedTabs: rich?.embeddedTabs ?? [],
        submessages: rich?.submessages ?? [],
        responseId: rich?.responseId,
        a2ui: isA2UI
            ? trimEmpty({
                surfaceId: surface?.surfaceId,
                root: surface?.root,
                catalogId: surface?.catalogId,
                version: a2uiParams?.version,
                type: a2uiParams?.type,
                components: a2uiComponents.length ? a2uiComponents : undefined,
                element: a2uiElement
            })
            : undefined,
        bloks: widget ? { type: widget.type, uuid: widget.uuid, fallback: widget.fallback, params: widget.params } : undefined
    })
}
