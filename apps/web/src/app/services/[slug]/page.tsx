import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  AlertIcon,
  ArrowRightIcon,
  CheckIcon,
  CheckShieldIcon,
} from "@/components/icons";
import { SERVICE_CATEGORIES, findServiceCategory } from "@/lib/service-catalog";

type ServiceParams = { slug: string };

export function generateStaticParams(): ServiceParams[] {
  return SERVICE_CATEGORIES.map((service) => ({ slug: service.id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<ServiceParams>;
}): Promise<Metadata> {
  const { slug } = await params;
  const service = findServiceCategory(slug);

  if (!service) {
    return { title: "Service not found | TrueStay" };
  }

  return {
    title: `${service.label} services | TrueStay`,
    description: service.summary,
  };
}

export default async function ServiceCategoryPage({
  params,
}: {
  params: Promise<ServiceParams>;
}) {
  const { slug } = await params;
  const service = findServiceCategory(slug);

  if (!service) {
    notFound();
  }

  const ServiceIcon = service.icon;

  return (
    <main className="home module-page">
      <SiteHeader />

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
            <Link className="btn btn-primary" href="/signup">
              Join as an artisan
              <ArrowRightIcon width={18} height={18} />
            </Link>
          </aside>
        </div>

        <div className="module-back-row">
          <Link className="btn btn-secondary" href="/services">
            All home services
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
