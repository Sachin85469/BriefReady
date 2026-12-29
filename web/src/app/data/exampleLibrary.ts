import { SAMPLE_REQUEST_TEXT } from '../../contracts';

export type ExampleId =
  | 'walkthrough'
  | 'bakery'
  | 'clothing'
  | 'portfolio'
  | 'restaurant'
  | 'photography'
  | 'travel'
  | 'appointment'
  | 'conflicting';

export interface ExampleRequestItem {
  readonly id: ExampleId;
  /** True only for the documented public walkthrough fixture with F01/F03/F04. */
  readonly hasSampleAnalysis: boolean;
  /** Original fictional English client request — never auto-translated. */
  readonly text: string;
}

export const EXAMPLE_LIBRARY: readonly ExampleRequestItem[] = [
  {
    id: 'walkthrough',
    hasSampleAnalysis: true,
    text: SAMPLE_REQUEST_TEXT,
  },
  {
    id: 'bakery',
    hasSampleAnalysis: false,
    text: 'We run a neighbourhood bakery and need a simple website showing our daily menu and cake pre-order instructions. No online payments at launch. We already have a few phone photos of our loaves. Can you help tidy up the copy? Hoping to go live before the weekend rush.',
  },
  {
    id: 'clothing',
    hasSampleAnalysis: false,
    text: 'Need an online store for our small clothing label with size guides and lookbook pages. Start with around 25 items. Maybe add international shipping later if demand grows. Our photographer is shooting the summer line next week, so product images will be sent soon.',
  },
  {
    id: 'portfolio',
    hasSampleAnalysis: false,
    text: 'I am an independent architect looking for a calm portfolio website with six project case studies and an inquiry form. No blog or newsletter needed. I have project drawings ready, though the final written descriptions are still being drafted.',
  },
  {
    id: 'restaurant',
    hasSampleAnalysis: false,
    text: 'Our restaurant wants to replace a slow PDF menu with a fast mobile-friendly menu page, opening hours, directions and a private-dining inquiry form. No table booking system for launch. We will share the current menu prices after our chef finishes updating them.',
  },
  {
    id: 'photography',
    hasSampleAnalysis: false,
    text: 'I need a photography website to showcase wedding and portrait work with a clear booking inquiry page. Clients sometimes ask to buy prints, so maybe we can explore a print shop later. I will supply all portfolio images. Not sure about hosting costs yet.',
  },
  {
    id: 'travel',
    hasSampleAnalysis: false,
    text: 'We offer guided weekend trips and need a website listing four itineraries, packing tips and an inquiry button. No live seat availability or card checkout in version one. We have route photos, though we may need two header images found for us.',
  },
  {
    id: 'appointment',
    hasSampleAnalysis: false,
    text: 'Our dental clinic needs a clean website with services, practitioner profiles and an appointment request form. Automated SMS reminders would be nice later if the budget allows. We will provide doctor bios. Reception should approve final wording before launch.',
  },
  {
    id: 'conflicting',
    hasSampleAnalysis: false,
    text: 'Keep version one very minimal — five pages, no customer login and launch quickly. Actually, customers should be able to sign in to check their order status right away. Budget is flexible depending on what you recommend. We might also raise scope once our partner sees a draft.',
  },
];
