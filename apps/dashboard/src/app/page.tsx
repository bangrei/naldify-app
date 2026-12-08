import Link from "next/link";

export default function HomePage() {
  return (
    <>
      <h1>Control plane</h1>
      <p className="lede">
        Local MVP dashboard stub. Connect sites, trigger deploys, and manage
        domains once the API and GitHub App are wired.
      </p>
      <div className="panel">
        <p style={{ margin: "0 0 1rem" }}>
          Auth, live logs, and real GitHub installs are not implemented yet.
        </p>
        <Link className="btn btn-primary" href="/sites">
          View sites
        </Link>
      </div>
    </>
  );
}
