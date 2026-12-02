import { Compass, Sparkles, UsersRound } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import "./InfoPage.css";

function InfoPage() {
  const { session } = useAuth();

  return (
    <div className="site-page info-page">
      <header className="info-hero">
        <p className="site-eyebrow">A little more about SideQuest</p>
        <h1>Make time for what makes you <span>you.</span></h1>
        <p>
          Your hobbies deserve a place to grow. SideQuest brings
          your interests, projects, and people together in one
          space made for curiosity.
        </p>
        <div className="site-actions">
          <Link className="site-button site-button-primary" to={session ? "/feed" : "/login"}>
            {session ? "Go to your feed" : "Get started"}
          </Link>
          <Link className="site-button info-secondary-button" to="/">
            Explore SideQuest
          </Link>
        </div>
      </header>

      <section className="info-features" aria-labelledby="info-features-heading">
        <p className="site-eyebrow">Find your next thing</p>
        <h2 id="info-features-heading">There’s more fun in doing it together.</h2>
        <div className="info-feature-grid">
          <article className="info-feature-card">
            <Sparkles aria-hidden="true" />
            <h3>Share your progress</h3>
            <p>Show off a finished project or share what you’re working on along the way.</p>
          </article>
          <article className="info-feature-card">
            <Compass aria-hidden="true" />
            <h3>Discover something new</h3>
            <p>Explore projects and communities built around the hobbies you love.</p>
          </article>
          <article className="info-feature-card">
            <UsersRound aria-hidden="true" />
            <h3>Find your people</h3>
            <p>Connect with others who share your interests and find collaborators for your next idea.</p>
          </article>
        </div>
      </section>

      <section className="info-invitation" aria-labelledby="info-invitation-heading">
        <p className="site-eyebrow">Come as you are</p>
        <h2 id="info-invitation-heading">Beginners welcome. Curiosity encouraged.</h2>
        <p>
          Whether you’re trying something for the first time or
          picking up an old favorite, there’s room for your
          next side quest here.
        </p>
        <Link className="site-button site-button-primary" to={session ? "/feed" : "/login"}>
          {session ? "See your feed" : "Join SideQuest"}
        </Link>
      </section>
    </div>
  );
}

export default InfoPage;
