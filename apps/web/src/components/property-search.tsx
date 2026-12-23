"use client";

import { useState, type FormEvent } from "react";
import { ChevronDownIcon, FilterIcon, MapPinIcon, SearchIcon } from "@/components/icons";
import { CustomSelect } from "@/components/custom-select";
import {
  BEDROOM_OPTIONS,
  BUDGET_OPTIONS,
  PROPERTY_TYPE_OPTIONS,
} from "@/lib/property-options";

export type PropertySearchMode = "rent" | "sale" | "commercial";
export type PropertySearchModeValue = PropertySearchMode | "all";

export const PROPERTY_SEARCH_MODES: PropertySearchMode[] = ["rent", "sale", "commercial"];

export const PROPERTY_SEARCH_MODE_LABELS: Record<PropertySearchMode, string> = {
  rent: "Rent",
  sale: "Buy",
  commercial: "Commercial",
};

type PropertySearchProps = {
  idPrefix: string;
  mode: PropertySearchModeValue;
  onModeChange: (mode: PropertySearchMode) => void;
  query: string;
  onQueryChange: (value: string) => void;
  propertyType: string;
  onPropertyTypeChange: (value: string) => void;
  bedrooms: string;
  onBedroomsChange: (value: string) => void;
  maxPrice: string;
  onMaxPriceChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onQueryFocus?: () => void;
  onClear?: () => void;
  hasActiveFilters?: boolean;
};

/**
 * Shared property search layout used by the home page and the properties page.
 *
 * The top Rent / Buy / Commercial tabs are the single purpose switcher; there
 * is no secondary purpose filter below the search bar.
 */
export function PropertySearch({
  idPrefix,
  mode,
  onModeChange,
  query,
  onQueryChange,
  propertyType,
  onPropertyTypeChange,
  bedrooms,
  onBedroomsChange,
  maxPrice,
  onMaxPriceChange,
  onSubmit,
  onQueryFocus,
  onClear,
  hasActiveFilters = false,
}: PropertySearchProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = `${idPrefix}-search-filters`;

  return (
    <form className="hp-search" onSubmit={onSubmit}>
      <div className="hp-search-tabs" role="group" aria-label="Choose property search type">
        {PROPERTY_SEARCH_MODES.map((option) => (
          <button
            key={option}
            type="button"
            className={mode === option ? "active" : ""}
            aria-pressed={mode === option}
            onClick={() => onModeChange(option)}
          >
            {PROPERTY_SEARCH_MODE_LABELS[option]}
          </button>
        ))}
      </div>

      <div className="hp-search-bar">
        <div className="hp-search-field">
          <MapPinIcon width={18} height={18} />
          <label className="sr-only" htmlFor={`${idPrefix}-location`}>
            City, area or estate
          </label>
          <input
            id={`${idPrefix}-location`}
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onFocus={onQueryFocus}
            placeholder="City, area or estate"
            autoComplete="off"
          />
        </div>
        <button className="hp-search-submit" type="submit">
          <SearchIcon width={17} height={17} />
          Search
        </button>
        <button
          className="hp-filter-toggle"
          type="button"
          aria-expanded={filtersOpen}
          aria-controls={filtersId}
          onClick={() => setFiltersOpen((current) => !current)}
        >
          <FilterIcon width={17} height={17} />
          Filters
          <ChevronDownIcon
            className={filtersOpen ? "is-open" : ""}
            width={15}
            height={15}
          />
        </button>
      </div>

      <div
        className={`hp-search-filters ${filtersOpen ? "is-open" : ""}`}
        id={filtersId}
        hidden={!filtersOpen}
      >
        <div className="hp-search-select">
          <label htmlFor={`${idPrefix}-property-type`}>Property type</label>
          <CustomSelect
            id={`${idPrefix}-property-type`}
            ariaLabel="Property type"
            value={mode === "commercial" ? "commercial" : propertyType}
            onChange={onPropertyTypeChange}
            disabled={mode === "commercial"}
            options={[
              { value: "all", label: "Any type" },
              ...PROPERTY_TYPE_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              })),
            ]}
          />
        </div>

        <div className="hp-search-select">
          <label htmlFor={`${idPrefix}-bedrooms`}>Bedrooms</label>
          <CustomSelect
            id={`${idPrefix}-bedrooms`}
            ariaLabel="Bedrooms"
            value={bedrooms}
            onChange={onBedroomsChange}
            options={[
              { value: "all", label: "Any beds" },
              ...BEDROOM_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              })),
            ]}
          />
        </div>

        <div className="hp-search-select">
          <label htmlFor={`${idPrefix}-budget`}>Maximum budget</label>
          <CustomSelect
            id={`${idPrefix}-budget`}
            ariaLabel="Maximum budget"
            value={maxPrice}
            onChange={onMaxPriceChange}
            options={[
              { value: "", label: "Any budget" },
              ...BUDGET_OPTIONS.map((option) => ({
                value: option.value,
                label: option.label,
              })),
            ]}
          />
        </div>

        {onClear && hasActiveFilters && (
          <button type="button" className="hp-search-clear" onClick={onClear}>
            Clear filters
          </button>
        )}
      </div>
    </form>
  );
}
