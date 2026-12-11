import type { Metadata } from "next";
import Link from "next/link";
import { LogoMark } from "@/components/Logo";
import { googleReady } from "@/lib/google";
import LiveDemo from "./LiveDemo";
import VisitTracker from "./VisitTracker";

export const metadata: Metadata = {
  title: "GainsTalk: keep track of your clients' progress from your DMs",
  description:
    "For online coaches on Instagram and WhatsApp. Every weight, workout and promise from your chats lands on each client's profile, and your reply is drafted. You tap send.",
};

/*
 * Landing page for solo online coaches. The first thing on it is a live demo:
 * type a client message, watch it become a client profile and a drafted reply.
 */
const css = `
.lp{--ink:#16183A;--paper:#F3F4F9;--muted:#4D5170;--line:rgba(22,24,58,.12);--mark:#6FE3B4;
  --grad:linear-gradient(110deg,#16c6b0 0%,#14a8e6 50%,#2f86ff 100%);font-family:var(--text);color:var(--ink);background:var(--paper);min-height:100vh}
.lp a{color:inherit}
.lp h1,.lp h2,.lp h3{font-family:var(--display);margin:0;letter-spacing:-.02em}
.lp-wrap{max-width:1120px;margin:0 auto;padding-left:20px;padding-right:20px}
.lp-btn{display:inline-flex;align-items:center;justify-content:center;gap:10px;min-height:52px;padding:0 24px;border-radius:16px;font-weight:700;font-size:16px;text-decoration:none;border:0;cursor:pointer;font-family:inherit;white-space:nowrap}
.lp-btn:focus-visible,.lp textarea:focus-visible,.lp button:focus-visible{outline:3px solid #2f86ff;outline-offset:3px}
.lp-primary{background:var(--grad);color:var(--ink)!important;box-shadow:0 10px 24px rgba(20,168,230,.3)}
.lp-primary:hover{filter:brightness(.95)}
.lp-ghost{background:transparent;color:#fff!important;border:1px solid rgba(255,255,255,.28)}
.lp-quiet{background:#fff;color:var(--ink)!important;border:1px solid var(--line)}

/* Hero: dark, with the live demo */
.lp-top{background:var(--ink);color:#fff;border-radius:0 0 40px 40px;padding-bottom:64px}
.lp-nav{display:flex;align-items:center;justify-content:space-between;gap:12px;padding-top:18px;padding-bottom:18px}
.lp-logo{display:flex;align-items:center;gap:10px;font-family:var(--display);font-weight:800;font-size:21px;text-decoration:none;color:#fff}
.lp-login{color:#fff!important;font-weight:700;text-decoration:none;padding:12px}
.lp-hero{padding-top:36px}
.lp-hero h1{font-size:clamp(36px,5.6vw,68px);line-height:1.02;font-weight:800;max-width:16ch}
.lp-lead{font-size:clamp(17px,1.6vw,20px);line-height:1.6;color:#C9CBE3;margin:20px 0 0;max-width:36em}
.lp-ctas{display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.lp-free{font-size:14px;color:#A7AACB}

/* Live demo */
.ld{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:28px;margin:44px 0 32px;align-items:start}
.ld-input{background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:28px;padding:22px}
.ld-label{display:block;font-weight:700;font-size:15px;color:#fff;margin-bottom:10px}
.ld-text{width:100%;box-sizing:border-box;min-height:120px;resize:vertical;border-radius:18px;border:0;padding:14px 16px;font:inherit;font-size:17px;line-height:1.5;color:var(--ink);background:#fff}
.ld-chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.ld-chip{min-height:40px;padding:0 14px;border-radius:12px;border:1px solid rgba(255,255,255,.25);background:transparent;color:#fff;font:inherit;font-weight:600;font-size:14px;cursor:pointer}
.ld-chip[aria-pressed="true"]{background:#fff;color:var(--ink)}
.ld-note{margin:12px 0 0;font-size:13px;color:#A7AACB}
.ld-out{display:flex;flex-direction:column;gap:14px}
.ld-bubble{align-self:flex-start;max-width:92%;background:#fff;color:var(--ink);border-radius:22px 22px 22px 6px;padding:12px 16px}
.ld-from{display:block;font-size:12px;font-weight:700;color:var(--muted);margin-bottom:4px}
.ld-bubble p{margin:0;font-size:16px;line-height:1.5;min-height:24px}
.ld-bubble mark{background:linear-gradient(transparent 55%,var(--mark) 55%);color:inherit}
.ld-card{background:#fff;color:var(--ink);border-radius:26px;padding:18px;box-shadow:0 24px 50px rgba(0,0,0,.28)}
.ld-head{display:flex;gap:12px;align-items:center}
.ld-head b{display:block;font-family:var(--display);font-size:19px}
.ld-head span{font-size:13px;color:var(--muted)}
.ld-av{width:42px;height:42px;border-radius:50%;background:#FFE1CC;color:#7A3B12;display:grid;place-items:center;font-weight:800;font-size:14px;flex:none}
.ld-rows{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:8px;margin:14px 0 0}
.ld-row{background:#F1F3F8;border-radius:14px;padding:10px 12px;animation:ld-pop .3s ease}
.ld-row dt{font-size:12px;color:var(--muted)}
.ld-row dd{margin:2px 0 0;font-family:var(--display);font-weight:800;font-size:19px}
.ld-row dd.ld-rnote{font-family:var(--text);font-weight:600;font-size:12px;color:#0E7A57}
.ld-empty{margin:14px 0 0;font-size:14px;color:var(--muted)}
.ld-draft{margin-top:12px;border:1.5px dashed #9DD8F2;border-radius:16px;padding:12px 14px}
.ld-draft span{font-size:12px;font-weight:700;color:#0B78BE}
.ld-draft p{margin:4px 0 10px;font-size:15px;line-height:1.5}
.ld-actions{display:flex;gap:8px;justify-content:flex-end}
.ld-actions i{font-style:normal;font-weight:700;font-size:14px;padding:8px 14px;border-radius:12px;background:#F1F3F8}
.ld-actions .ld-send{background:var(--grad)}
@keyframes ld-pop{from{opacity:0;transform:translateY(4px)}}
@media (prefers-reduced-motion:reduce){.ld-row{animation:none}}

/* Comparison */
.lp-sec{padding-top:72px}
.lp-sec h2,.lp-close h2{font-size:clamp(28px,3.6vw,44px);line-height:1.08;font-weight:800}
.lp-sec > p{font-size:18px;line-height:1.6;color:var(--muted);margin:12px 0 0;max-width:40em}
.lp-scroll{overflow-x:auto;margin-top:28px;border-radius:24px;background:#fff;border:1px solid var(--line)}
.lp-cmp{border-collapse:collapse;width:100%;min-width:760px;font-size:15px}
.lp-cmp th,.lp-cmp td{padding:14px 16px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
.lp-cmp tr:last-child td,.lp-cmp tr:last-child th{border-bottom:0}
.lp-cmp thead th{font-family:var(--display);font-size:15px;font-weight:800;background:#F7F8FB}
.lp-cmp thead th.lp-us{background:var(--ink);color:#fff}
.lp-cmp tbody th{font-weight:600;width:26%;position:sticky;left:0;background:#fff}
.lp-cmp td.lp-us{background:#F1FAFE;font-weight:700}
.lp-y,.lp-n,.lp-p{display:inline-flex;align-items:flex-start;gap:6px;line-height:1.4}
.lp-y::before{content:"";flex:none;width:18px;height:18px;margin-top:1px;border-radius:50%;background:#16c6b0 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2316183A' stroke-width='3.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 12.5l4 4L18 8'/%3E%3C/svg%3E") center/12px no-repeat}
.lp-n{color:#7C809C}
.lp-n::before{content:"";flex:none;width:18px;height:18px;margin-top:1px;border-radius:50%;background:#ECEDF3 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%237C809C' stroke-width='3' stroke-linecap='round'%3E%3Cpath d='M7 12h10'/%3E%3C/svg%3E") center/12px no-repeat}
.lp-p{color:#5B4A00}
.lp-p::before{content:"";flex:none;width:18px;height:18px;margin-top:1px;border-radius:50%;background:#FFE7A3}
.lp-cmpnote{font-size:14px;color:var(--muted);margin:12px 0 0;line-height:1.5}

/* FAQ */
.lp-ask{margin:24px 0 0;font-size:17px;line-height:1.6;color:var(--muted)}
.lp-ask a{color:#0B78BE;font-weight:700}
.lp-faq{margin-top:24px;border-top:1px solid var(--line)}
.lp-faq details{border-bottom:1px solid var(--line)}
.lp-faq summary{list-style:none;cursor:pointer;padding:20px 40px 20px 0;font-family:var(--display);font-weight:700;font-size:clamp(18px,1.8vw,21px);position:relative}
.lp-faq summary::-webkit-details-marker{display:none}
.lp-faq summary::after{content:"+";position:absolute;right:4px;top:16px;font-size:28px;font-weight:400;color:#0B78BE}
.lp-faq details[open] summary::after{content:"−"}
.lp-faq summary:focus-visible{outline:3px solid #2f86ff;outline-offset:2px}
.lp-faq .lp-a{padding:0 0 22px;font-size:17px;line-height:1.65;color:var(--muted);max-width:44em}
.lp-faq .lp-a p{margin:0 0 10px}

/* Close */
.lp-close{background:#fff;border-radius:36px;padding:48px clamp(20px,5vw,56px);margin-bottom:28px;margin-top:72px}
.lp-close p{font-size:18px;line-height:1.6;color:var(--muted);margin:14px 0 24px;max-width:38em}
.lp-trust{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-top:32px;padding-top:24px;border-top:1px solid var(--line)}
.lp-trust div{font-size:15px;line-height:1.5;color:var(--muted)}
.lp-trust b{display:block;color:var(--ink);font-size:16px;margin-bottom:2px}
.lp-foot{display:flex;flex-wrap:wrap;gap:20px;justify-content:space-between;padding-top:12px;padding-bottom:40px;color:var(--muted);font-size:14px}
.lp-foot nav{display:flex;gap:18px}

@media (max-width:860px){
  .ld{grid-template-columns:1fr}
  .lp-trust{grid-template-columns:1fr}
}
`;

