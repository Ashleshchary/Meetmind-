export interface SampleTranscript {
  id: string;
  label: string;
  title: string;
  note: string;
  transcript: string;
}

export const SAMPLE_TRANSCRIPTS: SampleTranscript[] = [
  {
    id: "launch-planning",
    label: "Sample 1: Launch planning",
    title: "Product launch planning",
    note: "Initial kickoff with owners, deadlines, and brand decisions.",
    transcript: [
      "Asha: We agreed to launch the new website on Friday.",
      "Rahul: I will finish the landing page by Wednesday.",
      "Maya: I will test the payment flow by Thursday.",
      "Asha: Rahul, please share the final design today.",
      "Maya: We decided to use the blue brand theme.",
      "Rahul: I will send the design link by 5 PM today.",
    ].join("\n"),
  },
  {
    id: "launch-followup",
    label: "Sample 2: Follow-up (tests conflict check)",
    title: "Launch readiness sync",
    note: "Approve Sample 1 first, then run this to test cross-meeting conflict detection.",
    transcript: [
      "Asha: Given the payment gateway delay, we decided to postpone the website launch to next Tuesday instead of Friday.",
      "Maya: Also, after accessibility testing, we agreed to switch from the blue brand theme to a high-contrast slate theme.",
      "Dev: I will run the final load test on Monday morning.",
      "Rahul: I will update the hero copy and QA checklist by Friday at 3 PM.",
      "Asha: Maya, please send the revised release notes to support by Monday.",
    ].join("\n"),
  },
];
