import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  Blocks, Bot, BrainCircuit, ChartNoAxesCombined, CodeXml, Cpu, Database, Gamepad2, GitBranch,
  Leaf, LockKeyhole, Monitor, Network, NotebookPen, Orbit, PenLine, PenTool, Server, Smartphone,
  Terminal, Wrench, type LucideIcon,
} from 'lucide-react';
import { velogWordmark } from '../components/common/velogWordmark';
import { categoryImagePath, HOME_CATEGORIES } from '../features/home/categories';

const icons: Record<string, LucideIcon> = {
  frontend: Monitor, backend: Server, mobile: Smartphone, languages: CodeXml, embedded: Cpu,
  game: Gamepad2, ai: BrainCircuit, 'ai-agents': Bot, data: Database, devops: Network,
  'computer-science': Terminal, algorithms: GitBranch, security: LockKeyhole, tools: Wrench,
  design: PenTool, projects: Blocks, devlog: PenLine, career: ChartNoAxesCombined,
  retrospective: NotebookPen, life: Leaf, other: Orbit,
};

function CategoryImage({ slug, name }: { slug: string; name: string }) {
  const Icon = icons[slug] ?? Blocks;
  const ink = '#123d36';
  const units = Array.from(name).reduce((n, c) => n + (c === ' ' || c === '·' ? 0.3 : /[a-zA-Z]/.test(c) ? 0.66 : 0.88), 0);
  const size = Math.min(142, Math.floor(635 / units));
  return <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs>
      <pattern id="dots" width="26" height="26" patternUnits="userSpaceOnUse">
        <circle cx="4" cy="4" r="1.7" fill="#87cabc"/>
      </pattern>
      <path id="spark" d="M0 -38Q4 -4 34 0Q4 4 0 38Q-4 4 -34 0Q-4 -4 0 -38"/>
    </defs>
    <rect width="1200" height="630" fill="#e0fbf2"/>
    <path d="M650 630L990 0H1200V630Z" fill="url(#dots)"/>
    <path d={velogWordmark} transform="translate(82 73) scale(2.15)" fill="#000000"/>
    <g fontFamily="Pretendard" fontWeight="800">
      <text x="77" y={320 + size * 0.34} fontSize={size} letterSpacing={-size * 0.04} fill={ink}>{name}</text>
      <text x="83" y="551" fontSize="35" letterSpacing="-1" fill="#087a63">카테고리별 포스트</text>
    </g>
    <g transform="translate(931 310) rotate(12)" stroke={ink} strokeWidth="6" strokeLinejoin="round">
      <rect x="-130" y="-164" width="290" height="375" rx="28" fill={ink}/>
      <rect x="-150" y="-181" width="290" height="375" rx="28" fill="#13ac89"/>
      <rect x="-150" y="-191" width="282" height="371" rx="24" fill="#fffef6"/>
      <path d="M-104 166H109" stroke="#94bbab" strokeWidth="3"/>
      <path d="M26 147V224L50 202L74 224V147" fill="#ffcb57"/>
      <rect x="-150" y="-209" width="290" height="365" rx="26" fill="#39dfb2"/>
      <path d="M-107 -208V155" strokeWidth="4"/>
      <circle cx="15" cy="-40" r="94" fill="#faffef" strokeWidth="5"/>
      <Icon x="-38" y="-93" size={106} color={ink} strokeWidth={1.7}/>
      <path d="M-48 94H78" strokeLinecap="round"/>
    </g>
    <g fill="#0c9f81">
      <use href="#spark" transform="translate(744 148) scale(.85)"/>
      <use href="#spark" transform="translate(1111 472) scale(.72)"/>
    </g>
  </svg>;
}

await initWasm(readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm')));
const font = readFileSync(require.resolve('pretendard/dist/public/static/alternative/Pretendard-ExtraBold.ttf'));
const directory = 'dist/client';
mkdirSync(directory + '/og/categories', { recursive: true });
for (const [slug, name] of HOME_CATEGORIES) {
  const renderer = new Resvg(renderToStaticMarkup(<CategoryImage slug={slug} name={name}/>), {
    font: { fontBuffers: [font], defaultFontFamily: 'Pretendard' },
  });
  const image = renderer.render();
  writeFileSync(directory + categoryImagePath(slug), image.asPng());
  image.free();
  renderer.free();
}
console.log('Generated ' + HOME_CATEGORIES.length + ' category images');
