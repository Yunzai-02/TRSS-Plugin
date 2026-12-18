import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import YAML from 'yaml'
import _ from 'lodash'

const configFile = 'config/TRSS.yaml'
const DEFAULT_BACKDROP = 'https://t.alcy.cc/mp'
const config = {
	tips: '',
	backdrop: DEFAULT_BACKDROP
}

let configData
let rawText = ''

if (await Bot.fsStat(configFile))
	try {
		rawText = await fs.readFile(configFile, 'utf-8')
		configData = YAML.parse(rawText)
		if (configData && typeof configData === 'object') {
			_.merge(config, configData)
			if (!('backdrop' in configData) && configData.background) {
				config.backdrop = configData.background
			}
			delete config.background
		}
	} catch (err) {
		logger.error(`配置文件 读取失败：${logger.red(err)}`)
	}

config.tips = ['欢迎使用 TRSS Yunzai Plugin ! 作者：时雨🌌星空', '按 Ctrl+Q Y 保存退出', '参考：https://Yunzai.TRSS.me']

function stringifyConfig(cfg) {
	const doc = new YAML.Document(cfg)
	const backdropPair = doc.contents?.items?.find((item) => item?.key?.value === 'backdrop')
	if (backdropPair?.key) {
		backdropPair.key.commentBefore = ' 远程背景图片api，设置为false则一直使用默认背景'
		if (typeof backdropPair.value?.value === 'string') {
			backdropPair.value.type = 'QUOTE_SINGLE'
		}
	}
	return doc.toString()
}

const serialized = stringifyConfig(config)
if (serialized !== rawText)
	await fs.writeFile(configFile, serialized, 'utf-8')

function resolveConfiguredBackdrop() {
	const val = config.backdrop
	if (val === false || val === 'false') return ''
	if (typeof val === 'string' && val.trim()) return val.trim()
	const legacy = config.background
	if (legacy === false || legacy === 'false') return ''
	if (typeof legacy === 'string' && legacy.trim()) return legacy.trim()
	return ''
}

function detectImageMime(buf, headerType = '') {
	const clean = headerType.split(';')[0].trim().toLowerCase()
	if (clean.startsWith('image/')) return clean
	if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png'
	if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg'
	if (
		buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
		buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
	) return 'image/webp'
	if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'image/gif'
	if (buf[0] === 0x42 && buf[1] === 0x4d) return 'image/bmp'
	return ''
}

const escapeCssUrl = (url) => url.replace(/['"()\\]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)

export async function getBackground(timeoutMs = 5000) {
	const target = resolveConfiguredBackdrop()
	if (!target) return ''
	if (/^data:/i.test(target)) return target
	if (/^file:/i.test(target)) return escapeCssUrl(target)

	if (!/^https?:\/\//i.test(target)) {
		const absPath = path.resolve(process.cwd(), target)
		if (await Bot.fsStat(absPath)) return escapeCssUrl(pathToFileURL(absPath).href)
		logger.warn(`[TRSS-Plugin] 本地背景图不存在，使用默认背景：${logger.yellow(target)}`)
		return ''
	}

	const startAt = Date.now()
	try {
		const res = await fetch(target, {
			redirect: 'follow',
			signal: AbortSignal.timeout(timeoutMs),
			headers: {
				Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8'
			}
		})
		if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`.trim())

		const buf = Buffer.from(await res.arrayBuffer())
		if (!buf.byteLength) throw new Error('返回内容为空')

		const mime = detectImageMime(buf, res.headers.get('content-type') || '')
		if (!mime) throw new Error(`非图片响应 (${res.headers.get('content-type') || 'unknown'})`)

		const sizeKB = logger.cyan(`${(buf.byteLength / 1024).toFixed(2)}KB`)
		const elapsed = logger.green(`${Date.now() - startAt}ms`)
		logger.debug?.(`[TRSS-Plugin] 背景图片请求成功 ${sizeKB} ${elapsed}`)
		return `data:${mime};base64,${buf.toString('base64')}`
	} catch (err) {
		const reason = err?.name === 'TimeoutError' || err?.name === 'AbortError' ? '请求超时' : (err?.message || String(err))
		logger.warn(`[TRSS-Plugin] 背景图请求失败，使用默认背景，错误原因：${logger.red(reason)}`)
		return ''
	}
}

export default config
