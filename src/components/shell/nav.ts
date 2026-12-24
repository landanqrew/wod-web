export const NAV_ITEMS = [
  { href: "/", label: "Dashboard", icon: "home" },
  { href: "/generate", label: "Generate", icon: "bolt" },
  { href: "/history", label: "History", icon: "clock" },
  { href: "/movements", label: "Movements", icon: "barbell" },
  { href: "/benchmarks", label: "Benchmarks", icon: "trophy" },
  { href: "/progress", label: "Progress", icon: "chart" },
  { href: "/adjustments", label: "Adjustments", icon: "barbell" },
  { href: "/insights", label: "Insights", icon: "info" },
  { href: "/programs", label: "Programs", icon: "calendar" },
  { href: "/gyms", label: "Gyms", icon: "building" },
  { href: "/classes", label: "Classes", icon: "calendar" },
] as const;

export type NavIcon = (typeof NAV_ITEMS)[number]["icon"] | "user";

type NavHref = (typeof NAV_ITEMS)[number]["href"];

/** Phone tab bar. Tabs holding several pages show a switcher under the header. */
export const MOBILE_TABS: readonly { label: string; icon: NavIcon; pages: readonly NavHref[] }[] = [
  { label: "Today", icon: "home", pages: ["/"] },
  { label: "Train", icon: "bolt", pages: ["/generate", "/benchmarks", "/programs"] },
  { label: "Progress", icon: "chart", pages: ["/history", "/progress", "/insights"] },
  { label: "You", icon: "user", pages: ["/movements", "/adjustments"] },
];

/** Group training sits in the phone's hamburger menu, out of the solo flow. */
export const GROUP_TRAINING_PAGES: readonly NavHref[] = ["/classes", "/gyms"];

export function navItem(href: NavHref) {
  return NAV_ITEMS.find((item) => item.href === href)!;
}

export function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}
