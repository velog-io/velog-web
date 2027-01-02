import type { Element, ElementContent, Root } from 'hast';
import { fromHtml } from 'hast-util-from-html';
import type { Code, Heading, Html } from 'mdast';
import rehypeStringify from 'rehype-stringify';
import remarkBreaks from 'remark-breaks';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import sanitizeHtml from 'sanitize-html';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import type { Comment } from '../graphql/types';
import { highlightCode } from './prismPlugin';

// Author HTML is literal text. Read only src and alt from image tags, without
// passing any author-supplied element or attribute through to the output.
function literalHtml(value: string): ElementContent {
  if (/^<img[\s/>]/i.test(value)) {
    const node = fromHtml(value, { fragment: true }).children[0];
    if (node?.type === 'element' && node.tagName === 'img') {
      const { src, alt } = node.properties;
      return { type: 'element', tagName: 'img', properties: { src, alt }, children: [] };
    }
  }
  return { type: 'text', value };
}

function containsImage(node: ElementContent): boolean {
  return node.type === 'element' && (node.tagName === 'img' || node.children.some(containsImage));
}

function safeHref(value: unknown, image: boolean) {
  if (typeof value !== 'string' || !value.trim()) return;
  const href = value.trim();
  try {
    const url = new URL(href, 'https://velog.io/');
    if (url.protocol === 'mailto:' && !image) return href;
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      return href.startsWith('//') ? url.href : href;
    }
  } catch {
    return;
  }
}

function commentLinks() {
  return (tree: Root) => {
    visit(tree, 'element', (node) => {
      const image = node.tagName === 'img';
      if (!image && node.tagName !== 'a') return;
      const { src, alt } = node.properties;
      if (image) {
        const label = (typeof alt === 'string' && alt.trim()) || '이미지';
        node.children = [{ type: 'text', value: label }];
      }
      // Prefer the image URL in linked images. Never generate nested anchors.
      const href = node.children.some(containsImage) ? undefined : safeHref(image ? src : node.properties.href, image);
      node.tagName = href ? 'a' : 'span';
      node.properties = href ? { href, rel: ['ugc', 'nofollow'] } : {};
    });
  };
}

// Keep raw HTML, embeds, heading anchors and math out of the comment pipeline.
const processor = unified()
  // A standalone HTML tag must not consume the Markdown on subsequent lines.
  .data('micromarkExtensions', [{ disable: { null: ['htmlFlow'] } }])
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkBreaks)
  .use(remarkRehype, {
    handlers: {
      html: (_, node: Html) => literalHtml(node.value),
      heading: (state, node: Heading): Element => ({
        type: 'element', tagName: 'p', properties: {},
        children: [{ type: 'element', tagName: 'strong', properties: {}, children: state.all(node) }],
      }),
      code: (_, node: Code) => {
        const block = fromHtml(highlightCode(node), { fragment: true }).children[0];
        if (block?.type === 'element' && block.tagName === 'pre') return block;
      },
    },
  })
  .use(commentLinks)
  .use(rehypeStringify);

export function renderCommentMarkdown(markdown: string): string {
  let html: string;
  try {
    html = String(processor.processSync(markdown));
  } catch {
    // A malformed comment must not prevent the entire post from rendering.
    return processor.stringify({ type: 'root', children: [{ type: 'text', value: markdown }] });
  }
  return sanitizeHtml(html, {
    allowedTags: [
      'p', 'br', 'hr', 'strong', 'em', 'del', 'blockquote', 'ul', 'ol', 'li', 'a',
      'pre', 'code', 'span', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'input',
    ],
    allowedAttributes: {
      a: ['href', 'rel'],
      ol: ['start'],
      input: ['type', 'disabled', 'checked'],
    },
    allowedClasses: { code: [/^language-[\w+.-]+$/], span: [/^[\w-]+$/] },
    allowedSchemes: ['https', 'http', 'mailto'],
    allowProtocolRelative: false,
  });
}

export function renderInitialComments(comments: Comment[]) {
  return comments.map(({ text, deleted }) => deleted || !text ? '' : renderCommentMarkdown(text));
}
