import fs from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import File from '../Model/file.js'
import { getBackground } from '../Model/config.js'
import puppeteer from '../../../lib/puppeteer/puppeteer.js'
import { renderMarkdown, formatBytes } from '../Model/staticCode.js'

const htmlDir = `${process.cwd()}/plugins/TRSS-Plugin/Resources/Markdown/`
const tplFile = `${htmlDir}Markdown.html`

function resolveRelativeAssets(html, baseDirOrUrl, isUrl) {
	return html.replace(/\b(src|srcset)=(["'])([^"']+)\2/gi, (full, attr, quote, val) => {
		const trimmed = val.trim()
		if (/^(https?:|data:|file:|\/\/|#)/i.test(trimmed) || /^[a-zA-Z]:[\\/]/.test(trimmed)) return full
		try {
			if (isUrl) {
				const resolved = new URL(trimmed, baseDirOrUrl).href
				return `${attr}=${quote}${resolved}${quote}`
			}
			const absPath = path.resolve(baseDirOrUrl, trimmed.split(/[?#]/)[0])
			return `${attr}=${quote}${pathToFileURL(absPath).href}${quote}`
		} catch {
			return full
		}
	})
}

export class Markdown extends plugin {
	constructor() {
		super({
			name: 'Markdown',
			dsc: 'Markdown',
			event: 'message',
			priority: 0,
			rule: [
				{
					reg: '^md.+',
					fnc: 'Markdown'
				}
			]
		})
	}

	async Markdown(e) {
		if (!this.e.isMaster) return false
		const msg = this.e.msg.replace('md', '').trim()
		logger.mark(`[Markdown] 查看：${logger.blue(msg)}`)

		const isUrl = /^https?:\/\//.test(msg)
		let mdFile = msg
		if (isUrl) {
			mdFile = `${process.cwd()}/data/cache.md`
			const ret = await Bot.download(msg, mdFile)
			if (!ret) {
				await this.reply('文件下载错误', true)
				return false
			}
		}

		mdFile = await new File(this).choose(mdFile)
		if (!mdFile) {
			await this.reply('文件不存在', true)
			return false
		}

		const [rawMd, background] = await Promise.all([fs.readFile(mdFile, 'utf-8'), getBackground()])
		const baseLoc = isUrl ? msg : path.dirname(path.resolve(mdFile))
		const Markdown = resolveRelativeAssets(renderMarkdown(rawMd), baseLoc, isUrl)
		const fileName = isUrl
			? (() => {
					try {
						return path.basename(new URL(msg).pathname) || 'REMOTE.md'
					} catch {
						return 'REMOTE.md'
					}
				})()
			: path.basename(mdFile)
		const displayPath = isUrl ? msg : path.relative(process.cwd(), mdFile).replace(/\\/g, '/')
		const charCount = rawMd.replace(/\s+/g, '').length
		const lineCount = rawMd.split(/\r?\n/).length
		const readMins = Math.max(1, Math.ceil(charCount / 420))
		const fileSize = formatBytes(Buffer.byteLength(rawMd, 'utf-8'))
		const now = new Date()

		const img = await puppeteer.screenshot('Markdown', {
			tplFile,
			htmlDir,
			Markdown,
			fileName,
			displayPath,
			charCount,
			lineCount,
			readMins,
			fileSize,
			date: now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }),
			currentTime: now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Shanghai', hour12: false }),
			background,
			pageGotoParams: {
				waitUntil: 'networkidle2'
			}
		})

		await this.reply(img, true)
	}
}
