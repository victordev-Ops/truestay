import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  CheckShieldIcon,
  PlusIcon,
} from "@/components/icons";

export const metadata: Metadata = {
  title: "List your property | TrueStay",
  description:
    "List a rental or property for sale on TrueStay. Agents can submit a listing even when the landlord does not have a TrueStay account.",
};

const steps = [
  {
    title: "Create your account",
    copy: "Choose the agent or landlord role during onboarding so listing tools are available to you.",
  },
  {
    title: "Add the property details",
    copy: "Describe the property, set the price and purpose, and add the amenities and media the listing needs.",
  },
  {
    title: "Submit authorization evidence",
    copy: "Show that you are authorized to advertise the property. Identity verification and property authorization are reviewed separately.",
  },
];

export default function ListPropertyPage() {
  return (
    <main className="home module-page">
      <SiteHeader />

      <section className="module-hero">
        <div className="section-inner module-hero-inner">
          <div>
            <p className="eyebrow">LIST YOUR PROPERTY</p>
            <h1>Put your property in front of serious tenants and buyers.</h1>
            <p>
              TrueStay listings separate the person who creates the listing, the property owner and
              the representative authorized to advertise it.
            </p>
          </div>
          <span className="module-hero-icon" aria-hidden="true">
            <PlusIcon width={34} height={34} />
          </span>
        </div>
      </section>

      <section className="module-content section-inner">
        <div className="module-status-banner" role="status">
          <span className="module-status-icon" aria-hidden="true">
            <AlertIcon width={20} height={20} />
          </span>
          <div>
            <strong>Listing tools are not live in this environment yet.</strong>
            <p>
              Create an account now to choose a role. The listing form, media upload and review
              workflow will be enabled once the backend and moderation flows are connected.
            </p>
          </div>
        </div>

        <div className="module-section-heading">
          <p className="eyebrow">HOW LISTING WORKS</p>
          <h2>A listing built on authorization, not just a phone number.</h2>
          <p>
            Agents can submit a listing when the landlord does not have a TrueStay account. The
            owner, the authorized representative and the listing creator are recorded separately.
          </p>
        </div>

        <div className="module-steps">
          {steps.map((step, index) => (
            <div className="module-step" key={step.title}>
              <span className="module-step-number" aria-hidden="true">
                {index + 1}
              </span>
              <div>
                <h3>{step.title}</h3>
                <p>{step.copy}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="module-split">
          <div>
            <p className="eyebrow">WHO CAN LIST</p>
            <h2>Agents and landlords, with clear authorization.</h2>
            <div className="module-card-grid">
              <article className="module-card">
                <span className="module-card-icon" aria-hidden="true">
                  <CheckShieldIcon width={22} height={22} />
                </span>
                <div>
                  <h3>Landlords</h3>
                  <p>List a property you own and keep its management details in one place.</p>
                </div>
              </article>
              <article className="module-card">
                <span className="module-card-icon" aria-hidden="true">
                  <CheckShieldIcon width={22} height={22} />
                </span>
                <div>
                  <h3>Agents</h3>
                  <p>
                    Submit a listing for a landlord who is not registered, with authorization
                    evidence retained.
                  </p>
                </div>
              </article>
            </div>
          </div>

          <aside className="module-side-card">
            <span className="module-side-icon" aria-hidden="true">
              <CheckShieldIcon width={24} height={24} />
            </span>
            <h2>What stays separate</h2>
            <ul>
              <li>
                <CheckIcon width={16} height={16} />
                Identity verification is not proof of property ownership.
              </li>
              <li>
                <CheckIcon width={16} height={16} />
                Property authorization is reviewed on its own.
              </li>
              <li>
                <CheckIcon width={16} height={16} />
                Exact addresses and contact details stay out of public listings.
              </li>
            </ul>
            <Link className="btn btn-primary" href="/signup">
              Create a listing account
              <ArrowRightIcon width={18} height={18} />
            </Link>
          </aside>
        </div>

        <div className="module-back-row">
          <Link className="btn btn-secondary" href="/properties">
            Browse properties
          </Link>
          <Link className="btn btn-text" href="/#home">
            Back to TrueStay home
          </Link>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
