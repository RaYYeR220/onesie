export type TechComfort = "barely" | "gets-by" | "tinkerer";

export interface Answers {
  recipient: string;
  relationship: string;
  loves: string;
  snag: string;
  inJoke?: string;
  tech: TechComfort;
  giver: string;
  note?: string;
}

export interface Spec {
  title: string;
  purpose: string;
  features: string[];
  examples: string[];
  accent: string;
}

export type BuildState =
  | "queued"
  | "starting"
  | "building"
  | "deploying"
  | "checking"
  | "ready"
  | "failed";

export interface Step {
  title: string;
  message?: string;
}

/** One agent session: the first build, or a later alteration. */
export interface Build {
  id: string;
  kind: "make" | "alteration";
  request?: string;
  state: BuildState;
  queuedAt: number;
  startedAt?: number;
  doneAt?: number;
  sessionId?: string;
  currentTask?: string;
  steps: Step[];
  deployUrl?: string;
  summary?: string;
  credits?: number;
  error?: string;
}

export interface Gift {
  id: string;
  createdAt: number;
  answers: Answers;
  spec: Spec;
  runId?: string;
  builds: Build[];
  /** The deploy the recipient sees: the newest build that passed the check. */
  liveUrl?: string;
  alterationsLeft: number;
  showInWindow: boolean;
  giverTokenHash: string;
  recipientKeyHash: string;
}

/** What anyone holding the gift link may see. */
export interface PublicGift {
  id: string;
  createdAt: number;
  recipient: string;
  giver: string;
  relationship: string;
  note?: string;
  spec: Spec;
  builds: Build[];
  liveUrl?: string;
  alterationsLeft: number;
  queuePosition: number | null;
}

export interface Job {
  key: string;
  giftId: string;
  buildId: string;
  queuedAt: number;
}

export interface Active {
  giftId: string;
  buildId: string;
  runId?: string;
  startedAt: number;
}

export interface RunSnapshot {
  state: string;
  currentTask?: string;
  previewState?: string;
  latestDeployUrl?: string;
  session?: {
    id: string;
    state: string;
    steps: Step[];
    deployUrl?: string;
    result?: string;
    credits?: number;
    pendingInteractions: { refId: string; questions: number }[];
  };
}
