export type Channel =
  | "whatsapp"
  | "instagram"
  | "messenger"
  | "tiktok"
  | "trainerize"
  | "email"
  | "texts"
  /** Answers from the client's GainsTalk check-in link. */
  | "checkin"
  /** Messages on the client's own GainsTalk page: works with no Meta app at all. */
  | "portal";

/** GainsTalk's own channels, which don't depend on any outside app. */
export type OwnChannel = "checkin" | "portal";
/** Outside apps clients message from. */
export type AppChannel = Exclude<Channel, OwnChannel>;

export type Angle = "soft" | "mid" | "firm";

export interface Handle {
  channel: Channel;
  /** Phone number (digits), email address, or platform user id / username. */
  value: string;
}

export interface Goal {
  id: string;
  title: string;
  target?: string;
  /** 0..1 */
  progress?: number;
  progressLabel?: string;
}

export interface Contact {
  id: string;
  name: string;
  initials: string;
  avatar: string;
  handles: Handle[];
  /** Only contacts marked as clients are ever read. */
  isClient: boolean;
  /** Why we think this is (or isn't) a client. Shown during onboarding. */
  hint?: string;
  since?: string;
  goals: Goal[];
  nextSession?: { when: string; topic: string };
  /** Numbers the client reported in their messages (weight, steps, lifts...), oldest first. */
  stats?: Stat[];
  /** What GainsTalk learned from their messages, in plain English. */
  about?: { summary: string; facts: string[]; updatedAt: string };
  /** The coach brief: computed signals plus short wording, saved until the data changes. */
  brief?: Brief;
  /** A made-up client added with "Try a demo client". Replies to them are never sent. */
  demo?: boolean;
  /** Personal check-in link token (gainstalk.com/checkin/<token>). */
  checkinToken?: string;
  /** The team coach who handles this client. Empty means the team admin does. */
  coachId?: string;
  /** Ways to reach the client that don't depend on any one app (kept even if a channel shuts). */
  email?: string;
  phone?: string;
  /** Two-letter country code ("US", "IN"), set by the coach. Otherwise guessed from a phone number. */
  country?: string;
  /** Last check-in reminder email (ISO), so nobody gets two in one day. */
  remindedAt?: string;
}

/** What a client sent through their check-in link. */
export interface CheckinAnswers {
  weight?: number;
  unit?: "lb" | "kg";
  workouts?: number;
  /** Average daily steps this week. */
  steps?: number;
  sleep?: number;
  energy?: number;
  diet?: number;
  wins?: string;
  struggles?: string;
  /** Answers to the coach's own questions. */
  custom?: { id: string; label: string; kind: CustomQuestionKind; value: string | number; unit?: string }[];
}

export type CustomQuestionKind = "text" | "number" | "scale";

/** The weekly check-in form, as the coach set it up. */
export interface CheckinFormSettings {
  /** Built-in questions that are switched off (all are on by default). */
  off: BuiltinQuestion[];
  /** The coach's own questions, in order. */
  custom: { id: string; label: string; kind: CustomQuestionKind; unit?: string }[];
  /** Check-in day, 0 = Sunday … 6 = Saturday. Clients with an email get a reminder that morning. */
  day?: number;
  reminders?: boolean;
}

export type BuiltinQuestion = "weight" | "workouts" | "steps" | "sleep" | "energy" | "diet" | "wins" | "struggles" | "photos";

export interface Signal {
  key: string;
  level: "warn" | "good" | "info";
  label: string;
  value: string;
  detail: string;
}

export interface Brief {
  status: "check-in" | "on-track" | "steady" | "new";
  text: string;
  signals: Signal[];
  quotes: { text: string; at: string }[];
  basis: { messages: number; numbers: number };
  fingerprint: string;
  updatedAt: string;
  /** "ai" when Claude wrote the sentences, "rules" for the free template. */
  by: "ai" | "rules";
}


export interface Stat {
  id: string;
  /** Stable key for grouping, e.g. "weight", "body_fat", "steps", "squat". */
  kind: string;
  label: string;
  value: number;
  unit: string;
  at: string;
  sourceMessageId: string;
}

export type MessageStatus = "needs_reply" | "replied" | "skipped" | "info";

export interface Drafts {
  soft: string;
  mid: string;
  firm: string;
  talkingPoints: string[];
  basedOn: string[];
  source: "ai" | "demo";
}

export interface Message {
  id: string;
  clientId: string;
  channel: Channel;
  direction: "in" | "out";
  text: string;
  at: string;
  status: MessageStatus;
  /** The platform's own id for this message (webhook retries are ignored). */
  externalId?: string;
  imageUrl?: string;
  audioUrl?: string;
  drafts?: Drafts;
  /** Check-in drafts for clients who went quiet. */
  nudgeDrafts?: Drafts;
  repliedWith?: string;
  /** Came from a Channels test button. Replies to it are never really sent. */
  demo?: boolean;
  /** Outgoing only: how the reply left GainsTalk, and why the app couldn't send it. */
  sentVia?: "api" | "manual" | "demo";
  sendError?: string;
  /** Incoming only: already scanned for stats like weight. */
  statsChecked?: boolean;
  /** Check-in answers, when this came from the client's check-in link. */
  checkin?: CheckinAnswers;
  /** Progress photos sent with a check-in (upload file names). */
  photos?: string[];
  /** Who sent an outgoing reply (a coach's id), when someone on the team did. */
  sentBy?: string;
}

