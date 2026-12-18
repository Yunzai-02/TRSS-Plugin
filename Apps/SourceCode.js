import fs from 'node:fs/promises'
import File from '../Model/file.js'
import { getBackground } from '../Model/config.js'
import { renderSource, formatBytes } from '../Model/staticCode.js'
import path from 'path'
import puppeteer from '../../../lib/puppeteer/puppeteer.js'

const htmlDir = `${process.cwd()}/plugins/TRSS-Plugin/Resources/SourceCode/`
const tplFile = `${htmlDir}SourceCode.html`

function resolveUrlName(rawUrl) {
	try {
		const pathname = new URL(rawUrl).pathname
		return path.basename(pathname) || 'remote-source'
	} catch {
		return 'remote-source'
	}
}

export class SourceCode extends plugin {
	constructor() {
		super({
			name: 'SourceCode',
			dsc: 'SourceCode',
			event: 'message',
			priority: -Infinity,
			rule: [
				{
					reg: '^sc(\\d+~\\d+)?.+',
					fnc: 'SourceCode'
				}
			]
		})
	}

	async SourceCode() {
		if (!this.e.isMaster) return false
		const msg = this.e.msg.replace(/sc(\d+~\d+)?/, '').trim()
		logger.mark(`[SourceCode] 查看：${logger.blue(msg)}`)

		const isUrl = /^https?:\/\//.test(msg)
		let scFile = msg
		if (isUrl) {
			scFile = `${process.cwd()}/data/cache.sc`
			const ret = await Bot.download(msg, scFile)
			if (!ret) {
				await this.reply('文件下载错误', true)
				return false
			}
		}

		scFile = await new File(this).choose(scFile)
		if (!scFile) {
			await this.reply('文件不存在', true)
			return false
		}
		const [rawContent, background] = await Promise.all([fs.readFile(scFile, 'utf-8'), getBackground()])
		const rawFile = rawContent.replace(/\r\n?/g, '\n').replace(/\n$/, '')
		const allLines = rawFile.split('\n')
		const totalLines = allLines.length
		let fData = rawFile
		const rows = this.e.msg.match(/sc(\d+~\d+)/)?.[1]?.split('~')
		if (rows) {
			fData = allLines.slice(rows[0] - 1, rows[1]).join('\n')
		}
		const shownLines = fData.split('\n').length
		const lnStart = Number(rows?.[0]) || 1
		const lnEnd = lnStart + shownLines - 1
		const fileName = isUrl ? resolveUrlName(msg) : path.basename(scFile)
		const displayPath = isUrl ? msg : path.relative(process.cwd(), scFile).replace(/\\/g, '/')
		const fileSuffix = path.extname(fileName).slice(1) || (!isUrl ? path.extname(scFile).slice(1) : '')
		const langLabel = (fileSuffix || 'AUTO').toUpperCase()
		const fileSize = formatBytes(Buffer.byteLength(rawFile, 'utf-8'))

		const img = await puppeteer.screenshots('SourceCode', {
			tplFile,
			htmlDir,
			SourceCode: renderSource(fData, fileSuffix, lnStart),
			fileSuffix,
			langLabel,
			fileName,
			displayPath,
			lnStart,
			lnEnd,
			totalLines,
			shownLines,
			isSliced: Boolean(rows),
			fileSize,
			currentTime: new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Shanghai', hour12: false }),
			background,
			multiPageHeight: 20000
		})

		await this.reply(img, true)
	}
}
