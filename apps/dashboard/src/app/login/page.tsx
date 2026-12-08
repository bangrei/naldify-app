export default function LoginPage() {
  return (
    <>
      <h1>Login</h1>
      <p className="lede">
        GitHub OAuth for ops users will land here. For now this is a placeholder
        so routing and layout are in place.
      </p>
      <div className="panel">
        <button type="button" className="btn btn-primary" disabled>
          Continue with GitHub (coming soon)
        </button>
        <p className="meta" style={{ marginTop: "1rem", marginBottom: 0 }}>
          Stub only — no OAuth client, sessions, or cookies yet.
        </p>
      </div>
    </>
  );
}
