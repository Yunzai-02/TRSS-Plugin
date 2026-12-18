import os from 'node:os'
import puppeteer from '../../../lib/puppeteer/puppeteer.js'
import { getBackground } from '../Model/config.js'
import hljs from '@highlightjs/cdn-assets/highlight.min.js'
import { AnsiUp } from 'ansi_up'
const ansi_up = new AnsiUp()

const htmlDir = `${process.cwd()}/plugins/TRSS-Plugin/Resources/Code/`
const tplFile = `${htmlDir}Code.html`

let prompt = (cmd) => [`echo "[$USER@$HOSTNAME $PWD]$([ "$UID" = 0 ]&&echo "#"||echo "$") ";${cmd}`]
let inspectCmd = (cmd, data) => (data.includes('\n') ? data.replace(/ ?\n/, ` ${cmd}\n`) : `${data} ${cmd}`)
let langCmd = 'sh'

if (process.platform == 'win32') {
	prompt = (cmd) => [
		`powershell -EncodedCommand ${Buffer.from(`$ProgressPreference="SilentlyContinue";[Console]::OutputEncoding=[System.Text.Encoding]::UTF8;prompt;${cmd}`, 'utf-16le').toString('base64')}`
	]
	inspectCmd = (cmd, data) =>
		data.includes('\n') ? data.replace(/\r\n/g, '\n').replace(/ ?\n/, ` ${cmd}\n`) : `${data} ${cmd}`
	hljs.registerLanguage('powershell', (await import('@highlightjs/cdn-assets/es/languages/powershell.min.js')).default)
	langCmd = 'powershell'
} else if (process.env.SHELL?.endsWith('/bash'))
	prompt = (cmd) => [`"$0" -ic 'echo "\${PS1@P}"';${cmd}`, { shell: process.env.SHELL }]

let hostLabel = os.hostname()
try {
	hostLabel = `${os.userInfo().username}@${os.hostname()}`
} catch {}

async function codeTemplate(extra = {}) {
	const now = new Date()
	return {
		tplFile,
		htmlDir,
		background: await getBackground(),
		currentTime: now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Shanghai', hour12: false }),
		currentDate: now.toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }),
		hostLabel,
		runtimeEnv: `${process.platform}/${process.arch} · Node ${process.version}`,
		...extra
	}
}

export class RemoteCommand extends plugin {
	constructor() {
		super({
			name: '远程命令',
			dsc: '远程命令',
			event: 'message',
			priority: -Infinity,
			rule: [
				{
					reg: '^rjp.+',
					fnc: 'JSPic'
				},
				{
					reg: '^rj.+',
					fnc: 'JS'
				},
				{
					reg: '^rcp.+',
					fnc: 'ShellPic'
				},
				{
					reg: '^rc.+',
					fnc: 'Shell'
				},
				{
					reg: '^dm.+',
					fnc: 'DirectMsg'
				},
				{
					reg: '^mm.+',
					fnc: 'MultiMsg'
				},
				{
					reg: '^fm.+',
					fnc: 'ForwardMsg'
				}
			]
		})
	}

	async evalSync(cmd, func, isValue, isAsync) {
		const ret = {}
		try {
			ret.raw = await eval(isValue ? `(${cmd})` : cmd)
			if (func) ret.stdout = func(ret.raw)
		} catch (err) {
			if (!isAsync && /SyntaxError: (await|Illegal return|Unexpected)/.test(err))
				return this.evalSync(
					`(async function() {\n${isValue && !String(err).includes('SyntaxError: Unexpected') ? `return (${cmd})` : cmd}\n}).apply(this)`,
					func,
					false,
					true
				)
			ret.error = err
		}
		return ret
	}

	async JS() {
		if (!this.e.isMaster) return false
		const cmd = this.e.msg.replace(/rjp?/, '').trim()

		logger.mark(`[远程命令] 执行Js：${logger.blue(cmd)}`)
		const ret = await this.evalSync(cmd, (data) => Bot.String(data))
		logger.mark(`[远程命令]\n${ret.stdout}\n${logger.red(ret.error?.stack)}`)

		if (!ret.stdout && !ret.error) return this.reply('命令执行完成，没有返回值', true)
		if (ret.stdout) await this.reply(ret.stdout, true)
		if (ret.error) await this.reply(`错误：\n${ret.error.stack}`, true)
	}

	async JSPic() {
		if (!this.e.isMaster) return false
		const cmd = this.e.msg.replace('rjp', '').trim()

		logger.mark(`[远程命令] 执行Js：${logger.blue(cmd)}`)
		const startAt = Date.now()
		const ret = await this.evalSync(cmd, (data) => Bot.Loging(data))
		const duration = `${Date.now() - startAt}ms`
		logger.mark(`[远程命令]\n${ret.stdout}\n${logger.red(ret.error?.stack)}`)

		if (!ret.stdout && !ret.error) return this.reply('命令执行完成，没有返回值', true)

		let Code = []
		if (ret.stdout) Code.push(ret.stdout)
		if (ret.error) Code.push(`错误：\n${Bot.Loging(ret.error)}`)

		const rawJoined = Code.join('\n\n')
		const lineCount = rawJoined.split('\n').length
		Code = await ansi_up.ansi_to_html(rawJoined)
		const cmdHtml = hljs.getLanguage('javascript')
			? hljs.highlight(cmd, { language: 'javascript' }).value
			: hljs.highlightAuto(cmd).value
		const img = await puppeteer.screenshots('Code', await codeTemplate({
			mode: 'js',
			modeTitle: 'JavaScript 运行时评估',
			modeEyebrow: 'TRSS · V8 RUNTIME ENGINE',
			modeBadge: 'JS · V8',
			promptSymbol: '❯',
			duration,
			hasError: Boolean(ret.error),
			lineCount,
			cmdHtml,
			Code,
			multiPageHeight: 20000,
			cmd
		}))
		return this.reply(img, true)
	}

