const tags = [
  'math',
  'annotation',
  'semantics',
  'mtext',
  'mn',
  'mo',
  'mi',
  'mspace',
  'mover',
  'munder',
  'munderover',
  'msup',
  'msub',
  'msubsup',
  'mfrac',
  'mroot',
  'msqrt',
  'mtable',
  'mtr',
  'mtd',
  'mlabeledtr',
  'mrow',
  'menclose',
  'mstyle',
  'mpadded',
  'mphantom',
  'svg',
  'path',
  'line',
];

const attributes: Record<string, string[]> = {
  math: ['xmlns', 'display'],
  annotation: ['encoding'],
  mo: ['stretchy', 'fence', 'separator', 'lspace', 'rspace', 'accent'],
  mi: ['mathvariant'],
  mn: ['mathvariant'],
  mspace: ['width', 'height'],
  mstyle: ['mathvariant', 'mathcolor', 'displaystyle', 'scriptlevel'],
  mfrac: ['linethickness'],
  mtable: ['columnalign', 'columnspacing', 'rowspacing'],
  mover: ['accent'],
  munder: ['accentunder'],
  svg: ['xmlns', 'width', 'height', 'viewbox', 'preserveaspectratio'],
  path: ['d'],
  line: ['x1', 'x2', 'y1', 'y2', 'stroke-width'],
};

const length = /^-?(?:\d{1,2}(?:\.\d+)?|\.\d+)(?:em|px)$/;
const styles: Record<string, RegExp[]> = {};
for (const property of [
  'border-bottom-width', 'border-right-width', 'border-top-width', 'border-width',
  'bottom', 'height', 'left', 'margin-left', 'margin-right', 'margin-top',
  'min-width', 'padding-left', 'top', 'width', 'vertical-align',
]) {
  styles[property] = [length];
}
styles['border-style'] = [/^solid$/];

export default { tags, attributes, styles };
