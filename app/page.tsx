import DotBackground from "./dot-background";

const websites = [
  {
    name: "AIchemy",
    href: "https://aichemy.club",
    description: "An AI club at SDSZ.",
  },
  {
    name: "GeoGuessr Map",
    href: "https://map.mizusumi.com",
    description: "A map for learning regional and country clues.",
  },
  {
    name: "Music Mizu",
    href: "https://music.mizusumi.com",
    description: "A community for sharing music, maintained by shi_zwd.",
  },
  {
    name: "Cowtypes",
    href: "https://cowtypes.mizusumi.com",
    description: "A typing trainer by PrintfCow with an endless mode.",
  },
  {
    name: "Complexweeper",
    href: "/Complexweeper/",
    description: "A minesweeper game with complex numbers.",
  },
];

const projects = [
  {
    name: "AIchemyHatchery",
    href: "https://github.com/Nightmizus/AIchemyHatchery",
    description: "An AI website builder for students and clubs.",
  },
  {
    name: "NeuroMex",
    href: "https://github.com/Nightmizus/NeuroMex",
    description: "AI-assisted video editing tools for desktop.",
  },
  {
    name: "AnimeFaceCrop",
    href: "https://github.com/Nightmizus/AnimeFaceCrop",
    description: "Extract front and profile portraits from videos.",
  },
  {
    name: "MizuLauncherAura",
    href: "https://github.com/Nightmizus/MizuLauncherAura",
    description: "An AI-powered Minecraft launcher concept.",
  },
];

const friends = [
  { name: "Groovin", href: "https://groovin.cn" },
  { name: "Echomirix", href: "https://echomirix.top" },
  { name: "Ruixiuzhang", href: "https://ruixiuzhang.com" },
];

type TextLink = {
  name: string;
  href: string;
  description: string;
};

function LinkList({ items }: { items: TextLink[] }) {
  return (
    <ul className="text-list">
      {items.map((item) => (
        <li key={item.name}>
          <a href={item.href}>{item.name}</a>
          <p>{item.description}</p>
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  return (
    <>
      <a className="skip-link" href="#content">Skip to content</a>
      <main className="homepage" id="content">
        <DotBackground />
        <header className="introduction" aria-labelledby="intro-title">
          <div className="introduction-copy">
            <h1 id="intro-title">Mizusumi / 水澄Mizu</h1>
            <p className="introduction-roles">AI Researcher, Full Stack Developer, High School Student</p>
            <a className="scroll-prompt" href="#more">Scroll down to explore <span aria-hidden="true">↓</span></a>
          </div>
          <div className="introduction-space" aria-hidden="true" />
        </header>

        <div className="homepage-content" id="more">
          <div className="directory">
            <section id="websites" aria-labelledby="websites-title">
              <h2 id="websites-title">Websites</h2>
              <LinkList items={websites} />
            </section>

            <section id="repositories" aria-labelledby="projects-title">
              <h2 id="projects-title">Projects</h2>
              <LinkList items={projects} />
            </section>

          </div>

          <section className="connect" aria-labelledby="connect-title">
            <h2 id="connect-title">Contact</h2>
            <p>Email me at <a href="mailto:Nightmizus@gmail.com">Nightmizus@gmail.com</a>.</p>
            <p className="social-links">
              Find me on <a href="https://github.com/Nightmizus">GitHub</a> or{" "}
              <a href="https://space.bilibili.com/1023885059">Bilibili</a>.
            </p>
          </section>

          <footer className="homepage-footer">
            <section className="footer-friends" id="friends" aria-labelledby="friends-title">
              <h2 id="friends-title">Friends</h2>
              <ul>
                {friends.map((friend) => (
                  <li key={friend.name}><a href={friend.href}>{friend.name}</a></li>
                ))}
              </ul>
            </section>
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