type Cell = { v: "y" | "n" | "p"; t: string };
const y = (t: string): Cell => ({ v: "y", t });
const n = (t = "No"): Cell => ({ v: "n", t });
const p = (t: string): Cell => ({ v: "p", t });

/** GainsTalk, Instagram and WhatsApp auto-replies, Google Forms, Trainerize. Checked December 2026. */
const COMPARE: { row: string; cells: [Cell, Cell, Cell, Cell] }[] = [
  {
    row: "Clients keep using the apps they already have",
    cells: [
      y("Instagram, WhatsApp, texts, email"),
      y("Yes"),
      y("A link they open"),
      n("They install the Trainerize app"),
    ],
  },
  {
    row: "Picks up weight, sleep and steps from their messages",
    cells: [
      y("Yes, from every chat"),
      n(),
      n("Only what they type in the form"),
      n("They log it in the app"),
    ],
  },
  {
    row: "A profile per client with history and charts",
    cells: [y("Yes"), n(), p("A row in a spreadsheet"), y("Yes")],
  },
  {
    row: "Remembers what you promised each client",
    cells: [y("Yes, with reminders"), n(), n(), n()],
  },
  {
    row: "Tells you who has gone quiet",
    cells: [y("Yes, with a message ready"), n(), n(), p("Scheduled nudges")],
  },
  {
    row: "Replies written for this client",
    cells: [
      y("Drafted from their history, you tap send"),
      p("The same saved text for everyone"),
      n(),
      p("Scheduled auto-messages"),
    ],
  },
  {
    row: "Weekly check-ins",
    cells: [
      y("A link, answers go onto their charts"),
      n(),
      p("Answers land in a sheet you read"),
      y("In the app"),
    ],
  },
  {
    row: "Workout programs and meal plans",
    cells: [n("Not yet: keep your current tool"), n(), n(), y("Yes")],
  },
  {
    row: "Price",
    cells: [
      y("Free in early access"),
      y("Free"),
      y("Free"),
      p("From $10/mo for 2 clients, $50/mo for 15"),
    ],
  },
];

