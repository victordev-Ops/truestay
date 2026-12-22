import {
  AlertIcon,
  ArrowRightIcon,
  BoltIcon,
  CheckIcon,
  GlobeIcon,
  KeyIcon,
  MoreIcon,
  PhoneIcon,
  ReceiptIcon,
  ShieldIcon,
  TvIcon,
  WifiIcon,
} from "./icons";
import type { NavigationHandler } from "./discovery-feed";

const services = [
  {
    id: "rent",
    title: "Rent payments",
    description: "Rent obligations and payment records, pending final provider and settlement terms.",
    icon: KeyIcon,
  },
  {
    id: "airtime",
    title: "Airtime",
    description: "Top up mobile airtime for any supported network.",
    icon: PhoneIcon,
  },
  {
    id: "mobile-data",
    title: "Mobile data",
    description: "Buy data bundles for supported networks.",
    icon: WifiIcon,
  },
  {
    id: "electricity",
    title: "Electricity",
    description: "Pay electricity bills and keep the receipt.",
    icon: BoltIcon,
  },
  {
    id: "cable-tv",
    title: "Cable TV",
    description: "Renew TV subscriptions in one place.",
    icon: TvIcon,
  },
  {
    id: "internet",
    title: "Internet",
    description: "Pay internet and broadband subscriptions.",
    icon: GlobeIcon,
  },
  {
    id: "other",
    title: "Other utilities",
    description: "More household and property-related bills.",
    icon: MoreIcon,
  },
] as const;

const steps = [
  {
    title: "Choose a service",
    copy: "Select the bill you want to pay and enter the required account or meter details.",
  },
  {
    title: "Confirm the provider",
    copy: "TrueStay will show only providers connected to the live payment integration.",
  },
  {
    title: "Pay and keep the record",
    copy: "A receipt and transaction reference are stored once the provider confirms payment.",
  },
];

export function BillsView({ onNavigate }: { onNavigate: NavigationHandler }) {
  return (
    <>
      <section className="module-hero">
        <div className="section-inner module-hero-inner">
          <div>
            <p className="eyebrow">RENT &amp; BILL PAYMENTS</p>
            <h1>Rent and household bills, in one verified record.</h1>
            <p>
              Rent obligations, airtime, mobile data, electricity, cable TV and internet
              subscriptions will sit alongside your property activity on TrueStay.
            </p>
          </div>
          <span className="module-hero-icon" aria-hidden="true">
            <ReceiptIcon width={34} height={34} />
          </span>
        </div>
      </section>

      <section className="module-content section-inner">
        <div className="module-status-banner" role="status">
          <span className="module-status-icon" aria-hidden="true">
            <AlertIcon width={20} height={20} />
          </span>
          <div>
            <strong>Rent and utility payments are not live yet.</strong>
            <p>
              No payment provider is connected in this environment. TrueStay will only display
              providers and services that the backend actually supports, and the final rent
              payment and settlement arrangement is still unresolved.
            </p>
          </div>
        </div>

        <div className="module-section-heading">
          <p className="eyebrow">PLANNED SERVICES</p>
          <h2>What the rent and bills hub will cover</h2>
          <p>
            Each service will follow the same verified payment flow: provider confirmation, stored
            references and a clear receipt.
          </p>
        </div>

        <div className="module-card-grid">
          {services.map((service) => {
            const ServiceIcon = service.icon;
            return (
              <article className="module-card" id={service.id} key={service.id}>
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
            <h2>A verified payment, not just a successful screen.</h2>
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
              <ShieldIcon width={24} height={24} />
            </span>
            <h2>Built on the same trust rules</h2>
            <ul>
              <li>
                <CheckIcon width={16} height={16} />
                Payment status is confirmed by the backend.
              </li>
              <li>
                <CheckIcon width={16} height={16} />
                Provider references are stored and reconciled.
              </li>
              <li>
                <CheckIcon width={16} height={16} />
                No transaction is marked paid from a client-side action.
              </li>
            </ul>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate({ view: "signup" })}
            >
              Create a TrueStay account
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
            Discover properties
          </button>
        </div>
      </section>
    </>
  );
}
