/* Elaina Baileys maintained distribution. Upstream notices and license are preserved in LICENSE and NOTICE.md. */
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { decodeArgoWireTypeStore } from '../src/protocol/argo.js'

const collectWireSymbols = (wireType, sink) => {
    if (!wireType || typeof wireType !== 'object') return
    if (wireType.type === 'BLOCK' && typeof wireType.key === 'string') {
        sink.add(wireType.key)
        collectWireSymbols(wireType.of, sink)
        return
    }
    if (wireType.type === 'NULLABLE' || wireType.type === 'ARRAY') {
        collectWireSymbols(wireType.of, sink)
        return
    }
    if (wireType.type === 'RECORD' && Array.isArray(wireType.fields)) {
        for (const field of wireType.fields) {
            if (typeof field?.name === 'string') sink.add(field.name)
            collectWireSymbols(field?.of, sink)
        }
    }
}

const strict = process.argv.includes('--strict')
const positional = process.argv.slice(2).filter(argument => argument !== '--strict')
const target = positional[0] ?? process.env.WA_ARGO_FILE

if (!target) {
    console.error('pakai: node script/verifyargo.js <folder-apk|argo> [--strict]')
    process.exit(1)
}

const candidates = [resolve(target), join(resolve(target), 'assets', 'whatsapp-android-mex_argo_wire_types.argo')]
const argoPath = candidates.find(candidate => existsSync(candidate) && candidate.endsWith('.argo'))

if (!argoPath) {
    console.error(`argo wire type store tidak ditemukan di ${target}`)
    process.exit(1)
}

const argoBuffer = readFileSync(argoPath)
const argoText = argoBuffer.toString('latin1')
const mex = readFileSync(new URL('../src/Types/Mex.js', import.meta.url), 'utf8')

const paths = [...new Set([...mex.matchAll(/XWAPaths\["[^"]+"\] = "([^"]+)"/g)].map(match => match[1]))].sort()
const queryIds = [...mex.matchAll(/QueryIds\["([A-Z_0-9]+)"\] = "(\d+)"/g)].map(match => ({ name: match[1], id: match[2] }))

let decodedStore = null
let decodeError = null
const wireSymbols = new Set()
try {
    decodedStore = decodeArgoWireTypeStore(argoBuffer)
    for (const [name, wireType] of decodedStore) {
        wireSymbols.add(name)
        collectWireSymbols(wireType, wireSymbols)
    }
}
catch (error) {
    decodeError = error?.message || String(error)
}

const structuredTokens = [...wireSymbols].filter(symbol => /^xwa2_[a-z0-9_]+$/.test(symbol)).sort()
const fallbackTokens = [...new Set(argoText.match(/xwa2_[a-z0-9_]+/g) ?? [])].sort()
const tokens = decodedStore ? structuredTokens : fallbackTokens
const missingPaths = decodedStore
    ? paths.filter(path => !wireSymbols.has(path))
    : paths.filter(path => !argoText.includes(path))

console.log(`argo: ${argoPath}`)
if (decodedStore) {
    console.log(`argo store terdekode: ${decodedStore.size} skema, ${wireSymbols.size} simbol`)
}
else {
    console.log(`argo store fallback latin1: ${decodeError}`)
}
console.log(`token xwa2_*: ${tokens.length}`)
console.log(`XWAPaths diperiksa: ${paths.length}`)
console.log(`XWAPaths tidak ada di argo: ${missingPaths.length}`)
for (const path of missingPaths) {
    console.log(`  - ${path}`)
}

const persistPath = [
    join(dirname(argoPath), 'whatsapp-android-mex_client_persist_ids.json'),
    join(dirname(argoPath), 'whatsapp-android-facebook-schema_client_persist_ids.json')
].find(candidate => existsSync(candidate))
if (persistPath) {
    const persist = readFileSync(persistPath, 'utf8')
    const known = new Set(queryIds.map(entry => entry.id))
    const entries = [...persist.matchAll(/"operation_name":\s*"([^"]+)"[\s\S]*?"doc_id":\s*(\d+)/g)]
        .map(match => ({ operation_name: match[1], doc_id: match[2] }))
    const matched = entries.filter(entry => known.has(entry.doc_id))
    console.log(`doc_id APK: ${entries.length}, sudah ada di QueryIds: ${matched.length}`)
    for (const entry of entries) {
        if (!known.has(entry.doc_id)) {
            console.log(`  - ${entry.operation_name} ${entry.doc_id}`)
        }
    }
}

if (strict && (!tokens.length || (!decodedStore && !fallbackTokens.length))) {
    process.exit(1)
}
