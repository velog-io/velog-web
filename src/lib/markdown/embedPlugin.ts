import { visit } from 'unist-util-visit';
import type { Plugin } from 'unified';
import type { Html, LinkReference, Literal, Paragraph, Root, Text } from 'mdast';

const embedTypeRegex = /^!\((youtube|twitter|codesandbox|codepen)\)$/;
const inlineEmbedRegex = /^!\((youtube|twitter|codesandbox|codepen)\)\[([^\]]+)\]$/;

const converters = {
  youtube: (code: string) =>
    `<iframe class="embed" src="https://www.youtube.com/embed/${escapeEmbedCode(code)}" frameborder="0" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>`,
  twitter: (code: string) =>
    `<blockquote class="twitter-wrapper"><blockquote class="twitter-tweet" data-lang="ko"><a href="https://twitter.com/${escapeEmbedCode(code)}"></a></blockquote></blockquote>`,
  codesandbox: (code: string) =>
    `<iframe class="embed" src="https://codesandbox.io/embed/${escapeEmbedCode(code)}" sandbox="allow-modals allow-forms allow-popups allow-scripts allow-same-origin"></iframe>`,
  codepen: (code: string) =>
    `<iframe class="embed" scrolling="no" title="Tab Menu Layout2" src="https://codepen.io/${escapeEmbedCode(code)}" frameborder="no" allowtransparency="true" allowfullscreen="true"></iframe>`,
};

type ConverterKey = keyof typeof converters;

function escapeEmbedCode(code: string): string {
  return code
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function htmlNode(type: ConverterKey, code: string): Html {
  return {
    type: 'html',
    value: converters[type](code),
  };
}

function isText(node: Paragraph['children'][number]): node is Text {
  return node.type === 'text';
}

function isLinkReference(node: Paragraph['children'][number] | undefined): node is LinkReference {
  return Boolean(node && node.type === 'linkReference');
}

function convertInlineEmbeds(node: Paragraph) {
  const { children } = node;

  for (let index = 0; index < children.length; index += 1) {
    const child = children[index];
    if (!isText(child)) continue;

    const match = inlineEmbedRegex.exec(child.value) ?? inlineEmbedRegex.exec(child.value.trim());
    if (!match) continue;

    const type = match[1] as ConverterKey;
    children.splice(index, 1, htmlNode(type, match[2]));
  }
}

function convertLegacyEmbeds(node: Paragraph) {
  const { children } = node;
  if (children.length < 2) return;

  const index = children.findIndex((childNode) => {
    if (!isText(childNode)) return false;
    return embedTypeRegex.test(childNode.value);
  });
  if (index === -1) return;

  const childNode = children[index] as Literal & { type: string };
  const siblingNode = children[index + 1];
  if (!isLinkReference(siblingNode)) return;

  const label = siblingNode.label;
  if (!label) return;

  const match = embedTypeRegex.exec(childNode.value);
  if (!match) return;

  const type = match[1] as ConverterKey;
  children.splice(index, 2, htmlNode(type, label));
}

const embedPlugin: Plugin<[], Root> = () => {
  return (tree) => {
    visit(tree, 'paragraph', (node: Paragraph) => {
      try {
        convertInlineEmbeds(node);
        convertLegacyEmbeds(node);
      } catch (error) {
        console.error(error);
      }
    });
  };
};

export default embedPlugin;
