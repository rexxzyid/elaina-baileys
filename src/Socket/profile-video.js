import { Boom } from '@hapi/boom'
import { getBinaryNodeChild, binaryNodeToString } from '../WABinary/generic-utils.js'
import { jidNormalizedUser, S_WHATSAPP_NET } from '../WABinary/jid-utils.js'

const pictureQuery = (jid, type, query) => ({
  tag: 'iq',
  attrs: {
    target: jid,
    to: S_WHATSAPP_NET,
    type: 'get',
    xmlns: 'w:profile:picture'
  },
  content: [{ tag: 'picture', attrs: { type, query } }]
})

const readPicture = (result, type) => {
  const child = getBinaryNodeChild(result, 'picture');
  if (!child) {
    return { type, found: false, raw: result?.attrs };
  }
  const meta = {};
  for (const [k, v] of Object.entries(child.attrs || {})) {
    if (k === 'url' || k === 'directpath' || k === 'directPath') {
      continue;
    }
    meta[k] = v;
  }
  return {
    type,
    found: true,
    url: child.attrs?.url || child.attrs?.directpath || child.attrs?.directPath,
    attrs: meta,
    hasChildren: Array.isArray(child.content) ? child.content.map(c => c.tag) : typeof child.content
  };
}

export const queryProfilePicture = async (sock, jid, type = 'image', timeoutMs = 8000) => {
  if (!sock?.query) {
    throw new Boom('socket does not expose query()', { statusCode: 400 })
  }
  const target = jidNormalizedUser(jid)
  const result = await sock.query(pictureQuery(target, type, 'url'), timeoutMs)
  return readPicture(result, type)
}

export const probeProfileVideo = async (sock, jid, timeoutMs = 8000) => {
  const target = jidNormalizedUser(jid)
  const attempts = []
  for (const type of ['image', 'video', 'animated', 'avatar']) {
    for (const query of ['url', 'id']) {
      try {
        const result = await sock.query(pictureQuery(target, type, query), timeoutMs)
        attempts.push({ type, query, ...readPicture(result, type) })
      } catch (err) {
        attempts.push({
          type,
          query,
          error: err?.message || String(err),
          raw: typeof err?.data?.response === 'string' ? err.data.response : undefined,
          xml: err?.data ? binaryNodeToString(err.data) : undefined
        })
      }
    }
  }
  return attempts
}
