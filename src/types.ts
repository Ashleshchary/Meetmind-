export type Priority = "high" | "medium" | "low";

export type NavPage =
  | "meeting"
  | "tasks"
  | "memory"
  | "digest"
  | "insights"
  | "linkedin"
  | "chat"
  | "voice"
  | "studio"
  | "maps"
  | "scene3d"
  | "game";

export interface TaskItem {
  id: string;
  title: string;
  owner: string;
  deadline: string;
  priority: Priority;
  done: boolean;
  meeting: string;
  created: string;
}

export interface DecisionItem {
  id: string;
  text: string;
  meeting: string;
  date: string;
}

export interface MeetingRecord {
  id: string;
  title: string;
  date: string;
  taskCount: number;
  decisionCount: number;
  summary: string;
  speakers: string[];
}

export interface ConflictItem {
  id: string;
  newDecision: string;
  earlierDecision: string;
  reason: string;
}

export interface DraftTask {
  id: string;
  selected: boolean;
  title: string;
  owner: string;
  deadline: string;
  priority: Priority;
}

export interface DraftDecision {
  id: string;
  selected: boolean;
  text: string;
}

export interface MeetingDraft {
  title: string;
  summary: string;
  speakers: string[];
  tasks: DraftTask[];
  decisions: DraftDecision[];
  conflicts: ConflictItem[];
}

export interface ToastMessage {
  id: string;
  title: string;
  tone: "neutral" | "success" | "error";
}

export interface GroundingLink {
  title: string;
  uri: string;
  kind: "web" | "maps";
  snippets?: string[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "model";
  text: string;
  model?: string;
  groundingMode?: "none" | "search" | "maps";
  links?: GroundingLink[];
  timestamp: string;
}

export interface SavedVenue {
  id: string;
  placeId?: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  note?: string;
}
