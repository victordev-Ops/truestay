import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  AlertIcon,
  ArrowRightIcon,
  BoltIcon,
  BuildingIcon,
  CheckIcon,
  CheckShieldIcon,
  HomeIcon,
  MoreIcon,
  PlusIcon,
  WrenchIcon,
} from "@/components/icons";

export const metadata: Metadata = {
  title: "Home services | TrueStay",
  description:
    "Find trusted artisans for plumbing, electrical repairs, painting, cleaning, carpentry and home installations on TrueStay.",
};

const services = [
  { title: "Plumbing", description: "Leaks, fittings, pipes and water systems.", icon: WrenchIcon },
  { title: "Electrical repairs", description: "Wiring, fixtures, faults and safety checks.", icon: BoltIcon },
  { title: "Painting & finishing", description: "Interior and exterior painting, touch-ups and finishes.", icon: HomeIcon },
  { title: "Cleaning", description: "Deep cleaning, move-in and move-out cleaning.", icon: BuildingIcon },
  { title: "Carpentry & repairs", description: "Furniture, doors, cabinets and general repairs.", icon: PlusIcon },
  { title: "Installations", description: "Fittings, appliances and property improvements.", icon: MoreIcon },
];

const steps = [
  {
    title: "Describe the job",
    copy: "Choose a service category and share the property details and work needed.",
  },
  {
    title: "Review the artisan",
    copy: "Compare service profiles, categories, location and reviews where available.",
  },
  {
    title: "Arrange the visit",
    copy: "Communicate, agree the work and keep the service record in your TrueStay account.",
  },
];

export default function ServicesPage() {
  return (
    <main className="home module-page">
      <SiteHeader />

      <section className="module-hero module-hero-services">
        <div className="section-inner module-hero-inner">
          <div>
            <p className="eyebrow">HOME SERVICES</p>
            <h1>Trusted artisans for the work home needs.</h1>
            <p>
              Find skilled professionals for maintenance, repairs and improvements, then keep the
              conversation and service record in one place.
            </p>
          </div>
          <span className="module-hero-icon" aria-hidden="true">
            <WrenchIcon width={34} height={34} />
          </span>
        </div>
      </section>

      <section className="module-content section-inner">
        <div className="module-status-banner" role="status">
          <span className="module-status-icon" aria-hidden="true">
            <AlertIcon width={20} height={20} />
          </span>
          <div>
            <strong>The artisan marketplace is not live yet.</strong>
            <p>
              Artisan profiles, service requests and payouts are still being connected. You can
              create an account now and choose the artisan role during onboarding.
            </p>
          </div>
        </div>

        <div className="module-section-heading">
          <p className="eyebrow">SERVICE CATEGORIES</p>
          <h2>Help for everyday property life</h2>
          <p>
            Service categories are planned around the maintenance and repair needs property owners
            and tenants raise most often.
          </p>
        </div>

        <div className="module-card-grid">
          {services.map((service) => {
            const ServiceIcon = service.icon;
            return (
              <article className="module-card" key={service.title}>
                <span className="module-card-icon" aria-hidden="true">
                  <ServiceIcon width={22} height={22} />
                </span>
                <div>
                  <h3>{service.title}</h3>
                  <p>{service.description}</p>
                </div>
                <span className="module-card-status">Planned</span>
              </article>
            );
          })}
        </div>

        <div className="module-split">
          <div>
            <p className="eyebrow">HOW IT WILL WORK</p>
            <h2>A clear request, a real profile, a recorded job.</h2>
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
          </div>

          <aside className="module-side-card">
            <span className="module-side-icon" aria-hidden="true">
              <CheckShieldIcon width={24} height={24} />
            </span>
            <h2>Verification stays separate</h2>
            <ul>
              <li>
                <CheckIcon width={16} height={16} />
                Identity verification does not automatically approve an artisan.
              </li>
              <li>
                <CheckIcon width={16} height={16} />
                Artisan eligibility is reviewed separately from identity.
              </li>
              <li>
                <CheckIcon width={16} height={16} />
                Reviews are tied to eligible completed service interactions.
              </li>
            </ul>
            <Link className="btn btn-primary" href="/signup">
              Join as an artisan
              <ArrowRightIcon width={18} height={18} />
            </Link>
          </aside>
        </div>

        <div className="module-back-row">
          <Link className="btn btn-secondary" href="/#home">
            Back to TrueStay home
          </Link>
          <Link className="btn btn-text" href="/#available-properties">
            Browse properties instead
          </Link>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
