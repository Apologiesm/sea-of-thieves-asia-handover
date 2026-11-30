import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { PaperDefs } from "@/components/paper/paper-defs";
import { JOIN_CTA } from "@/lib/content/site-config";

export const metadata: Metadata = {
  title: "About Sea of Thieves Asia",
  description: "A community built by pirates, for pirates, across the Asian seas.",
};

const RESOURCES = [
  {
    title: "Guides & Resources",
    body: "Tips, tricks, and knowledge from experienced pirates.",
  },
  {
    title: "Latest News",
    body: "Stay updated with the latest from the Sea of Thieves world.",
  },
  {
    title: "Events & Tournaments",
    body: "Join our regular events and compete with fellow pirates.",
  },
  {
    title: "Community Leaderboard",
    body: "See who is making waves in our community.",
  },
  {
    title: "Pirate Academy",
    body: "Learn the ropes and become a legend of the seas.",
  },
] as const;

const PRINCIPLES = [
  {
    title: "Good company",
    body: "Sail with people who make the voyage worth remembering.",
  },
  {
    title: "Fair play",
    body: "Respect the crew, the contest, and the seas we share.",
  },
  {
    title: "Shared adventure",
    body: "The best stories are the ones we write together.",
  },
] as const;

const TONES = [
  "paper-panel--teal",
  "paper-panel--slate",
  "paper-panel--tan",
  "paper-panel--gallery",
  "paper-panel--event",
] as const;

export default function AboutPage() {
  return (
    <div className="sot-about">
      <PaperDefs />

      <section className="about-hero" aria-labelledby="about-title">
        <div className="about-hero__media">
          <Image
            src="/media/sot-galleon.jpg"
            alt="A galleon anchored off a palm-covered island at sunrise."
            fill
            priority
            sizes="100vw"
            className="about-hero__image"
          />
        </div>
        <div className="about-hero__wash" aria-hidden="true" />
        <div className="sot-shell about-hero__inner">
          <p className="sot-eyebrow">ABOUT SEA OF THIEVES ASIA</p>
          <h1 id="about-title">Welcome to Sea of Thieves Asia</h1>
          <p className="about-hero__lead">
            A community built by pirates, for pirates.
          </p>
          <div className="about-hero__actions">
            <a
              href={JOIN_CTA.linkValue}
              target="_blank"
              rel="noreferrer noopener"
              className="about-button about-button--paper"
            >
              Join the Discord <span aria-hidden="true">↗</span>
            </a>
            <Link href="/events" className="about-button about-button--quiet">
              Explore events
            </Link>
          </div>
        </div>
      </section>

      <main className="about-main">
        <div className="sot-shell">
          <article className="paper-panel paper-panel--event about-intro">
            <div className="about-intro__heading">
              <p className="paper-eyebrow">WELCOME ABOARD</p>
              <h2>Built by pirates, for pirates.</h2>
              <span className="about-rule" aria-hidden="true" />
              <p className="about-intro__aside">
                One community across the Asian seas.
              </p>
            </div>
            <div className="about-intro__copy">
              <p>
                We are a community built by pirates, for pirates. Whether you are a
                veteran captain or a new sailor, you will find a place here.
              </p>
              <p>
                Our crews sail together, share stories, and make every voyage
                memorable.
              </p>
              <p>
                We believe in good company, fair play, and the simple joy of setting
                sail with friends. So whether you are looking for adventure,
                companionship, or just a good tale, welcome aboard.
              </p>
            </div>
          </article>

          <section className="about-section" aria-labelledby="about-resources">
            <header className="about-section__head">
              <p className="sot-eyebrow">THE SHIP&apos;S STORES</p>
              <h2 id="about-resources">Everything a pirate needs</h2>
              <p>
                The tools, stories, and crew to keep your next voyage moving.
              </p>
            </header>
            <div className="about-resources">
              {RESOURCES.map((resource, index) => (
                <article
                  key={resource.title}
                  className={`paper-panel ${TONES[index % TONES.length]} about-resource`}
                >
                  <span className="about-resource__index">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h3>{resource.title}</h3>
                  <p>{resource.body}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="about-section" aria-labelledby="about-crew">
            <article className="paper-panel paper-panel--news about-crew">
              <div className="about-crew__copy">
                <p className="paper-eyebrow">THE CREW</p>
                <h2 id="about-crew">More than just a crew</h2>
                <p>
                  From weekly events to spontaneous adventures, there is always
                  something happening on the seas. Our community is built on shared
                  experiences, mutual respect, and a love for the game.
                </p>
                <p>
                  We celebrate victories together, learn from defeats, and always keep
                  sailing forward. Whether you are here for the battles, the treasures,
                  or the friendships, you will find it all here.
                </p>
              </div>
              <div className="about-crew__principles">
                {PRINCIPLES.map((principle, index) => (
                  <div className="about-principle" key={principle.title}>
                    <span>{String(index + 1).padStart(2, "0")}</span>
                    <div>
                      <h3>{principle.title}</h3>
                      <p>{principle.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </article>
          </section>

          <section className="paper-panel paper-panel--gallery about-quote" aria-labelledby="about-community">
            <span className="about-quote__mark" aria-hidden="true">“</span>
            <div className="about-quote__copy">
              <p className="paper-eyebrow">ONE COMMUNITY, COUNTLESS ADVENTURES</p>
              <h2 id="about-community">The sea is calling — answer it.</h2>
              <p>
                No matter where you sail from, you are part of something bigger. Our
                community spans across Asia, bringing together pirates from all walks
                of life. We share the same seas, the same stories, and the same love
                for adventure. So hoist your sails, raise your flag, and join us on
                the horizon.
              </p>
            </div>
            <p className="about-quote__credit">The Sea of Thieves Asia crew</p>
          </section>

          <section className="paper-panel paper-panel--tan about-cta" aria-labelledby="about-join">
            <p className="paper-eyebrow">YOUR CREW IS WAITING</p>
            <h2 id="about-join">Set sail with us today.</h2>
            <p>
              Join our community and become part of the legend. Whether you are a
              seasoned captain or a first-time sailor, there is a place for you on
              our crew. The seas are vast, the adventures are endless, and the best
              stories are the ones we share together.
            </p>
            <div className="about-cta__actions">
              <a
                href={JOIN_CTA.linkValue}
                target="_blank"
                rel="noreferrer noopener"
                className="about-button about-button--paper"
              >
                Join the Discord <span aria-hidden="true">↗</span>
              </a>
              <Link href="/events" className="about-button about-button--quiet">
                Explore events
              </Link>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}