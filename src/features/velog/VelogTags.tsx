import { useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Check, ChevronDown, ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { UserTagsResult } from '@/lib/graphql/v3';
import { tagPrefixLength } from './tagLayout';
import styles from './VelogProfile.module.css';

type Props = { username: string; selectedTag?: string; userTags: UserTagsResult };
type TagItem = { name?: string; posts_count: number };

export function VelogTags({ username, selectedTag, userTags }: Props) {
  const list = useRef<HTMLUListElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const pickerId = useId();
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(Infinity);
  const { tags, posts_count } = userTags;
  const selected = tags.findIndex(tag => tag.name === selectedTag) + 1;

  useLayoutEffect(() => {
    const element = list.current!;
    const measure = () => {
      if (getComputedStyle(element).flexDirection === 'column') {
        setLimit(Infinity);
        setOpen(false);
        return;
      }
      if (!element.clientWidth) return;
      // Measure the actual chips, including those hidden at the previous width.
      element.dataset.measuring = '';
      const widths = Array.from(element.children, item => item.getBoundingClientRect().width);
      const buttonWidth = widths.pop()!;
      const gap = parseFloat(getComputedStyle(element).columnGap);
      const count = tagPrefixLength(widths, element.getBoundingClientRect().width, gap, buttonWidth, selected);
      delete element.dataset.measuring;
      setLimit(count);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [tags, posts_count, selected, open]);

  function close() {
    setOpen(false);
    requestAnimationFrame(() => more.current?.focus({ preventScroll: true }));
  }

  function tagLink({ name, posts_count }: TagItem) {
    const active = name === selectedTag;
    return (
      <Link
        to="/$username/posts"
        params={{ username: '@' + username }}
        search={{ tag: name }}
        activeOptions={{ exact: true }}
        className={active ? styles.tagSideItem + ' ' + styles.tagSideItemActive : styles.tagSideItem}
        onClick={event => {
          if (open && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) close();
        }}
      >
        {active && <Check className={styles.tagCheck} size={14} aria-hidden />}
        <span className={styles.tagName} title={name}>{name ?? '전체보기'}</span>
        <span className={styles.tagSideCount}>({posts_count})</span>
      </Link>
    );
  }

  return (
    <aside className={styles.tagSidebar} aria-label="태그 목록">
      <h2 className={styles.tagSideTitle}>태그 목록</h2>
      <ul ref={list} className={styles.tagSideList} data-open={open}>
        <li>{tagLink({ posts_count })}</li>
        {tags.map((tag, i) => (
          <li key={tag.id} hidden={i + 1 >= limit && tag.name !== selectedTag}>
            {tagLink(tag)}
          </li>
        ))}
        <li className={styles.moreTags} hidden={limit > tags.length}>
          <button ref={more} type="button" aria-controls={pickerId} aria-expanded={open} onClick={() => setOpen(true)}>
            모든 태그 <ChevronDown size={16} aria-hidden />
          </button>
        </li>
      </ul>
      {open && <TagPicker id={pickerId} tags={tags} tagLink={tagLink} close={close} />}
    </aside>
  );
}

const PAGE_SIZE = 8;

function TagPicker({ id, tags, tagLink, close }: {
  id: string;
  tags: UserTagsResult['tags'];
  tagLink: (tag: TagItem) => React.ReactNode;
  close: () => void;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const results = useRef<HTMLUListElement>(null);
  const term = query.trim().toLowerCase();
  const matches = term ? tags.filter(tag => tag.name.toLowerCase().includes(term)) : tags;
  const pages = Math.ceil(matches.length / PAGE_SIZE);

  return (
    <div id={id} className={styles.tagPicker} onKeyDown={event => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) close();
    }}>
      <div className={styles.tagSearch}>
        <label className={styles.searchInputWrap}>
          <Search size={16} color="var(--text3)" aria-hidden />
          <input
            autoFocus
            type="search"
            className={styles.searchInput}
            aria-label="태그 이름 검색"
            placeholder="태그 이름 검색"
            value={query}
            onChange={event => {
              setQuery(event.target.value);
              setPage(0);
            }}
            onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                results.current?.querySelector('a')?.click();
              }
            }}
          />
        </label>
        <button type="button" onClick={close}>닫기</button>
      </div>
      <ul ref={results} className={styles.tagResults}>
        {matches.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map(tag => (
          <li key={tag.id}>{tagLink(tag)}</li>
        ))}
      </ul>
      <div className={styles.tagPages}>
        <span role="status">{matches.length ? `태그 ${matches.length}개` : '일치하는 태그가 없어요'}</span>
        {pages > 1 && (
          <>
            <button type="button" aria-label="이전 태그" disabled={!page} onClick={() => setPage(page - 1)}>
              <ChevronLeft size={16} />
            </button>
            <span>{page + 1} / {pages}</span>
            <button type="button" aria-label="다음 태그" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
              <ChevronRight size={16} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
