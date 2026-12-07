export default function Home() {
  return (
    <main className="home">
      <header className="header">
        <a className="logo" href="/">TrueStay</a>

        <nav aria-label="Main navigation">
          <a href="#buy">Buy</a>
          <a href="#rent">Rent</a>
          <a href="#commercial">Commercial</a>
        </nav>

        <a className="login" href="#login">Login / Sign up</a>
      </header>

      <section className="hero">
        <p className="eyebrow">YOUR NEXT HOME STARTS HERE</p>
        <h1>Find a place you can call home.</h1>
        <p className="description">
          Discover properties, connect with agents and make your next move
          with confidence.
        </p>

        <div className="search">
          <input
            type="search"
            placeholder="Enter a city, area or neighbourhood"
            aria-label="Search by location"
          />
          <button type="button">Search properties</button>
        </div>
      </section>
    </main>
  );
}
