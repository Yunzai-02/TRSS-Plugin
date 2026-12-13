import hljs from '@highlightjs/cdn-assets/highlight.min.js'
import MarkdownIt from 'markdown-it'

function highlight(code, language) {
	return language && hljs.getLanguage(language)
		? hljs.highlight(code, { language }).value
		: hljs.highlightAuto(code).value
}

export const markdown = new MarkdownIt({ highlight })
markdown.renderer.rules.code_block = (tokens, index) =>
	`<pre><code>${highlight(tokens[index].content)}</code></pre>\n`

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
		return `<tr><td class="hljs-ln-numbers">${start + index}</td><td class="hljs-ln-code">${content}</td></tr>`
	})
	return `<table class="hljs-ln"><tbody>${rows.join('')}</tbody></table>`
}
