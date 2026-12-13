import React, { useEffect, useRef, useState } from 'react';
import { AppHeader } from './StandardApps';

interface WikiItem {
  title: string;
  snippet: string;
  url: string;
}

interface TabData {
  id: number;
  url: string;
  q: string;
  results: WikiItem[];
  htmlSrcDoc?: string;
}

const ENGINES = [
  ['Google', 'https://www.google.com/search?q='],
  ['DuckDuckGo', 'https://duckduckgo.com/?q='],
  ['Bing', 'https://www.bing.com/search?q='],
  ['YouTube', 'https://www.youtube.com/results?search_query='],
  ['Images', 'https://www.google.com/search?tbm=isch&q='],
] as const;

interface BrowserAppProps {
  open: boolean;
  pendingUrl: { url: string; htmlContent?: string; key: number } | null;
  onViewerChange: (isOpen: boolean) => void;
  onDownloadUrl?: (url: string, htmlContent?: string) => void;
  onBack: () => void;
  onToast: (msg: string) => void;
}

export const BrowserApp: React.FC<BrowserAppProps> = ({
  open,
  pendingUrl,
  onViewerChange,
  onDownloadUrl,
  onBack,
  onToast,
}) => {
  const seqRef = useRef(1);
  const [tabs, setTabs] = useState<TabData[]>([{ id: 1, url: '', q: '', results: [] }]);
  const [activeId, setActiveId] = useState<number>(1);
  const [inputVal, setInputVal] = useState('');
  const [searching, setSearching] = useState(false);
  const [cseReady, setCseReady] = useState<'loading' | 'ready' | 'failed'>('loading');
  const homeRef = useRef<HTMLDivElement>(null);

  const activeTab = tabs.find((t) => t.id === activeId) || tabs[0];
  const viewerOpen = Boolean(activeTab?.url || activeTab?.htmlSrcDoc);

  useEffect(() => {
    onViewerChange(viewerOpen);
  }, [viewerOpen, onViewerChange]);

  useEffect(() => {
    if (!pendingUrl) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeId
          ? {
              ...t,
              url: pendingUrl.url,
              htmlSrcDoc: pendingUrl.htmlContent,
            }
          : t
      )
    );
  }, [pendingUrl, activeId]);

  useEffect(() => {
    let checks = 0;
    const timer = window.setInterval(() => {
      checks++;
      if (homeRef.current?.querySelector('input.gsc-input')) {
        setCseReady('ready');
        clearInterval(timer);
      } else if (checks >= 6) {
        setCseReady('failed');
        clearInterval(timer);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const tabTitle = (t: TabData) => {
    if (t.htmlSrcDoc && t.url) return t.url;
    if (t.url) {
      try {
        return new URL(t.url).hostname.replace(/^www\./, '');
      } catch {
        return t.url;
      }
    }
    return t.q || 'Naya tab';
  };

  const newTab = () => {
    const id = ++seqRef.current;
    setTabs((prev) => [...prev, { id, url: '', q: '', results: [] }]);
    setActiveId(id);
    setInputVal('');
  };

  const selectTab = (id: number) => {
    const target = tabs.find((t) => t.id === id);
    if (!target) return;
    setActiveId(id);
    setInputVal(target.q);
  };

  const closeTab = (id: number) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      const next = prev.filter((t) => t.id !== id);
      if (!next.length) {
        const freshId = ++seqRef.current;
        setActiveId(freshId);
        setInputVal('');
        return [{ id: freshId, url: '', q: '', results: [] }];
      }
      if (id === activeId) {
        const fallback = next[Math.min(idx, next.length - 1)];
        setActiveId(fallback.id);
        setInputVal(fallback.q);
      }
      return next;
    });
  };

  const openInApp = (url: string) => {
    setTabs((prev) =>
      prev.map((t) => (t.id === activeId ? { ...t, url, htmlSrcDoc: undefined } : t))
    );
    onToast('Opening inside app…');
  };

  const closeViewer = () => {
    setTabs((prev) =>
      prev.map((t) => (t.id === activeId ? { ...t, url: '', htmlSrcDoc: undefined } : t))
    );
  };

  const wikiSearch = async (q: string) => {
    setSearching(true);
    try {
      const r = await fetch(
        'https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=8&format=json&origin=*&srsearch=' +
          encodeURIComponent(q)
      );
      const data = await r.json();
      const items: WikiItem[] = ((data.query && data.query.search) || []).map(
        (it: { title: string; snippet: string }) => ({
          title: it.title,
          snippet: it.snippet.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&'),
          url: 'https://en.m.wikipedia.org/wiki/' + encodeURIComponent(it.title.replace(/ /g, '_')),
        })
      );
      setTabs((prev) => prev.map((t) => (t.id === activeId ? { ...t, results: items } : t)));
    } catch {
      onToast('Search nahi ho paya');
    } finally {
      setSearching(false);
    }
  };

  const goSearch = () => {
    const q = inputVal.trim();
    if (!q) return;
    setTabs((prev) => prev.map((t) => (t.id === activeId ? { ...t, q } : t)));
    if (q.includes('.') && !q.includes(' ')) {
      openInApp('https://' + q.replace(/^https?:\/\//, ''));
      return;
    }
    const gInput = homeRef.current?.querySelector('input.gsc-input') as HTMLInputElement | null;
    if (gInput) {
      gInput.value = q;
      gInput.dispatchEvent(new Event('input', { bubbles: true }));
      const btn = homeRef.current?.querySelector(
        'button.gsc-search-button, .gsc-search-button button'
      ) as HTMLButtonElement | null;
      if (btn) btn.click();
      onToast(`Searching Google for "${q}" 🔍`);
    } else {
      wikiSearch(q);
      onToast('Google search load nahi hua, fallback use ho raha hai ⚠️');
    }
  };

  return (
    <div className={`appwin browser${open ? ' open' : ''}`} id="app-browser" aria-hidden={!open}>
      <AppHeader title="Browser" onBack={onBack} />
      <div className="tabstrip">
        <div id="tabList">
          {tabs.map((t) => (
            <div
              key={t.id}
              className={`tab${t.id === activeId ? ' sel' : ''}`}
              onClick={() => selectTab(t.id)}
            >
              <span>{tabTitle(t)}</span>
              <button
                type="button"
                aria-label="Close tab"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(t.id);
                }}
              >
                ×
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="newtab" aria-label="New tab" onClick={newTab}>
          +
        </button>
      </div>

      <div className="addrbar">
        <input
          id="urlbar"
          aria-label="Search or URL"
          placeholder="Search Google or type URL…"
          value={inputVal}
          onChange={(e) => setInputVal(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') goSearch();
          }}
        />
        <button type="button" className="go" onClick={goSearch}>
          Go
        </button>
      </div>

      <div className="appbody" id="browserHome" ref={homeRef} style={{ display: 'flex', flexDirection: 'column' }}>
        <div className="home" style={{ flex: 1, overflowY: 'auto' }}>
          <div
            style={{
              background: 'var(--app-surface, #ffffff)',
              border: '1px solid var(--app-border-soft, #dcece2)',
              borderRadius: 10,
              padding: 18,
            }}
          >
            <div style={{ fontSize: 11, color: '#71917f', fontWeight: 700, letterSpacing: '0.06em' }}>
              FREEPC BROWSER
            </div>
            <h2 style={{ color: '#176443', margin: '6px 0 6px', fontSize: 22 }}>
              Browse, search &amp; download
            </h2>
            <p style={{ margin: '0 0 14px', color: '#658171', lineHeight: 1.55 }}>
              Google search neeche wale box mein likho, ya upar address bar se URL kholo.
            </p>
            {activeTab?.q && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {ENGINES.map(([name, base]) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => openInApp(base + encodeURIComponent(activeTab.q))}
                    style={{
                      background: '#237b56',
                      color: '#fff',
                      padding: '7px 12px',
                      borderRadius: 7,
                      border: 'none',
                      fontWeight: 600,
                      fontSize: 12,
                      cursor: 'pointer',
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}

            {searching && <div style={{ color: '#18362c', marginBottom: 8 }}>Searching…</div>}
            {activeTab?.results.map((it) => (
              <button
                key={it.url}
                type="button"
                onClick={() => openInApp(it.url)}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  background: '#f5fbf8',
                  border: '1px solid #dcece2',
                  borderRadius: 8,
                  padding: 10,
                  marginBottom: 8,
                  color: '#18362c',
                  cursor: 'pointer',
                }}
              >
                <div style={{ color: '#176443', fontWeight: 700, marginBottom: 4 }}>{it.title}</div>
                <div style={{ fontSize: 12, color: '#5b7c6b' }}>{it.snippet}</div>
              </button>
            ))}

            <div
              style={{
                fontSize: 12,
                margin: '6px 0',
                fontWeight: 600,
                color: cseReady === 'ready' ? '#176443' : cseReady === 'failed' ? '#9c362c' : '#8a6213',
              }}
            >
              {cseReady === 'ready'
                ? '✓ Google search ready. Neeche box mein likho.'
                : cseReady === 'failed'
                ? '✗ Google search load nahi hua. Upar address bar se search karo (Wikipedia + engines).'
                : '⏳ Google search load ho raha hai…'}
            </div>
            <div style={{ background: '#fff', border: '1px solid #dcece2', borderRadius: 8, padding: 6, marginTop: 8, minHeight: 54 }}>
              <div className="gcse-search" />
            </div>
          </div>
        </div>
      </div>

      <div id="viewer" className={viewerOpen ? 'show' : ''}>
        <div className="vbar">
          <button type="button" onClick={closeViewer}>
            ← Back
          </button>
          <span className="vurl">{activeTab?.url}</span>
          {activeTab && (activeTab.url || activeTab.htmlSrcDoc) && onDownloadUrl && (
            <button
              type="button"
              onClick={() => onDownloadUrl(activeTab.url, activeTab.htmlSrcDoc)}
              title="Download this exact file"
            >
              ⬇ Save
            </button>
          )}
          {activeTab?.url && !activeTab.htmlSrcDoc && (
            <a
              href={activeTab.url}
              target="_blank"
              rel="noreferrer"
              style={{
                background: 'var(--app-surface-2, #e4f3eb)',
                border: '1px solid var(--app-border, #cfe5d7)',
                color: 'var(--app-text, #18362c)',
                borderRadius: 8,
                padding: '5px 10px',
                fontSize: 13,
                textDecoration: 'none',
              }}
              title="Open in new tab"
            >
              ↗
            </a>
          )}
        </div>
        <div className="vhint">
          Page blank dikhe to site andar open hone se block kar rahi hai. ↗ dabao.
        </div>
        <div id="frames">
          {viewerOpen && (
            <iframe
              title="WinBrowser page viewer"
              src={activeTab.htmlSrcDoc ? undefined : activeTab.url}
              srcDoc={activeTab.htmlSrcDoc}
              referrerPolicy="no-referrer"
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
            />
          )}
        </div>
      </div>
    </div>
  );
};
