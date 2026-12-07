export default function App() {
  return (
    <main className="mobile-home">
      <header>
        <a className="mobile-logo" href="/">TrueStay</a>
        <button className="menu-button" aria-label="Open menu">
          ☰
        </button>
      </header>

      <section className="mobile-hero">
        <p className="eyebrow">FIND YOUR NEXT HOME</p>
        <h1>A better way to find where you belong.</h1>
        <p>
          Discover properties, connect with agents and make your next move
          with confidence.
        </p>

        <input
          type="search"
          placeholder="Search city or neighbourhood"
          aria-label="Search location"
        />

        <button className="search-button" type="button">
          Search properties
        </button>
      </section>
    </main>
  );
}
