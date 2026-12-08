import { CreateSiteForm } from "@/components/CreateSiteForm";

export default function NewSitePage() {
  return (
    <>
      <h1>Connect site</h1>
      <p className="lede">
        Create a site record linked to a GitHub repo. Installations from the
        GitHub App can be attached later via API.
      </p>
      <div className="panel">
        <CreateSiteForm />
      </div>
    </>
  );
}
