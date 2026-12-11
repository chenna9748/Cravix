import { Link } from "react-router-dom";
import { foodPhotoCredits } from "../data/foodPhotoCredits.js";

export default function PhotoCreditsPage() {
  return (
    <section className="photo-credits-page">
      <header className="page-title">
        <div>
          <p className="eyebrow">OPEN IMAGE SOURCES</p>
          <h1>Photo <em>credits</em></h1>
          <p>Food photography is stored locally for a fast experience. Each image below links to its source and license.</p>
        </div>
        <Link className="text-link" to="/restaurants">Back to restaurants</Link>
      </header>
      <div className="photo-credits-list">
        {foodPhotoCredits.map((credit) => (
          <article className="photo-credit-card" key={credit.itemId}>
            <img src={credit.image} alt="" loading="lazy" />
            <div>
              <h2>{credit.itemName}</h2>
              <p>{credit.title} · Photo by {credit.artist}</p>
              <p>
                <a href={credit.sourceUrl} target="_blank" rel="noreferrer">Source</a>
                {" · "}
                {credit.licenseUrl
                  ? <a href={credit.licenseUrl} target="_blank" rel="noreferrer">{credit.license}</a>
                  : credit.license}
              </p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
