import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  CheckShieldIcon,
  WrenchIcon,
} from "./icons";
import { SERVICE_CATEGORY_COPY, findServiceCategoryCopy } from "@truestay/types";
import { SERVICE_CATEGORY_ICONS } from "./service-icons";
import type { NavigationHandler } from "./discovery-feed";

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

export function ServicesView({ onNavigate }: { onNavigate: NavigationHandler }) {
  return (
    <>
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
          {SERVICE_CATEGORY_COPY.map((service) => {
            const ServiceIcon = SERVICE_CATEGORY_ICONS[service.id];
            return (
              <a
                className="module-card"
                href={`/services/${service.id}`}
                key={service.id}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate({ view: "service", id: service.id });
                }}
              >
                <span className="module-card-icon" aria-hidden="true">
                  <ServiceIcon width={22} height={22} />
                </span>
                <div>
                  <h3>{service.label}</h3>
                  <p>{service.summary}</p>
                </div>
                <span className="module-card-status">Planned</span>
              </a>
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
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate({ view: "signup" })}
            >
              Join as an artisan
              <ArrowRightIcon width={18} height={18} />
            </button>
          </aside>
        </div>

        <div className="module-back-row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate({ view: "home" })}
          >
            Back to TrueStay home
          </button>
          <button
            type="button"
            className="btn btn-text"
            onClick={() => onNavigate({ view: "properties" })}
          >
            Browse properties instead
          </button>
        </div>
      </section>
    </>
  );
}

export function ServiceCategoryView({
  id,
  onNavigate,
}: {
  id: string;
  onNavigate: NavigationHandler;
}) {
  const service = findServiceCategoryCopy(id);
  if (!service) {
    return (
      <section className="module-content section-inner">
        <p className="feed-message feed-error">Service category not found.</p>
        <div className="module-back-row">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onNavigate({ view: "services" })}
          >
            All home services
          </button>
        </div>
      </section>
    );
  }

  const ServiceIcon = SERVICE_CATEGORY_ICONS[service.id];

  return (
    <>
      <section className="module-hero module-hero-services">
        <div className="section-inner module-hero-inner">
          <div>
            <p className="eyebrow">HOME SERVICES · {service.label.toUpperCase()}</p>
            <h1>{service.label} help for your property.</h1>
            <p>{service.summary}</p>
          </div>
          <span className="module-hero-icon" aria-hidden="true">
            <ServiceIcon width={34} height={34} />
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
              {service.label} requests, artisan profiles and payouts are still being connected.
              You can create an account now and choose the artisan role during onboarding.
            </p>
          </div>
        </div>

        <div className="module-section-heading">
          <p className="eyebrow">WHAT THIS COVERS</p>
          <h2>{service.label} requests on TrueStay</h2>
          <p>{service.description}</p>
        </div>

        <div className="module-split">
          <div>
            <p className="eyebrow">HOW IT WILL WORK</p>
            <h2>One category, one clear request.</h2>
            <div className="module-steps">
              <div className="module-step">
                <span className="module-step-number" aria-hidden="true">
                  1
                </span>
                <div>
                  <h3>Describe the {service.label.toLowerCase()} job</h3>
                  <p>Share the property details, location and the work you need done.</p>
                </div>
              </div>
              <div className="module-step">
                <span className="module-step-number" aria-hidden="true">
                  2
                </span>
                <div>
                  <h3>Review an eligible artisan</h3>
                  <p>
                    Compare service profiles and reviews where available. Artisan eligibility is
                    reviewed separately from identity.
                  </p>
                </div>
              </div>
              <div className="module-step">
                <span className="module-step-number" aria-hidden="true">
                  3
                </span>
                <div>
                  <h3>Keep the record</h3>
                  <p>Communicate and keep the agreed service record in your TrueStay account.</p>
                </div>
              </div>
            </div>
          </div>

          <aside className="module-side-card">
            <span className="module-side-icon" aria-hidden="true">
              <CheckShieldIcon width={24} height={24} />
            </span>
            <h2>Trust rules stay the same</h2>
            <ul>
              <li>
                <CheckIcon width={16} height={16} />
                Identity verification does not automatically approve an artisan.
              </li>
              <li>
                <CheckIcon width={16} height={16} />
                Reviews are tied to eligible completed service interactions.
              </li>
              <li>
                <CheckIcon width={16} height={16} />
                No payment is marked complete from a client-side action.
              </li>
            </ul>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate({ view: "signup" })}
            >
              Join as an artisan
              <ArrowRightIcon width={18} height={18} />
            </button>
          </aside>
        </div>

        <div className="module-back-row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onNavigate({ view: "services" })}
          >
            All home services
          </button>
          <button
            type="button"
            className="btn btn-text"
            onClick={() => onNavigate({ view: "properties" })}
          >
            Browse properties instead
          </button>
        </div>
      </section>
    </>
  );
}
