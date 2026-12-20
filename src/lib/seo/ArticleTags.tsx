import { useMatches } from '@tanstack/react-router';

// HeadContent keeps only the last meta for a property. Open Graph allows
// repeated article:tag properties, so render the preceding ones here.
export function ArticleTags() {
  const tags = useMatches({
    select: matches => matches.flatMap(match => match.meta ?? [])
      .filter(meta => meta?.property === 'article:tag')
      .slice(0, -1),
  });
  return tags.map((meta, index) => <meta key={index} property="article:tag" content={meta?.content} />);
}
