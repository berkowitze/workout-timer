// Every sentence here describes something the app does. When that changes, change this too,
// and the date.

import { useEffect, type ReactNode } from "react";
import { Page } from "../ui/Page";

const UPDATED = "December 31, 2026";
const CONTACT = "hello@countdown.fit";

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-2xl">{title}</h2>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function List({ children }: { children: ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

function Out({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a className="link font-semibold" href={to} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

const Contact = () => (
  <a className="link font-semibold" href={`mailto:${CONTACT}`}>
    {CONTACT}
  </a>
);

export default function Privacy() {
  useEffect(() => {
    document.title = "Privacy at Countdown";
    return () => {
      document.title = "Countdown";
    };
  }, []);

  return (
    <Page>
      <h1 className="display text-5xl sm:text-6xl">Privacy</h1>
      <p className="mt-3 text-soft">Last changed {UPDATED}</p>
      <p className="mt-4 text-lg">
        What you type to build a workout is sent to one or two AI companies, so leave out anything
        you wouldn't want to share, such as your name or medical details. There are no ads, no
        outside trackers, and nothing about you is sold.
      </p>

      <Part title="What's kept">
        <List>
          <li>
            <b>What you type</b> to build or change a workout, and the workout that came back. It's
            also used to find and fix the ones that come out wrong.
          </li>
          <li>
            <b>Workouts you run:</b> the steps, when you started, how far you got and how long it
            took.
          </li>
          <li>
            <b>Visits:</b> the day and time, and which site or shared workout brought you here. Not
            which page of that site, and not what you searched for. If your browser sends a Global
            Privacy Control or Do Not Track signal, visits aren't recorded.
          </li>
          <li>
            <b>If you make an account:</b> your email address, a scrambled form of your password,
            and the workouts you save. If you use Google to sign in, Google's ID for you is kept
            instead of a password.
          </li>
          <li>
            <b>If the app crashes:</b> the error, the page it happened on and your type of browser.
          </li>
          <li>
            <b>To stop abuse:</b> how many times you've used the AI, and a scrambled form of your
            internet address.
          </li>
        </List>
        <p>
          Without an account, this is stored under a random code that your browser keeps. If you
          sign in later on the same browser, it moves into your account.
        </p>
      </Part>

      <Part title="Who else handles it">
        <List>
          <li>
            <Out to="https://www.anthropic.com/legal/privacy">Anthropic</Out> turns what you type
            into a workout. If it's slow, unavailable or gets it wrong,{" "}
            <Out to="https://openai.com/policies/privacy-policy/">OpenAI</Out> is sent the same
            thing, so sometimes both get it. They're sent what you typed, earlier requests about the
            same workout and the workout you're changing, but not your email address.
          </li>
          <li>
            OpenAI is also sent the names of exercises the app doesn't recognize, to find
            instructions that match.
          </li>
          <li>
            <Out to="https://railway.com/legal/privacy">Railway</Out> runs the server and the
            database. Like any host, it sees your internet address when you connect.
          </li>
          <li>
            <Out to="https://resend.com/legal/privacy-policy">Resend</Out> delivers password reset
            emails and crash reports.
          </li>
          <li>
            <Out to="https://policies.google.com/privacy">Google</Out>, if you sign in with it, or
            if you open instructions that include a YouTube video.
          </li>
        </List>
        <p>
          The person who runs Countdown can see what's stored, to keep it working and improve it.
        </p>
      </Part>

      <Part title="What other people can see">
        <p>
          Your workouts are private until you share one. Then anyone with the link can see its name
          and steps, and if you list it under Community, anyone can find it. Neither says who made
          it.
        </p>
      </Part>

      <Part title="What's stored in your browser">
        <p>
          One cookie keeps you signed in, and another is used briefly while you sign in with Google.
          Your browser also remembers your settings, the workout you're working on and the random
          code above. None of it follows you to other sites.
        </p>
      </Part>

      <Part title="How long it's kept">
        <List>
          <li>
            Visits are deleted after a year, and scrambled internet addresses after about a month.
          </li>
          <li>
            Everything else in your account is kept until you delete the account. Choose Delete
            account from the account menu. That removes your account, saved workouts, history,
            visits and what you typed, straight away. If someone else has run a workout you shared,
            a copy stays in their history with nothing to say it was yours.
          </li>
          <li>
            Deleting a single workout takes it out of your library and stops its link working, but
            it's still stored until you delete your account, because your history refers to it.
          </li>
          <li>
            Without an account, what you typed and ran has no set end date yet. To have it deleted,
            sign in on the same browser first, which moves it into your account, then delete the
            account.
          </li>
          <li>
            Backups, and copies held by the companies above, can last a while longer. Names of
            unrecognized exercises are kept as a plain list that isn't linked to anyone.
          </li>
        </List>
      </Part>

      <Part title="Questions">
        <p>
          To ask about your data, or for a copy of it, email <Contact />. If this page changes, the
          date at the top changes with it.
        </p>
      </Part>
    </Page>
  );
}
