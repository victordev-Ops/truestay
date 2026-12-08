import type { Metadata } from "next";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { PropertiesClient } from "./properties-client";

export const metadata: Metadata = {
  title: "Properties for rent and sale | TrueStay",
  description:
    "Search published rentals and properties for sale across Nigeria, including featured and authorization-verified listings.",
};

export default function PropertiesPage() {
  return (
    <main className="home properties-page">
      <SiteHeader />

      <section className="properties-hero">
        <div className="section-inner properties-hero-inner">
          <div>
            <p className="eyebrow">PROPERTY DISCOVERY</p>
            <h1>Find your next property on TrueStay.</h1>
            <p>
              Search rentals and properties for sale, compare locations and keep your property
              journey in one place.
            </p>
          </div>
        </div>
      </section>

      <PropertiesClient />
      <SiteFooter />
    </main>
  );
}
