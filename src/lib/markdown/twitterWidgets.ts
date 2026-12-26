type Widgets = {
  createTweet(
    id: string,
    target: HTMLElement,
    options: { lang: string; dnt: boolean; theme: string },
  ): Promise<HTMLElement | undefined>;
};

let loading: Promise<Widgets> | undefined;

function loadWidgets() {
  const twitter = () => (window as Window & { twttr?: { widgets?: Widgets } }).twttr?.widgets;
  const ready = twitter();
  if (ready) return Promise.resolve(ready);
  if (!loading) {
    loading = new Promise<Widgets>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://platform.twitter.com/widgets.js';
      script.async = true;
      script.onload = () => {
        const widgets = twitter();
        if (widgets) resolve(widgets);
        else reject();
      };
      script.onerror = () => reject();
      document.head.appendChild(script);
    }).catch(error => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}

// Keep the server-rendered link usable if the widget is blocked or the post is gone.
export function mountTweets(root: HTMLElement) {
  const links = root.querySelectorAll<HTMLAnchorElement>('.twitter-wrapper > a');
  let disposed = false;
  for (const link of links) {
    const id = /^https:\/\/x\.com\/(?:\w+|i\/web)\/status\/(\d{1,20})$/.exec(link.href)?.[1];
    if (!id) continue;
    void loadWidgets().then(async widgets => {
      if (disposed || !root.contains(link)) return;
      const target = document.createElement('div');
      link.before(target);
      const tweet = await widgets.createTweet(id, target, {
        lang: 'ko',
        dnt: true,
        theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
      });
      if (tweet) link.hidden = true;
      else target.remove();
    }).catch(() => {});
  }
  return () => { disposed = true; };
}