export interface CoachPromise {
  id: string;
  clientId: string;
  text: string;
  due?: string;
  done: boolean;
  createdAt: string;
  sourceMessageId?: string;
}

export type WinType = "quote" | "shot" | "question";
export type Permission = "none" | "asked" | "yes";

export interface Win {
  id: string;
  type: WinType;
  clientId?: string;
  text: string;
  /** For screenshots: the coach's reply. For questions: a note. */
  note?: string;
  count?: number;
  permission: Permission;
  createdAt: string;
  sourceMessageId?: string;
}

export interface StyleSettings {
  noEmDashes: boolean;
  casual: boolean;
  matchEmoji: boolean;
  signOff: boolean;
  defaultAngle: Angle;
  /** Texts the coach pasted so drafts learn their voice. */
  samples: string[];
}

/** People who messaged a connected channel but are not on the client list.
 *  Only name + handle are kept. Message content is never stored. */
export interface PendingContact {
  id: string;
  name: string;
  handle: Handle;
  firstSeen: string;
  /** From the coach's WhatsApp Business app contacts, not a message: listed under Clients → From WhatsApp, not on Today. */
  fromContacts?: boolean;
}

export interface TeamSettings {
  /** Add "– <coach name>" to the end of replies sent by team coaches. */
  signReplies: boolean;
  /** Coaches can open clients who aren't theirs, view only. Off: those are hidden. */
  coachesSeeAllClients: boolean;
}

export interface Settings {
  onboarded: boolean;
  coachName: string;
  /** Team rules, set by the team admin. */
  team?: TeamSettings;
  apps: Channel[];
  style: StyleSettings;
  forwardingLocalPart: string;
  ignoredCount: number;
  /** IANA zone from the coach's browser, e.g. America/Chicago. */
  timeZone?: string;
  /** The demo clients and messages old databases started with have been removed. */
  samplesCleared?: boolean;
  dedupedReplies?: boolean;
  /** Whether the last Claude call worked, in plain English. */
  aiStatus?: { ok: boolean; at: string; detail: string };
  /** Which Meta server and account id answered for the pasted Instagram token (found by Check connection). */
  igRoute?: { base: string; account: string };
  /** The coach's connected Instagram professional account (Instagram Login). */
  instagram?: { userId: string; username?: string; token: string; expiresAt: string; connectedAt: string };
  /** The coach's connected WhatsApp Business number (Embedded Signup). */
  whatsapp?: WhatsAppConnection;
  /** The weekly check-in form: which questions, the coach's own, and the check-in day. */
  checkinForm?: CheckinFormSettings;
}

/** The person signed in, as far as one loaded copy of the data is concerned. */
export interface Access {
  /** The signed-in person's id, or null when code runs for the team itself (webhooks, check-in links). */
  memberId: string | null;
  role: "admin" | "coach";
  /** Display name for signing replies. */
  name: string;
  /** Client ids this person may reply to and change. Null = all of them. */
  editableClients: Set<string> | null;
}

export interface DB {
  /** Which team this data belongs to. Set when loaded, never saved. */
  teamId?: string;
  /** Who is looking at it and what they may change. Set when loaded, never saved. */
  access?: Access;
  version: number;
  settings: Settings;
  contacts: Contact[];
  messages: Message[];
  promises: CoachPromise[];
  wins: Win[];
  pending: PendingContact[];
  /** Latest webhook calls from Meta, newest first. No message text. */
  webhookLog?: HookEvent[];
  /** Coaches who asked for early access on gainstalk.com/coaches. */
  leads?: Lead[];
}

export interface HookEvent {
  at: string;
  channel: Channel;
  ok: boolean;
  result: string;
}

export interface Lead {
  id: string;
  name: string;
  instagram: string;
  clients: string;
  channel: string;
  at: string;
}

export interface WhatsAppConnection {
  phoneId: string;
  wabaId: string;
  token: string;
  /** "+1 312 555 0142", as Meta shows it. */
  number?: string;
  /** The business name WhatsApp shows clients. */
  name?: string;
  /** The number stays on the WhatsApp Business app on the coach's phone too (coexistence). */
  businessApp: boolean;
  connectedAt: string;
  /** Two-step verification PIN set when GainsTalk registered the number. */
  pin?: string;
  /** When the WhatsApp Business app contacts and past chats were asked for (once each, within 24 hours). */
  contactsSyncAt?: string;
  historySyncAt?: string;
  /** Contacts shared from the WhatsApp Business app so far. */
  contactsShared?: number;
  /** Past messages brought in for clients. */
  historyImported?: number;
}
