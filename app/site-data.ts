export type ProjectItem = {
  name: string;
  href: string;
  description: string;
};

export type SiteItem = {
  name: string;
  href: string;
  host: string;
  description: string;
  internal?: boolean;
};

export type FriendItem = {
  name: string;
  href: string;
};

export const projects: ProjectItem[] = [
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

export const websites: SiteItem[] = [
  {
    name: "AIchemy",
    href: "https://aichemy.club",
    host: "aichemy.club",
    description: "An AI club at SDSZ.",
  },
  {
    name: "GeoGuessr Map",
    href: "https://map.mizusumi.com",
    host: "map.mizusumi.com",
    description: "A map for learning regional and country clues.",
  },
  {
    name: "Music Mizu",
    href: "https://music.mizusumi.com",
    host: "music.mizusumi.com",
    description: "A community for sharing music, maintained by shi_zwd.",
  },
  {
    name: "Cowtypes",
    href: "https://cowtypes.mizusumi.com",
    host: "cowtypes.mizusumi.com",
    description: "A typing trainer by PrintfCow with an endless mode.",
  },
  {
    name: "Complexweeper",
    href: "/Complexweeper/",
    host: "/Complexweeper",
    description: "A minesweeper game with complex numbers.",
    internal: true,
  },
];

export const friends: FriendItem[] = [
  { name: "Groovin", href: "https://groovin.cn" },
  { name: "Echomirix", href: "https://echomirix.top" },
  { name: "Ruixiuzhang", href: "https://ruixiuzhang.com" },
];
