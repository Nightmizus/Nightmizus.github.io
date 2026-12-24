import Link from "next/link";
import DotBackground from "./dot-background";
import portrait from "./portrait.generated.json";
import { buildPortraitInlineScript } from "./portrait-inline";
import { friends, projects } from "./site-data";

export default function Home() {
  const inlinePortraitScript = buildPortraitInlineScript(
    "inlineSrc" in portrait ? portrait.inlineSrc : null,
  );

  return (
    <>
      <a className="skip-link" href="#content">Skip to content</a>
      <main className="homepage" id="content">
        <DotBackground src={portrait.src} maskSrc={portrait.maskSrc} />
        {inlinePortraitScript ? (
          <script dangerouslySetInnerHTML={{ __html: inlinePortraitScript }} />
        ) : null}
        <header className="introduction" aria-labelledby="intro-title">
          <div className="introduction-copy">
            <h1 id="intro-title">Mizusumi / 水澄Mizu</h1>
            <p className="introduction-roles">AI Researcher, Full Stack Developer, High School Student</p>
            <a className="scroll-prompt" href="#more">Scroll down to explore <span aria-hidden="true">↓</span></a>
          </div>
          <div className="introduction-space" aria-hidden="true" />
        </header>

        <div className="homepage-content" id="more">
          <section className="about" id="about" aria-label="About">
            <p>
              I&apos;m a high school student exploring machine learning &amp; AI across
              disciplines—building hands-on tools across video (
              <a href="https://github.com/Nightmizus/NeuroMex">NeuroMex</a>), web (
              <a href="https://github.com/Nightmizus/AIchemyHatchery">AIchemyHatchery</a>), and
              student projects with <a href="https://aichemy.club">AIchemy</a>. Beyond code, I make
              videos on <a href="https://space.bilibili.com/1023885059">Bilibili</a>. Most of my
              ongoing experiments live on <a href="https://github.com/Nightmizus">GitHub</a>.
            </p>
          </section>

          <section className="projects-section" id="projects" aria-labelledby="projects-title">
            <h2 id="projects-title">Projects</h2>
            <ul className="project-grid">
              {projects.map((item) => (
                <li key={item.name}>
                  <a href={item.href}>{item.name}</a>
                  <p>{item.description}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="connect" aria-labelledby="connect-title">
            <h2 id="connect-title">Contact</h2>
            <p>Email me at <a href="mailto:Nightmizus@gmail.com">Nightmizus@gmail.com</a>.</p>
            <p className="social-links">
              Find me on <a href="https://github.com/Nightmizus">GitHub</a> or{" "}
              <a href="https://space.bilibili.com/1023885059">Bilibili</a>.
            </p>
          </section>

          <footer className="homepage-footer">
            <div className="footer-nav-rows">
              <div className="footer-row">
                <span className="footer-label">Sites</span>
                <Link className="footer-portal-link" href="/sites/">
                  Hosted sites &amp; directory <span aria-hidden="true">→</span>
                </Link>
              </div>
              <section className="footer-row footer-friends" id="friends" aria-labelledby="friends-title">
                <h2 className="footer-label" id="friends-title">Friends</h2>
                <ul>
                  {friends.map((friend) => (
                    <li key={friend.name}><a href={friend.href}>{friend.name}</a></li>
                  ))}
                </ul>
              </section>
            </div>
            <div className="footer-meta">
              <span>© 2026 Mizusumi</span>
              <a href="https://github.com/Nightmizus/Nightmizus.github.io">Source code</a>
            </div>
          </footer>
        </div>
      </main>
    </>
  );
}