const FAQS: { q: string; a: string[] }[] = [
  {
    q: "I already use Instagram and WhatsApp auto-replies. Why would I need this?",
    a: [
      "Auto-replies send the same saved text to everyone: a greeting, an away message, an answer to a common question. They don't know that Maya weighed in at 184, missed leg day, or that you promised her a meal plan.",
      "GainsTalk reads each client's messages, keeps their profile up to date, and drafts a reply for that client. You check it and tap send. Keep your auto-replies for strangers asking your prices; use GainsTalk for the clients who pay you.",
    ],
  },
  {
    q: "Instagram and WhatsApp have their own AI now. Isn't that enough?",
    a: [
      "Meta's business AI answers common questions for your account: prices, hours, how to sign up. It's built for people who don't know you yet.",
      "It doesn't keep a profile for each client you coach, chart their weigh-ins, remember what you promised them, or tell you who's gone quiet. That's what GainsTalk does, and the reply it drafts sounds like you, for that client.",
    ],
  },
  {
    q: "I use Trainerize. Should I switch?",
    a: [
      "No need. Trainerize is built for programs, workout logging and meal plans inside its app, and it's good at that.",
      "But most clients still text you on Instagram or WhatsApp, and that's where weigh-ins, excuses and your promises get lost. GainsTalk covers those chats, so use both. If you mainly pay for Trainerize to message clients and run check-ins, GainsTalk can do that without asking clients to install another app.",
    ],
  },
  {
    q: "My clients fill in a Google Form every week. What's different?",
    a: [
      "A form gives you a spreadsheet you still have to read, compare week to week, and match with what clients told you in DMs. It won't tell you who didn't fill it in.",
      "GainsTalk's check-in link puts the answers straight onto each client's profile and charts, next to their messages, and shows you who's missing this week. Clients still just tap a link.",
    ],
  },
  {
    q: "I do check-ins on Zoom calls. Where does this fit?",
    a: [
      "Keep the calls. GainsTalk puts everything a client has told you since the last call on one page, so you start the call knowing where they are. Between calls, it catches what they text you, so nothing waits a week.",
    ],
  },
  {
    q: "It looks like a lot to learn. How long does setup take?",
    a: [
      "About five minutes: connect Instagram, then tick which chats are clients. After that, the Today screen shows only the clients who need you. You don't have to set anything else up.",
    ],
  },
  {
    q: "I only have a few clients. Is it worth it?",
    a: [
      "That's the best time to start. DMs and spreadsheets usually start breaking down at around 8 to 10 clients, and it's easier to have every client's history in one place before that happens than after.",
    ],
  },
  {
    q: "Does it reply to my clients by itself?",
    a: [
      "No. GainsTalk drafts the reply and you decide: send it, edit it, or record a voice note. Nothing goes out without your tap.",
    ],
  },
  {
    q: "Do my clients have to download anything?",
    a: [
      "No. They keep messaging you where they already do. Check-ins and their own page open from a link in any browser.",
    ],
  },
  {
    q: "What if Instagram or WhatsApp change their rules?",
    a: [
      "Your clients' profiles, history and check-ins live in your GainsTalk account, not in those apps. Every client also has their own page to message you and check in, and you keep their email and phone, so you can always reach them.",
    ],
  },
  {
    q: "Is my clients' data private?",
    a: [
      "Yes. Each account's data is kept separate and only you (and coaches you add) can see it. Client messages are never used to train AI models, and you can delete your data at any time.",
    ],
  },
  {
    q: "What does it cost?",
    a: [
      "It's free while GainsTalk is in early access. If paid plans come later, you'll hear well before anything changes, and you can export your data or leave at any time.",
    ],
  },
];

