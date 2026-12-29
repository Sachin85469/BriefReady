export const priorityOrder = [
  "conflict", "replyFee", "purpose", "launch", "images", "budget",
  "hostingAndCopy", "signOff", "style", "other",
] as const

export type PriorityGroup = (typeof priorityOrder)[number]
export type FieldGroup = Exclude<PriorityGroup, "conflict" | "replyFee">
export type QuoteImpact = "price" | "timing"

export const fieldReasons: Readonly<Record<FieldGroup, string>> = {
  purpose: "The intended users and their goals guide what the site needs to do.",
  launch: "The release plan depends on settling its scope and timing.",
  images: "Image quantities, responsibilities and licences affect the estimate.",
  budget: "The budget and the number of revisions guide the quote.",
  hostingAndCopy: "Responsibility for hosting and text affects the work to include.",
  signOff: "The approval process determines when the work is complete.",
  style: "A design reference gives the reviewer and designer a common target.",
  other: "This open decision needs clarification before its scope is clear.",
}

function prompt(group: FieldGroup, wording: string, ...quoteImpact: readonly QuoteImpact[]) {
  return { group, wording, quoteImpact } as const
}

// Declaration order breaks source-order ties. A combined field covers a joint
// decision. The narrower fields let callers ask about just the outstanding part.
export const questionBank = {
  purpose: prompt("purpose", "Who will use the site and what should they be able to do?"),
  goal: prompt("purpose", "What should people be able to do on the site?"),
  users: prompt("purpose", "Who will use the site?"),
  launch: prompt("launch", "Which pages and features need to go live, and on what date?", "price", "timing"),
  launchScope: prompt("launch", "Which pages and features should this release include?", "price", "timing"),
  featureScope: prompt("launch", "Which features, if any, should this release include?", "price", "timing"),
  accessTiming: prompt("launch", "Does sign-in belong in the launch version or a later release?", "price", "timing"),
  orderScope: prompt("launch", "Should the site link to an existing order service or include a new order-history page?", "price", "timing"),
  launchDate: prompt("launch", "On what date does the site need to go live?", "timing"),
  images: prompt("images", "Which photos will you send, which should we find and who covers licences?", "price", "timing"),
  imageSupply: prompt("images", "Which images will you supply and which should we find?", "price", "timing"),
  imageCount: prompt("images", "How many images should we include?", "price", "timing"),
  licences: prompt("images", "Who will arrange and pay for the image licences?", "price"),
  budgetAndRevisions: prompt("budget", "What is the budget and how many rounds of changes should we include?", "price"),
  budget: prompt("budget", "What is the budget for this work?", "price"),
  revisions: prompt("budget", "How many rounds of changes should we include?", "price", "timing"),
  hostingAndCopy: prompt("hostingAndCopy", "Who will arrange hosting and provide the final text?", "price", "timing"),
  hosting: prompt("hostingAndCopy", "Who will arrange hosting?", "price"),
  copy: prompt("hostingAndCopy", "Who will provide the final text?", "price", "timing"),
  signOff: prompt("signOff", "Who approves the site and what must work before they accept it?", "timing"),
  approver: prompt("signOff", "Who will approve the site?", "timing"),
  acceptanceCriteria: prompt("signOff", "What must work before the site can be accepted?", "timing"),
  style: prompt("style", "Can you share an example of the design you have in mind?"),
} as const

export type QuestionField = keyof typeof questionBank
export const fieldOrder: readonly QuestionField[] = Object.keys(questionBank) as QuestionField[]

export function isBankField(field: string): field is QuestionField {
  return Object.prototype.hasOwnProperty.call(questionBank, field)
}

// Keep an unfamiliar field visible and editable without putting an unchecked field label into client text.
export const otherFieldPrompt = prompt("other", "What should we clarify about this part of the website request?")
