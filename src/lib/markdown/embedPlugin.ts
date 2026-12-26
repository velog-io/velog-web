import { visit } from 'unist-util-visit';
import type { Plugin } from 'unified';
import type { Root } from 'mdast';
import { parseEmbed } from './embed';

function renderEmbed(line: string): string | null {
  // Both the original !service[id] and !(service)[id] occur in published posts.
  const match = /^!(\w+)\[([^\]]+)\]$/.exec(line)
    ?? /^!\((\w+)\)\[([^\]]+)\]$/.exec(line)
    ?? /^!\[(\w+)\]\(([^)]+)\)$/.exec(line);
  if (!match) return null;
  const embed = parseEmbed(match[1], match[2]);
  if (!embed) return null;
  const code = embed.code.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  switch (embed.service) {
    case 'youtube':
      return `<iframe class="embed" title="YouTube" src="https://www.youtube.com/embed/${code}" frameborder="0" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`;
    case 'twitter':
      return `<div class="twitter-wrapper"><a href="https://x.com/${code}">X에서 게시물 보기</a></div>`;
    case 'codesandbox':
      return `<iframe class="embed" title="CodeSandbox" src="https://codesandbox.io/embed/${code}" sandbox="allow-modals allow-forms allow-popups allow-scripts allow-same-origin"></iframe>`;
    case 'codepen':
      return `<div class="codepen-wrapper"><iframe class="embed" scrolling="no" title="CodePen" src="https://codepen.io/${code}" frameborder="no" allowtransparency="true" allowfullscreen="true"></iframe><a href="https://codepen.io/${embed.penPath}" target="_blank" rel="noopener noreferrer">CodePen에서 열기 ↗</a></div>`;
  }
}

const embedPlugin: Plugin<[], Root> = () => (tree, file) => {
  const source = String(file);
  visit(tree, 'paragraph', (node, index, parent) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (!parent || index === undefined || start === undefined || end === undefined || source[start] !== '!') return;
    // GFM can split URLs and reference labels into multiple nodes. Use only
    // paragraph source so fenced code, inline examples and escaped syntax stay intact.
    const lines = source.slice(start, end).split(/\r?\n/);
    const embeds = lines.map(line => renderEmbed(line.trim()));
    if (embeds.every(Boolean)) {
      parent.children[index] = { type: 'html', value: embeds.join('\n'), position: node.position };
    }
  });
};

export default embedPlugin;