const Mark = ({ c }: { c: Cell }) => <span className={`lp-${c.v}`}>{c.t}</span>;

export default function CoachesPage() {
  const google = googleReady();
  const start = google ? "/api/auth/google" : "/signup";
  const startLabel = google ? "Start free with Google" : "Start free";
  // Where coaches can reach you directly. Set CONTACT_EMAIL in Vercel; the line stays hidden until then.
  const contact = process.env.CONTACT_EMAIL?.trim();

  return (
    <div className="lp">
      <style dangerouslySetInnerHTML={{ __html: css }} />
      <VisitTracker />

      <div className="lp-top">
        <header className="lp-wrap lp-nav">
          <Link href="/coaches" className="lp-logo">
            <LogoMark size={34} variant="dark" />
            GainsTalk
          </Link>
          <Link href="/login" className="lp-login" data-track="login">
            Log in
          </Link>
        </header>

        <section
          className="lp-wrap lp-hero"
          aria-labelledby="hero-h"
          data-section="hero"
        >
          <h1 id="hero-h">
            Your clients text you their progress. GainsTalk keeps track of it.
          </h1>
          <p className="lp-lead">
            For online coaches on Instagram and WhatsApp. Every weight, workout
            and promise from your chats lands on the right client&apos;s
            profile, and your reply is drafted. Try it:
          </p>
          <div data-section="demo">
            <LiveDemo />
          </div>
          <div className="lp-ctas">
            <a
              href={start}
              className="lp-btn lp-primary"
              data-track={google ? "google" : "start_free"}
              data-visit=""
            >
              {startLabel}
            </a>
            {google && (
              <a
                href="/signup"
                className="lp-btn lp-ghost"
                data-track="email_signup"
                data-visit=""
              >
                Use email instead
              </a>
            )}
            <span className="lp-free">
              Free while we&apos;re in early access.
            </span>
          </div>
        </section>
      </div>

      <main>
        <section
          className="lp-wrap lp-sec"
          aria-labelledby="cmp-h"
          data-section="compare"
        >
          <h2 id="cmp-h">How it compares</h2>
          <p>
            What coaches use today, side by side. GainsTalk doesn&apos;t replace
            your workout app. It covers the conversations around it.
          </p>
          <div
            className="lp-scroll"
            role="region"
            aria-label="Comparison table, scrolls sideways on small screens"
            tabIndex={0}
          >
            <table className="lp-cmp">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sr-only">Feature</span>
                  </th>
                  <th scope="col" className="lp-us">
                    GainsTalk
                  </th>
                  <th scope="col">Instagram &amp; WhatsApp auto-replies</th>
                  <th scope="col">Google Forms</th>
                  <th scope="col">Trainerize</th>
                </tr>
              </thead>
              <tbody>
                {COMPARE.map((r) => (
                  <tr key={r.row}>
                    <th scope="row">{r.row}</th>
                    {r.cells.map((c, i) => (
                      <td key={i} className={i === 0 ? "lp-us" : undefined}>
                        <Mark c={c} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="lp-cmpnote">
            Trainerize prices from trainerize.com, December 2026. Features
            change, so check each product before you decide.
          </p>
        </section>

        <section
          className="lp-wrap lp-sec"
          aria-labelledby="faq-h"
          data-section="faq"
        >
          <h2 id="faq-h">Questions coaches ask</h2>
          <div className="lp-faq">
            {FAQS.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <div className="lp-a">
                  {f.a.map((para) => (
                    <p key={para}>{para}</p>
                  ))}
                </div>
              </details>
            ))}
          </div>
          {contact && (
            <p className="lp-ask">
              Still have a question?{" "}
              <a
                href={`mailto:${contact}?subject=Question%20about%20GainsTalk`}
                data-track="contact"
              >
                Email me at {contact}
              </a>
              . I read every message.
            </p>
          )}
        </section>

        <section
          className="lp-wrap"
          aria-labelledby="close-h"
          data-section="close"
        >
          <div className="lp-close">
            <h2 id="close-h">New, and free while it&apos;s early</h2>
            <p>
              GainsTalk is being built with a small group of online coaches.
              Join now and it&apos;s free, and what you ask for shapes what gets
              built next.
            </p>
            <div className="lp-ctas">
              <a
                href={start}
                className="lp-btn lp-primary"
                data-track={google ? "google" : "start_free"}
                data-visit=""
              >
                {startLabel}
              </a>
              <Link
                href="/login"
                className="lp-btn lp-quiet"
                data-track="login"
              >
                Log in
              </Link>
            </div>
            <div className="lp-trust">
              <div>
                <b>Nothing sends without you</b>Every reply waits for your tap.
              </div>
              <div>
                <b>Never used to train AI</b>Your clients&apos; messages stay
                private to your account.
              </div>
              <div>
                <b>Clients can always reach you</b>Each one has their own page,
                whatever an app changes.
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="lp-wrap lp-foot" data-section="end">
        <span>GainsTalk</span>
        <nav aria-label="Legal">
          <Link href="/about">About</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/data-deletion">Data deletion</Link>
        </nav>
      </footer>
    </div>
  );
}
