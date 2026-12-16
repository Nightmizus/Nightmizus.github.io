import type { Metadata } from "next";
import Link from "next/link";
import { friends, websites } from "../site-data";

export const metadata: Metadata = {
  title: "Sites — Mizusumi / 水澄Mizu",
  description: "Quick navigation directory for hosted web apps, club pages, and friend projects under mizusumi.com.",
};

export default function SitesPage() {
  return (
    <>
      <a className="skip-link" href="#sites-content">Skip to content</a>
      <main className="sites-page" id="sites-content">
        <header className="sites-header">
          <Link className="sites-back" href="/">
            <span aria-hidden="true">←</span> Home
          </Link>
          <h1>Sites</h1>
          <p className="sites-subtitle">
            Quick navigation for hosted web apps, club pages, and projects maintained with friends.
          </p>
        </header>

        <nav aria-label="Hosted sites directory">
          <ul className="sites-list">
            {websites.map((site) => {
              const content = (
                <>
                  <span className="site-row-top">
                    <span className="site-name">{site.name}</span>
                    <span className="site-host">
                      {site.host}
                      <span className="site-arrow" aria-hidden="true">
                        {site.internal ? "→" : "↗"}
                      </span>
                    </span>
                  </span>
                  <span className="site-description">{site.description}</span>
                </>
              );

              return (
                <li key={site.name}>
                  {site.internal ? (
                    <Link className="site-row" href={site.href}>
                      {content}
                    </Link>
                  ) : (
                    <a className="site-row" href={site.href}>
                      {content}
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </nav>

        <footer className="homepage-footer sites-footer">
          <div className="footer-nav-rows">
            <section className="footer-row footer-friends" aria-labelledby="sites-friends-title">
              <h2 className="footer-label" id="sites-friends-title">Friends</h2>
              <ul>
                {friends.map((friend) => (
                  <li key={friend.name}><a href={friend.href}>{friend.name}</a></li>
                ))}
              </ul>
            </section>
          </div>
          <div className="footer-meta">
            <span>© 2026 Mizusumi</span>
            <Link href="/">Homepage</Link>
          </div>
        </footer>
      </main>
    </>
  );
}
