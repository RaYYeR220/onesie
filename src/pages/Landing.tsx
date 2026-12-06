import { Link } from "../router.tsx";

/** Placeholder until the hero direction is chosen. */
export function Landing() {
  return (
    <section className="landing">
      <h1>One size fits one.</h1>
      <p className="muted">
        Describe someone you love. A Netlify agent builds them a tiny app made only for them, while you watch. They unwrap it, use it,
        and ask for changes in their own words.
      </p>
      <div className="row">
        <Link to="/make" className="btn btn-primary">Make a gift</Link>
        <Link to="/window" className="btn">Open a gift</Link>
      </div>
      <p className="faint small">Built live by Netlify Agent Runners · every gift is a real deploy</p>
    </section>
  );
}
