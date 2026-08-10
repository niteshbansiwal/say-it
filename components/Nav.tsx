import Link from "next/link";

/**
 * Deliberately almost nothing. The homepage is one button, and a nav bar
 * competing with it would be the first thing to cut.
 */
export default function Nav() {
  return (
    <header className="masthead">
      <Link href="/" className="wordmark">
        Say <em>It</em>
      </Link>
      <a className="nav-links" href="/api/export">
        Download records
      </a>
    </header>
  );
}
