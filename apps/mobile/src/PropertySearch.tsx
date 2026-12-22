import { useState, type FormEvent } from "react";
import {
  BEDROOM_OPTIONS,
  BUDGET_OPTIONS,
  PROPERTY_TYPE_OPTIONS,
  type PropertySearchMode,
  type PropertySearchMode as SharedSearchMode,
} from "@truestay/types";
import {
  ChevronDownIcon,
  FilterIcon,
  MapPinIcon,
  SearchIcon,
} from "./icons";
import {
  HOME_SEARCH_MODES,
  PROPERTY_SEARCH_MODE_LABELS,
  type HomeSearchMode,
} from "./navigation";

export type PropertySearchModeValue = SharedSearchMode;

type PropertySearchProps = {
  idPrefix: string;
  mode: PropertySearchModeValue;
  onModeChange: (mode: HomeSearchMode) => void;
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
  autoFocusQuery?: boolean;
};

export function isHomeSearchMode(value: PropertySearchModeValue): value is HomeSearchMode {
  return (HOME_SEARCH_MODES as readonly string[]).includes(value);
}

/**
 * Mobile property search layout mirroring web's shared search component.
 * Rent / Buy / Commercial tabs are the single purpose switcher.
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
  autoFocusQuery = false,
}: PropertySearchProps) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filtersId = `${idPrefix}-search-filters`;

  return (
    <form className="hp-search" onSubmit={onSubmit}>
      <div className="hp-search-tabs" role="group" aria-label="Choose property search type">
        {HOME_SEARCH_MODES.map((option) => (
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
            autoFocus={autoFocusQuery}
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
          <select
            id={`${idPrefix}-property-type`}
            value={mode === "commercial" ? "commercial" : propertyType}
            onChange={(event) => onPropertyTypeChange(event.target.value)}
            disabled={mode === "commercial"}
          >
            <option value="all">Any type</option>
            {PROPERTY_TYPE_OPTIONS.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="hp-search-select">
          <label htmlFor={`${idPrefix}-bedrooms`}>Bedrooms</label>
          <select
            id={`${idPrefix}-bedrooms`}
            value={bedrooms}
            onChange={(event) => onBedroomsChange(event.target.value)}
          >
            <option value="all">Any beds</option>
            {BEDROOM_OPTIONS.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="hp-search-select">
          <label htmlFor={`${idPrefix}-budget`}>Maximum budget</label>
          <select
            id={`${idPrefix}-budget`}
            value={maxPrice}
            onChange={(event) => onMaxPriceChange(event.target.value)}
          >
            <option value="">Any budget</option>
            {BUDGET_OPTIONS.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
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

export type { PropertySearchMode };
