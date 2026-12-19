/**
 * html-to-markdown.ts — Inline HTML-to-markdown converter.
 *
 * Regex-based extraction of main content from HTML pages. Covers:
 *   - Strip <script>, <style>, <head>, <nav>, <footer>, <aside> blocks
 *   - Extract main content from <main>, <article>, or <body>
 *   - Convert headings (h1-h6), links, bold, italic, code, blockquote, lists, hr
 *   - Collapse excessive whitespace
 *
 * Not a full HTML parser — handles the common case for readable web content.
 * For production use, prefer a real parser (cheerio, linkedom, etc.).
 */

/**
 * Strip HTML tags and decode common entities.
 */
function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&hellip;/g, "...");
}

/**
 * Remove block-level noise elements that typically don't contain main content.
 */
function removeNoiseBlocks(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<head[\s\S]*?<\/head>/gi, "")
    .replace(/<nav[\s\S]*?<\/nav>/gi, "")
    .replace(/<footer[\s\S]*?<\/footer>/gi, "")
    .replace(/<aside[\s\S]*?<\/aside>/gi, "")
    .replace(/<header[\s\S]*?<\/header>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
}

/**
 * Extract main content region: prefer <main>, <article>, <div role="main">,
 * then fall back to <body>.
 */
function extractMainContent(html: string): string {
  const mainMatch =
    html.match(/<main[\s\S]*?<\/main>/i) ??
    html.match(/<article[\s\S]*?<\/article>/i) ??
    html.match(/<div[^>]+role=["']main["'][^>]*>([\s\S]*?)<\/div>/i) ??
    html.match(/<body[\s\S]*?<\/body>/i);
  return mainMatch ? mainMatch[0] : html;
}

/**
 * Convert common HTML elements to Markdown.
 */
function htmlToMarkdownRules(html: string): string {
  return html
    // Headings
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_, c) => `\n# ${stripTags(c).trim()}\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_, c) => `\n## ${stripTags(c).trim()}\n`)
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_, c) => `\n### ${stripTags(c).trim()}\n`)
    .replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_, c) => `\n#### ${stripTags(c).trim()}\n`)
    .replace(/<h5[^>]*>([\s\S]*?)<\/h5>/gi, (_, c) => `\n##### ${stripTags(c).trim()}\n`)
    .replace(/<h6[^>]*>([\s\S]*?)<\/h6>/gi, (_, c) => `\n###### ${stripTags(c).trim()}\n`)
    // Links
    .replace(/<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_, href, text) => `[${stripTags(text).trim()}](${href})`)
    // Bold
    .replace(/<(?:strong|b)[^>]*>([\s\S]*?)<\/(?:strong|b)>/gi, (_, c) => `**${stripTags(c).trim()}**`)
    // Italic
    .replace(/<(?:em|i)[^>]*>([\s\S]*?)<\/(?:em|i)>/gi, (_, c) => `_${stripTags(c).trim()}_`)
    // Inline code
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_, c) => `\`${stripTags(c)}\``)
    // Code blocks
    .replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (_, c) => `\n\`\`\`\n${stripTags(c)}\n\`\`\`\n`)
    // Blockquote
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, c) => stripTags(c).trim().split("\n").map((l) => `> ${l}`).join("\n") + "\n")
    // HR
    .replace(/<hr[^>]*\/?>/gi, "\n---\n")
    // Lists
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (_, c) => `- ${stripTags(c).trim()}\n`)
    .replace(/<(?:ul|ol)[^>]*>/gi, "\n")
    .replace(/<\/(?:ul|ol)>/gi, "\n")
    // Paragraphs and divs — convert to double-newline
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<p[^>]*>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/div>/gi, "\n")
    .replace(/<div[^>]*>/gi, "")
    // Remaining tags
    .replace(/<[^>]+>/g, "");
}

/**
 * Collapse multiple blank lines and trim.
 */
function normalizeWhitespace(text: string): string {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]+$/gm, "")
    .trim();
}

/**
 * Convert an HTML string to markdown-formatted text.
 */
export function htmlToMarkdown(html: string): string {
  const noNoise = removeNoiseBlocks(html);
  const main = extractMainContent(noNoise);
  const md = htmlToMarkdownRules(main);
  return normalizeWhitespace(md);
}

/**
 * Extract the <title> from an HTML string.
 */
export function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return match ? stripTags(match[1] ?? "").trim() : "";
}
