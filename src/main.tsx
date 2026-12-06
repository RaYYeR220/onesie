import { createRoot } from "react-dom/client";
import { Gift } from "./pages/Gift.tsx";
import { Landing } from "./pages/Landing.tsx";
import { Make } from "./pages/Make.tsx";
import { Window } from "./pages/Window.tsx";
import { Workshop } from "./pages/Workshop.tsx";
import { Link, match, useLocation } from "./router.tsx";
import "./styles.css";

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
  return (
    <>
      {!bare && (
        <nav className="nav">
          <Link to="/" className="wordmark">Onesie</Link>
          <div className="nav-links">
            <Link to="/window">Gifts</Link>
            <Link to="/make" className="btn btn-small">Make a gift</Link>
          </div>
        </nav>
      )}
      <main className={bare ? "main main-bare" : "main"}>{page}</main>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
