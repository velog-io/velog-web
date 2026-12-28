import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate } from '@tanstack/react-router';
import { Search, X } from 'lucide-react';
import { FlatPostList } from '@/components/common/FlatPostList';
import { usePostPagination } from '@/components/common/PostPagination';
import { ArrowDropDownIcon } from '@/features/home/HomeTabIcons';
import { searchPosts, type SearchSort } from '@/lib/api/posts';
import { useViewer } from '@/lib/currentViewer';
import { searchParams, searchSort, type SearchParams } from './search';
import styles from './SearchView.module.css';

type SearchPage = Awaited<ReturnType<typeof searchPosts>>;
type SearchViewProps = SearchParams & {
  initial?: { page: SearchPage | null; viewerId?: string };
};

const emptyPage = { posts: [], next: null, total: 0 };

export function SearchView({ initial, ...committed }: SearchViewProps) {
  // The address bar changes before the page-view check finishes. Sync the input
  // immediately so a slow navigation cannot replace the user's next keystrokes.
  const { q = '', username, sort = 'relevance' } = useLocation({
    select: location => location.pathname === '/search' ? searchParams(location.search) : committed,
  });
  const pending = q !== (committed.q ?? '') ||
    username !== committed.username || sort !== (committed.sort ?? 'relevance');
  const navigate = useNavigate();
  const viewerId = useViewer()?.id;
  const [keyword, setKeyword] = useState(q);
  const composing = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const filters = { keyword: q, username, sort };
  const queryKey = ['post-search', filters, viewerId];
  const { data, isFetching, refetch } = useQuery({
    queryKey,
    enabled: !!q && !pending,
    queryFn: ({ signal }) => searchPosts(filters, { signal }),
    initialData: !pending && initial?.viewerId === viewerId ? initial?.page : undefined,
    retry: false,
    gcTime: 0,
  });

  const listKey = JSON.stringify(queryKey);
  const { posts, loading, next, pagination, total } = usePostPagination<string>(
    listKey,
    data ?? emptyPage,
    async cursor => ({
      ...await searchPosts({ ...filters, cursor }),
      continueOnEmpty: true,
    }),
  );

  useEffect(() => {
    // Keep the space after a word when the user pauses before typing the next one.
    setKeyword(value => value.trim() === q ? value : q);
    return () => clearTimeout(timer.current);
  }, [q, username, sort]);

  function submit(value: string, order: SearchSort = sort) {
    clearTimeout(timer.current);
    if (value.trim() === q && order === sort) return;
    void navigate({
      to: '/search',
      search: searchParams({ q: value, username, sort: order }),
      replace: order === sort,
    });
  }

  function edit(value: string) {
    setKeyword(value);
    clearTimeout(timer.current);
    if (!composing.current) timer.current = setTimeout(() => submit(value), 300);
  }

  const searching = pending || isFetching;
  const label = username ? username + '님의 포스트 검색' : '포스트 검색';
  return (
    <main className={styles.main}>
      <h1 className="sr-only">{label}</h1>
      <form role="search" className={styles.inputBox} onSubmit={event => {
        event.preventDefault();
        if (!composing.current) submit(keyword);
      }}>
        <button type="submit" className={styles.icon} aria-label="검색">
          <Search size={22} aria-hidden />
        </button>
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          aria-label={label}
          className={styles.input}
          placeholder={username ? label : '검색어를 입력하세요'}
          value={keyword}
          maxLength={200}
          onChange={event => edit(event.target.value)}
          onCompositionStart={() => {
            clearTimeout(timer.current);
            composing.current = true;
          }}
          onCompositionEnd={event => {
            composing.current = false;
            edit(event.currentTarget.value);
          }}
          autoFocus
        />
        {keyword && (
          <button type="button" className={styles.icon} aria-label="검색어 지우기" onClick={() => {
            setKeyword('');
            submit('');
            input.current?.focus();
          }}>
            <X size={20} aria-hidden />
          </button>
        )}
      </form>

      {q ? (
        <>
          <div className={styles.toolbar}>
            <p role="status" className={styles.count}>
              {data ? <>검색 결과 <b>{total?.toLocaleString('ko-KR')}개</b></> : searching ? '검색 중…' : null}
            </p>
            <div className={styles.sort}>
              <select
                aria-label="검색 결과 정렬"
                value={sort}
                onChange={event => submit(keyword, searchSort(event.target.value))}
              >
                <option value="relevance">정확도순</option>
                <option value="likes">추천 많은 순</option>
                <option value="latest">최신순</option>
                <option value="oldest">오래된순</option>
              </select>
              <ArrowDropDownIcon />
            </div>
          </div>
          {!data && !searching ? (
            <div className={styles.empty}>
              <p role="alert">검색 결과를 불러오지 못했습니다.</p>
              <button type="button" onClick={() => void refetch()}>다시 시도</button>
            </div>
          ) : data && !posts.length && next === null ? (
            <div className={styles.empty}>검색 결과가 없습니다.</div>
          ) : (
            <>
              <FlatPostList key={listKey} posts={posts} loading={loading || !data} hideUser={!!username} />
              {pagination}
            </>
          )}
        </>
      ) : (
        <div className={styles.empty}>검색어를 입력해 벨로그의 포스트를 찾아보세요.</div>
      )}
    </main>
  );
}
