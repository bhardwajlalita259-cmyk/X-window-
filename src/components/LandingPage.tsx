import React from 'react';

interface LandingPageProps {
  storageSummary: string;
  installedCount: number;
  onLaunch: (initialApp?: 'files' | 'browser' | 'settings') => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  storageSummary,
  installedCount,
  onLaunch,
}) => {
  const scrollToHow = () => {
    document.getElementById('how')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div id="landing" className="fpc-landing">
      <div className="fpc-shell">
        <nav className="fpc-nav" aria-label="Primary navigation">
          <div className="fpc-brand">
            <div className="fpc-logo" aria-hidden="true">
              ☁
            </div>
            <span>FreePC Cloud</span>
          </div>

          <div className="fpc-nav-links">
            <a href="#overview">Overview</a>
            <a href="#how">Workspace</a>
            <a href="#storage-info">Storage</a>
            <button
              type="button"
              className="fpc-nav-link-btn"
              onClick={() => onLaunch('browser')}
            >
              Browser
            </button>
          </div>

          <button
            type="button"
            className="fpc-nav-cta"
            id="navLaunch"
            onClick={() => onLaunch('files')}
          >
            Launch Desktop
          </button>
        </nav>

        <main>
          <section className="fpc-hero" id="overview">
            <div>
              <div className="fpc-eyebrow">Browser Cloud Desktop Workspace</div>
              <h1>
                A desktop feel.
                <br />
                <span>Right in your browser.</span>
              </h1>
              <p className="fpc-lead">
                Launch a windowed PC workspace directly from your phone, tablet, or computer.
                Manage up to 20 GB of local browser files, install packages, browse tabs, and run
                built-in desktop apps with zero sign-up.
              </p>
              <div className="fpc-actions">
                <button
                  type="button"
                  className="fpc-primary"
                  id="launch"
                  onClick={() => onLaunch('files')}
                >
                  ▶ Launch Desktop
                </button>
                <button
                  type="button"
                  className="fpc-secondary"
                  id="learn"
                  onClick={scrollToHow}
                >
                  How it works ↓
                </button>
              </div>
              <div className="fpc-micro">
                Local browser storage ({storageSummary}) · {installedCount} installed{' '}
                {installedCount === 1 ? 'package' : 'packages'} · Instant launch
              </div>
            </div>

            <div className="fpc-preview-wrap" aria-label="Interactive desktop preview">
              <div className="fpc-glow" aria-hidden="true" />
              <div
                className="fpc-preview"
                role="button"
                tabIndex={0}
                aria-label="Open FreePC Cloud desktop workspace"
                onClick={() => onLaunch('files')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onLaunch('files');
                  }
                }}
              >
                <div className="fpc-preview-top">
                  <span className="fpc-dot" />
                  <span className="fpc-dot" />
                  <span className="fpc-dot" />
                  <span style={{ marginLeft: 7 }}>FreePC workspace</span>
                </div>
                <div className="fpc-preview-screen">
                  <div className="fpc-screen-sky" />
                  <div className="fpc-desktop-icons">
                    <div className="fpc-desk-icon">
                      📁<small>Files</small>
                    </div>
                    <div className="fpc-desk-icon">
                      🌐<small>Browser</small>
                    </div>
                    <div className="fpc-desk-icon">
                      ⚙️<small>Settings</small>
                    </div>
                    <div className="fpc-desk-icon">
                      📝<small>Notes</small>
                    </div>
                    <div className="fpc-desk-icon">
                      🖼️<small>Photos</small>
                    </div>
                    <div className="fpc-desk-icon">
                      🌤️<small>Weather</small>
                    </div>
                  </div>
                  <div className="fpc-mock-window">
                    <div className="fpc-mock-head">
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className="fpc-mock-body">
                      <b>Welcome back</b>
                      <div className="fpc-mock-line" />
                      <div className="fpc-mock-line short" />
                      <div className="fpc-mock-card" />
                    </div>
                  </div>
                  <div className="fpc-preview-taskbar">
                    <span>☁ FreePC</span>
                    <span>◉ &nbsp; Ready</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="fpc-section" id="how">
            <div className="fpc-section-head">
              <div>
                <h2>Everything inside the workspace</h2>
                <p>Real browser-powered desktop tools ready the moment you launch.</p>
              </div>
            </div>
            <div className="fpc-grid">
              <article className="fpc-feature" id="storage-info">
                <div className="fpc-feature-icon">📁</div>
                <h3>Advanced File Manager (20 GB)</h3>
                <p>
                  Create folders, import files or entire directories from your device, build and
                  extract ZIP archives, preview media, and save up to 20 GB locally in browser
                  storage.
                </p>
              </article>

              <article className="fpc-feature">
                <div className="fpc-feature-icon">🌐</div>
                <h3>Multi-Tab Browser &amp; App Runner</h3>
                <p>
                  Search with multiple engines, download real files straight into your workspace
                  Downloads folder, and install Windows, Linux, Android, or web packages cleanly.
                </p>
              </article>

              <article className="fpc-feature">
                <div className="fpc-feature-icon">⚙️</div>
                <h3>Windowed PC Controls &amp; Display</h3>
                <p>
                  Switch windows from desktop shortcuts or the Start taskbar, minimize and maximize
                  apps, take notes, check live weather, and customize layout and accents.
                </p>
              </article>
            </div>
          </section>

          <div className="fpc-notice">
            <strong>Local Workspace Notice:</strong> FreePC Cloud runs directly in your web
            browser using local IndexedDB / OPFS storage (up to 20 GB browser quota) with no remote
            server, login, or server upload. Your files and installed shortcuts remain saved on this
            device browser.
          </div>
        </main>

        <footer className="fpc-footer">
          FreePC Cloud · Browser Desktop Workspace · Launch anytime
        </footer>
      </div>
    </div>
  );
};
