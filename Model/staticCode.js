import hljs from '@highlightjs/cdn-assets/highlight.min.js'
import MarkdownIt from 'markdown-it'

function highlight(code, language) {
	return language && hljs.getLanguage(language)
		? hljs.highlight(code, { language }).value
		: hljs.highlightAuto(code).value
}

function escapeHtml(str = '') {
	return String(str).replace(/[&<>"']/g, (ch) => ({
		'&': '&amp;',
		'<': '&lt;',
		'>': '&gt;',
		'"': '&quot;',
		"'": '&#39;'
	}[ch]))
}

export function formatBytes(bytes = 0) {
	if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
	const units = ['B', 'KB', 'MB', 'GB']
	const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
	const val = bytes / 1024 ** idx
	return `${idx === 0 ? val : val.toFixed(val >= 10 ? 1 : 2)} ${units[idx]}`
}

export const markdown = new MarkdownIt({
	html: true,
	linkify: true,
	typographer: true,
	highlight
})

function renderCodeCard(code, rawLang = '', badgeLabel = 'CODE') {
	const highlighted = highlight(code, rawLang.toLowerCase())
	const safeLang = escapeHtml(badgeLabel.toUpperCase())
	const lineCount = code ? code.split('\n').length : 1
	return `<div class="md-code-card"><div class="md-code-bar"><div class="md-code-dots"><span></span><span></span><span></span></div><div class="md-code-meta"><span class="md-code-lines">${lineCount}L</span><span class="md-code-lang">${safeLang}</span></div></div><pre><code class="hljs">${highlighted}</code></pre></div>\n`
}

markdown.renderer.rules.fence = (tokens, index) => {
	const token = tokens[index]
	const rawLang = (token.info || '').trim().split(/\s+/)[0] || ''
	return renderCodeCard(token.content.replace(/\n$/, ''), rawLang, rawLang || 'CODE')
}

markdown.renderer.rules.code_block = (tokens, index) =>
	renderCodeCard(tokens[index].content.replace(/\n$/, ''), '', 'TEXT')

const ALERT_TYPES = {
	NOTE: { label: 'NOTE · 提示', cls: 'note' },
	TIP: { label: 'TIP · 技巧', cls: 'tip' },
	IMPORTANT: { label: 'IMPORTANT · 重要', cls: 'important' },
	WARNING: { label: 'WARNING · 警告', cls: 'warning' },
	CAUTION: { label: 'CAUTION · 注意', cls: 'caution' }
}

export function renderMarkdown(src = '') {
	let html = markdown.render(src)
	// Strip executable tags & inline event handlers while keeping safe layout HTML (<div align="center">, <picture>, <details>, etc.)
	html = html
		.replace(/<(script|iframe|object|embed|link|meta|base)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
		.replace(/<(script|iframe|object|embed|link|meta|base)\b[^>]*\/?>/gi, '')
		.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
	// Upgrade GitHub-style alert blockquotes: > [!NOTE] ...
	html = html.replace(
		/<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:<br\s*\/?>|\n|\s*)([\s\S]*?)<\/blockquote>/gi,
		(_, type, rest) => {
			const meta = ALERT_TYPES[type.toUpperCase()] || ALERT_TYPES.NOTE
			const body = rest.trim().startsWith('</p>') ? rest.trim().slice(4) : `<p>${rest}`
			return `<blockquote class="md-alert md-alert-${meta.cls}"><div class="md-alert-header">${meta.label}</div>${body}</blockquote>`
		}
	)
	// Upgrade GFM task list items: - [x] / - [ ]
	html = html.replace(
		/<li>(\s*<p>)?\s*\[([ xX])\]\s+/g,
		(_, pTag = '', mark) => {
			const checked = mark.toLowerCase() === 'x'
			return `<li class="md-task-item">${pTag || ''}<span class="md-task-box${checked ? ' is-checked' : ''}">${checked ? '✓' : ''}</span>`
		}
	)
	return html
}

export function renderSource(code, language, start) {
	const html = highlight(code, language)
	// Keep multiline tokens styled across separate table cells.
	const spans = []
	const rows = html.split('\n').map((line, index) => {
		const prefix = spans.join('')
		for (const [tag] of line.matchAll(/<span\b[^>]*>|<\/span>/g)) {
			if (tag === '</span>') spans.pop()
			else spans.push(tag)
		}
		const content = prefix + line + '</span>'.repeat(spans.length)
		return `<tr><td class="hljs-ln-numbers">${start + index}</td><td class="hljs-ln-code">${content || ' '}</td></tr>`
	})
	return `<table class="hljs-ln"><tbody>${rows.join('')}</tbody></table>`
}
