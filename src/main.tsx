import { createRoot } from "react-dom/client";
import "./hero/hero.css";
import "./styles.css";
import { Gift } from "./pages/Gift.tsx";
import { Landing } from "./pages/Landing.tsx";
import { Make } from "./pages/Make.tsx";
import { Window } from "./pages/Window.tsx";
import { Workshop } from "./pages/Workshop.tsx";
import { Link, match, useLocation } from "./router.tsx";

function Brand() {
  return (
    <Link to="/" className="brand">
      <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
        <rect x="4.75" y="1.75" width="10.5" height="16.5" rx="3.4" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <circle cx="10" cy="10" r="2.3" fill="#5ff2b0" />
      </svg>
      Onesie
    </Link>
  );
}

function App() {
  const { path, search } = useLocation();
  let page: React.ReactNode;
  let m: Record<string, string> | null;
  if ((m = match("/g/:id", path))) page = <Gift id={m.id} search={search} />;
  else if ((m = match("/make/:id", path))) page = <Workshop id={m.id} />;
  else if (path === "/make") page = <Make />;
  else if (path === "/window") page = <Window />;
  else page = <Landing />;

  const bare = path.startsWith("/g/");
  const landing = !bare && path === "/";
  return (
    <>
      <div className="grain" aria-hidden="true" />
      {!bare && (
        <div className="navbar">
          <div className="wrap nav">
            <Brand />
            <div className="nav-r">
              <nav className="links">
                <Link to="/window">Gifts</Link>
                <a href="/#how">How it works</a>
              </nav>
              <Link to="/make" className="btn-sm">Make a gift</Link>
            </div>
          </div>
        </div>
      )}
      <main className={bare ? "main-bare" : landing ? "wrap" : "app-main"}>{page}</main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
