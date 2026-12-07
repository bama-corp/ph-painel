import { NavLink, useLocation } from "react-router-dom";

const TABS = [
  { to: "/", label: "Início", end: true, match: (p: string) => p === "/" },
  {
    to: "/tarefas",
    label: "Tarefas",
    match: (p: string) => p.startsWith("/tarefas"),
  },
  {
    to: "/projectos",
    label: "Projectos",
    match: (p: string) => p.startsWith("/projectos"),
  },
  {
    to: "/experiencia",
    label: "Experiência",
    match: (p: string) => p.startsWith("/experiencia"),
  },
  {
    to: "/eu",
    label: "Finanças",
    match: (p: string) =>
      p === "/eu" ||
      [
        "/definicao",
        "/orcamento",
        "/contas",
        "/bancos",
        "/pds",
        "/plural",
        "/picasso",
        "/ph",
        "/e/",
        "/analytics",
        "/movimentos",
        "/decisao",
        "/caderno",
      ].some((x) => p.startsWith(x)),
  },
] as const;

function TabIcon({ id, active }: { id: string; active: boolean }) {
  const stroke = active ? "rgb(var(--ink))" : "rgb(var(--ink) / 0.4)";
  const common = {
    width: 22,
    height: 22,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke,
    strokeWidth: 1.75,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  switch (id) {
    case "/":
      return (
        <svg {...common}>
          <path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5Z" />
        </svg>
      );
    case "/tarefas":
      return (
        <svg {...common}>
          <path d="M9 6h11M9 12h11M9 18h11" />
          <path d="M4 6h.01M4 12h.01M4 18h.01" />
        </svg>
      );
    case "/projectos":
      return (
        <svg {...common}>
          <path d="M4 7.5A1.5 1.5 0 0 1 5.5 6H10l2 2h6.5A1.5 1.5 0 0 1 20 9.5v8A1.5 1.5 0 0 1 18.5 19h-13A1.5 1.5 0 0 1 4 17.5v-10Z" />
        </svg>
      );
    case "/experiencia":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3.25" />
          <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6.1 6.1l1.6 1.6M16.3 16.3l1.6 1.6M17.9 6.1l-1.6 1.6M7.7 16.3l-1.6 1.6" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <path d="M4 19V7.5L12 4l8 3.5V19" />
          <path d="M8 19v-6h8v6" />
        </svg>
      );
  }
}

/** Barra inferior só em telemóvel — navegação principal tipo app. */
export function MobileBottomNav() {
  const { pathname } = useLocation();

  return (
    <nav className="app-bottom-nav" aria-label="Navegação principal">
      {TABS.map((tab) => {
        const active = tab.match(pathname);
        return (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={"end" in tab ? tab.end : false}
            className={`app-bottom-tab ${active ? "app-bottom-tab-active" : ""}`}
          >
            <TabIcon id={tab.to} active={active} />
            <span>{tab.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
