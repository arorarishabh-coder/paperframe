import Link from "next/link";
import ui from "../app/ui.module.css";

export const metadata = { title: "Privacy policy · Paperframe" };

const UPDATED = "October 4, 2026";

/**
 * Paperframe's privacy policy. Keep it in step with what the code does (docs/CONTRACTS.md): every
 * data source, processor and retention rule here must be true. Contact: PRIVACY_CONTACT_EMAIL.
 */
export default function Privacy() {
  const contact = process.env.PRIVACY_CONTACT_EMAIL;
  return (
    <main style={{ maxWidth: 720, margin: "0 auto", padding: "40px 16px 64px" }}>
      <div className={ui.page}>
        <section>
          <h1 className={ui.title}>Privacy policy</h1>
          <p className={ui.lede}>Last updated {UPDATED}.</p>
        </section>

        <Section title="What Paperframe is">
          <p>
            Paperframe is a private, invite-only service that draws pages for an e-ink picture frame (calendar, notes, photos, weather, drive times, news) and lets you set it up from
            this web app. Only people the owner has invited can sign in.
          </p>
        </Section>

        <Section title="What we collect and why">
          <ul>
            <li>
              <strong>Your account:</strong> your email address and name from Google sign-in, to know it&apos;s you.
            </li>
            <li>
              <strong>What you add:</strong> settings (city, time zone, page choices), photos, notes and drawings (including ones family members post through your family link),
              portfolio holdings you enter, saved places for drive times, and, if you use the iPhone shortcut, last night&apos;s sleep times and one Reminders list.
            </li>
            <li>
              <strong>Medicines:</strong> if you use the Medicines page, the names, doses, times and notes you enter for your family and which doses were ticked.
              Only your account can see them; they are never sent to an AI service and never shown on family links. Removing a medicine deletes its tick history.
            </li>
            <li>
              <strong>Your frame:</strong> a device identifier, when it last checked in, and the pages drawn for it.
            </li>
          </ul>
        </Section>

        <Section title="Google Calendar">
          <p>
            If you choose <em>Connect Google Calendar</em>, Paperframe asks Google for read-only access to your calendars (<code>calendar.readonly</code>) and your email address. We
            read the list of your calendars and, for the calendars you switch on, each event&apos;s title, time and location from one day ago to two weeks ahead, about every 15
            minutes. We use them only to show your events on your frame and in this app. We never create, change or delete events.
          </p>
          <p>
            Google gives us a token so we can keep reading your calendar; it is stored encrypted and never shown in the app. Calendar data is not used for advertising, is not
            sold, is not shared with anyone else, and is not sent to any AI service.
          </p>
          <p>
            Paperframe&apos;s use and transfer to any other app of information received from Google APIs will adhere to the{" "}
            <a href="https://developers.google.com/terms/api-services-user-data-policy">Google API Services User Data Policy</a>, including the Limited Use requirements.
          </p>
        </Section>

        <Section title="Microsoft 365 (Outlook)">
          <p>
            If you choose <em>Connect Microsoft 365</em>, Paperframe reads your calendars the same way (read-only, <code>Calendars.Read</code>).
          </p>
          <p>
            Only if you also turn on <em>Email tasks</em> (and allow <code>Mail.Read</code>), about every 30 minutes we read up to 40 inbox emails from the last two days (not
            Outlook&apos;s &quot;Other&quot; tab): the sender, subject, Outlook&apos;s short preview (about 255 characters) and whether each is read, flagged or important. These
            are sent to Anthropic&apos;s Claude AI to pick out what you need to do. We store only the resulting short task list, never your emails. We never send, change or delete
            email.
          </p>
        </Section>

        <Section title="Charles Schwab">
          <p>
            If you choose <em>Connect Schwab</em>, Paperframe asks Schwab for read-only access to your accounts. About every hour we read your positions (symbol, number of
            shares, average cost) and save them as your portfolio holdings, labelled with only the last three digits of the account number. We don&apos;t store full account
            numbers or balances, and we never place trades or move money. Schwab&apos;s sign-in token is stored encrypted and expires after 7 days; <em>Disconnect</em> deletes
            it and the synced holdings.
          </p>
        </Section>

        <Section title="Services that process data for us">
          <ul>
            <li>
              <strong>Supabase</strong> (database, file storage, sign-in) and <strong>Vercel</strong> (hosting), in the United States.
            </li>
            <li>
              <strong>Anthropic (Claude)</strong>: writes the weather line, short news summaries, photo captions (it sees the photo) and, if you turn it on, the email task list.
              Anthropic doesn&apos;t use this data to train its models.
            </li>
            <li>
              <strong>Google Maps Routes</strong>: your saved addresses, to get drive times. <strong>Open-Meteo</strong>: your city&apos;s coordinates, for weather and air
              quality. <strong>Finnhub</strong> and <strong>Yahoo Finance</strong>: ticker symbols only, for prices. News comes from public news feeds.{" "}
              <strong>Wikipedia</strong> (On this day): only today&apos;s date, once a day for everyone; nothing about you. The night sky is worked out on our server from your
              city&apos;s coordinates, and words, idioms and poems come from fixed lists, so they send nothing anywhere.
            </li>
          </ul>
          <p>We don&apos;t sell personal data or use it for advertising.</p>
        </Section>

        <Section title="Keeping and deleting data">
          <ul>
            <li>Calendar events are replaced at every refresh and cover only the next two weeks. Disconnecting an account deletes its token, calendars, events and email tasks at once.</li>
            <li>Turning email tasks off deletes the task list at once.</li>
            <li>Notes leave the frame when they expire or you remove them; past notes you don&apos;t save are deleted after 90 days.</li>
            <li>
              <em>Settings → Delete account</em> deletes your account and everything above. You can also remove Paperframe&apos;s access at{" "}
              <a href="https://myaccount.google.com/permissions">myaccount.google.com/permissions</a> (Google) or myapps.microsoft.com / account.live.com/consent/Manage
              (Microsoft).
            </li>
          </ul>
        </Section>

        <Section title="Security">
          <p>
            Data travels over HTTPS. Each person can read only their own data (enforced in the database). Sign-in tokens for connected accounts are encrypted at rest. Frames sign
            in with their own device key, not your account.
          </p>
        </Section>

        <Section title="Children">
          <p>Paperframe isn&apos;t directed at children under 13, and accounts are for adults the owner invites.</p>
        </Section>

        <Section title="Contact">
          <p>{contact ? <>Questions or requests: <a href={`mailto:${contact}`}>{contact}</a>.</> : <>Questions or requests: contact the person who invited you to Paperframe.</>}</p>
          <p>
            <Link href="/">Paperframe home</Link>
          </p>
        </Section>
      </div>
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={ui.card}>
      <h2 className={ui.cardTitle}>{title}</h2>
      <div className={ui.help} style={{ display: "grid", gap: 10, maxWidth: "70ch" }}>
        {children}
      </div>
    </section>
  );
}