	async Shell() {
		if (!this.e.isMaster) return false
		const cmd = this.e.msg.replace(/rcp?/, '').trim()
		const ret = await Bot.exec(...prompt(cmd))

		if (!ret.stdout && !ret.stderr && !ret.error) return this.reply('命令执行完成，没有返回值', true)
		if (ret.stdout) await this.reply(inspectCmd(cmd, ret.stdout), true)
		if (ret.error) return this.reply(`远程命令错误：${ret.error.stack}`, true)
		if (ret.stderr) await this.reply(`标准错误输出：\n${ret.stderr}`, true)
	}

	async ShellPic() {
		if (!this.e.isMaster) return false
		const cmd = this.e.msg.replace('rcp', '').trim()
		const startAt = Date.now()
		const ret = await Bot.exec(...prompt(cmd))
		const duration = `${Date.now() - startAt}ms`

		if (!ret.stdout && !ret.stderr && !ret.error) return this.reply('命令执行完成，没有返回值', true)

		let Code = []
		if (ret.stdout) Code.push(ret.stdout)
		if (ret.error) Code.push(`远程命令错误：\n${Bot.Loging(ret.error)}`)
		else if (ret.stderr) Code.push(`标准错误输出：\n${ret.stderr}`)

		const rawJoined = Code.join('\n\n')
		const lineCount = rawJoined.split('\n').length
		const cmdHtml = hljs.highlight(cmd, { language: langCmd }).value
		Code = await ansi_up.ansi_to_html(rawJoined)
		Code = inspectCmd(cmdHtml, Code)
		const img = await puppeteer.screenshot('Code', await codeTemplate({
			mode: 'shell',
			modeTitle: '远程终端命令输出',
			modeEyebrow: 'TRSS · REMOTE SHELL CONSOLE',
			modeBadge: langCmd.toUpperCase(),
			promptSymbol: process.platform === 'win32' ? 'PS>' : '$',
			duration,
			hasError: Boolean(ret.error),
			lineCount,
			cmdHtml,
			Code,
			cmd
		}))
		return this.reply(img, true)
	}

	async CatchReply(msg) {
		const rets = [],
			echo = /^[dmf]mp/.test(this.e.msg)
		let Code = []
		let hasError = false
		const startAt = Date.now()
		try {
			for (const i of msg) {
				const ret = await this.reply(i)
				rets.push(ret)

				if (echo) Code.push(`发送：${Bot.Loging(i)}\n返回：${Bot.Loging(ret)}`)
				else if (ret?.error && (Array.isArray(ret.error) ? ret.error.length : true)) {
					hasError = true
					Code.push(`发送：${Bot.Loging(i)}\n错误：${Bot.Loging(ret.error)}`)
				}
			}
		} catch (err) {
			hasError = true
			Code.push(`发送：${Bot.Loging(msg)}\n错误：${Bot.Loging(err)}`)
		}

		if (Code.length) {
			const duration = `${Date.now() - startAt}ms`
			const rawJoined = Code.join('\n\n')
			const lineCount = rawJoined.split('\n').length
			Code = await ansi_up.ansi_to_html(rawJoined)
			const img = await puppeteer.screenshot('Code', await codeTemplate({
				mode: 'dispatch',
				modeTitle: '消息投递遥测回显',
				modeEyebrow: 'TRSS · MESSAGE DISPATCH TELEMETRY',
				modeBadge: 'DISPATCH',
				promptSymbol: '⚡',
				duration,
				hasError,
				lineCount,
				Code
			}))
			this.reply(img, true)
		}
		return rets
	}

	async DirectMsg() {
		if (!this.e.isMaster) return false
		const ret = await this.evalSync(this.e.msg.replace(/^dmp?/, ''), false, true)
		if (ret.error) return this.reply(`错误：\n${ret.error.stack}`, true)
		const m = []
		for (const i of Array.isArray(ret.raw) ? ret.raw : [ret.raw])
			if (typeof i != 'object' || i.type) m.push(i)
			else m.push(segment.raw(i))
		return this.CatchReply([m])
	}

	async MultiMsg() {
		if (!this.e.isMaster) return false
		const ret = await this.evalSync(this.e.msg.replace(/^mmp?/, ''), false, true)
		if (ret.error) return this.reply(`错误：\n${ret.error.stack}`, true)
		const m = []
		for (const i of Array.isArray(ret.raw) ? ret.raw : [ret.raw])
			if (typeof i != 'object' || i.type) m.push(i)
			else m.push(segment.raw(i))
		return this.CatchReply(m)
	}

	async ForwardMsg() {
		if (!this.e.isMaster) return false
		const ret = await this.evalSync(this.e.msg.replace(/^fmp?/, ''), false, true)
		if (ret.error) return this.reply(`错误：\n${ret.error.stack}`, true)
		const m = []
		for (const a of Array.isArray(ret.raw) ? ret.raw : [ret.raw]) {
			const n = []
			for (const i of Array.isArray(a) ? a : [a])
				if (typeof i != 'object' || i.type) n.push(i)
				else n.push(segment.raw(i))
			m.push(n)
		}
		return this.CatchReply([await Bot.makeForwardArray(m)])
	}
}
