// FAQ chat content (written by our team, no AI). Shown in the Help page's FAQ chat; owners also see owner topics.
// Keep answers short and in line with the real rules (cancellation, reschedule, deposit, payouts…).
// Ids are stable: views and "Did this help?" counts are kept per id.

export type FaqAudience = 'everyone' | 'owner';

export interface FaqTopic {
  id: string;
  title: string;
  audience: FaqAudience;
  /** Only shown once customers can book (launch phase 2). */
  bookingsOnly?: boolean;
}

export interface FaqItem {
  id: string;
  topic: string;
  question: string;
  answer: string;
  /** Extra words people may type when searching. */
  keywords?: string;
  link?: { href: string; label: string };
}

export const FAQ_TOPICS: FaqTopic[] = [
  { id: 'booking', title: 'Booking a space', audience: 'everyone', bookingsOnly: true },
  { id: 'payments', title: 'Payments', audience: 'everyone', bookingsOnly: true },
  { id: 'cancel', title: 'Cancel & refunds', audience: 'everyone', bookingsOnly: true },
  { id: 'reschedule', title: 'Rescheduling', audience: 'everyone', bookingsOnly: true },
  { id: 'deposit', title: 'Deposit & damage', audience: 'everyone', bookingsOnly: true },
  { id: 'at-space', title: 'At the space', audience: 'everyone', bookingsOnly: true },
  { id: 'account', title: 'Account & privacy', audience: 'everyone' },
  { id: 'owner-listing', title: 'Listing your space', audience: 'owner' },
  { id: 'owner-bookings', title: 'Your bookings & payouts', audience: 'owner' },
];

export const FAQ_ITEMS: FaqItem[] = [
  // ---------------------------------------------------------------- booking
  {
    id: 'how-to-book',
    topic: 'booking',
    question: 'How do I book a space?',
    answer: 'Find a space, pick a date and a start time, choose how long you need and tick that you are responsible for damage. We hold the time for 10 minutes while you pay. After payment the booking is confirmed (or sent to the owner if the space approves each request).',
    keywords: 'reserve slot hold time',
    link: { href: '/spaces', label: 'Find a space' },
  },
  {
    id: 'slot-length',
    topic: 'booking',
    question: 'Why is the next slot not included in my booking?',
    answer: 'Each slot is 30 minutes and marks a start time. A 2-hour booking from 12:30 pm uses 12:30, 1:00, 1:30 and 2:00, and ends at 2:30 pm. The 2:30 slot is marked "ends" and stays free for the next person.',
    keywords: 'end time slot 2:30 duration',
  },
  {
    id: 'request-vs-instant',
    topic: 'booking',
    question: 'What is the difference between instant booking and a request?',
    answer: 'Instant spaces confirm your booking as soon as you pay. Other spaces send your paid booking to the owner, who answers within 24 hours (and at least 2 hours before the start). If they decline or do not answer, you get a full refund.',
    keywords: 'approve owner request pending awaiting',
  },
  {
    id: 'verified-badge',
    topic: 'booking',
    question: 'What does "Verified space" mean?',
    answer: 'Our team checked the owner’s ID and property documents and visited the space before it went live.',
    keywords: 'verified badge trust safe',
  },
  // ---------------------------------------------------------------- payments
  {
    id: 'payment-methods',
    topic: 'payments',
    question: 'How can I pay?',
    answer: 'You pay Elite Spaces securely by UPI or card (Razorpay). Never pay a space owner directly: all payments go through us.',
    keywords: 'upi card razorpay pay owner cash',
  },
  {
    id: 'payment-failed',
    topic: 'payments',
    question: 'My payment went through but the booking is not confirmed.',
    answer: 'A booking is confirmed only when Razorpay tells us the payment succeeded, which can take a minute. If your money was taken and the time was no longer free, you get a full refund automatically. Still stuck? Chat with our team.',
    keywords: 'payment failed pending deducted not confirmed',
  },
  {
    id: 'price',
    topic: 'payments',
    question: 'Why do prices differ by time of day?',
    answer: 'Spaces can cost differently in the morning, afternoon, evening and at weekends. Half-day and full-day packages apply automatically when they are cheaper. You always see the exact amount before you pay.',
    keywords: 'price cost evening weekend package half day',
  },
  // ---------------------------------------------------------------- cancel
  {
    id: 'cancel-how',
    topic: 'cancel',
    question: 'How do I cancel a booking?',
    answer: 'Open the booking in My bookings and tap "Cancel booking". You see exactly how much comes back before you confirm.',
    keywords: 'cancel booking',
    link: { href: '/bookings', label: 'Open My bookings' },
  },
  {
    id: 'cancel-refund',
    topic: 'cancel',
    question: 'How much do I get back if I cancel?',
    answer: 'It depends on the space’s rule. Flexible: full refund up to 24 hours before. Moderate: full refund up to 48 hours before, half up to 24 hours. Strict: full refund up to 7 days before. Razorpay’s small payment fee is not refunded when you cancel yourself.',
    keywords: 'refund money back policy flexible moderate strict fee',
  },
  {
    id: 'refund-time',
    topic: 'cancel',
    question: 'When will I receive my refund?',
    answer: 'We send refunds within minutes. Your bank or UPI app usually shows them within 5 to 7 working days.',
    keywords: 'refund when days bank',
  },
  {
    id: 'owner-cancel',
    topic: 'cancel',
    question: 'What if the space cancels or declines my booking?',
    answer: 'You get a full refund, including the payment fee.',
    keywords: 'owner declined cancelled by space',
  },
  // ---------------------------------------------------------------- reschedule
  {
    id: 'reschedule-how',
    topic: 'reschedule',
    question: 'Can I change the time of my booking?',
    answer: 'Yes, up to 24 hours before it starts. Tap "Reschedule" on the booking and pick a free time with the same length and price, within 7 days of the original date. You can reschedule a booking up to 2 times.',
    keywords: 'reschedule change time date move',
    link: { href: '/bookings', label: 'Open My bookings' },
  },
  {
    id: 'reschedule-missing',
    topic: 'reschedule',
    question: 'Why can’t I see the Reschedule button?',
    answer: 'Rescheduling closes 24 hours before the start, works only for confirmed bookings, and is possible at most 2 times per booking. If a request is waiting for the owner, you can withdraw it first.',
    keywords: 'reschedule button missing not showing',
  },
  {
    id: 'reschedule-approval',
    topic: 'reschedule',
    question: 'Does the owner have to approve my new time?',
    answer: 'Only at spaces where the owner approves bookings. They answer within 24 hours; until then your booking keeps its old time. If they decline or do not answer, nothing changes.',
    keywords: 'reschedule approve request owner',
  },
  // ---------------------------------------------------------------- deposit & damage
  {
    id: 'deposit',
    topic: 'deposit',
    question: 'What is the security deposit?',
    answer: 'A refundable amount (usually Rs 1,000) paid with your booking. It comes back 48 hours after your booking if there is no damage, or at once if you cancel. Razorpay’s small fee on it is not refunded.',
    keywords: 'deposit security refundable 1000',
  },
  {
    id: 'damage-claim',
    topic: 'deposit',
    question: 'The owner says I caused damage. What happens?',
    answer: 'Owners report damage to our team within 24 hours after your booking, never to you directly. If our team thinks it needs your answer, you see it on your booking and can accept or dispute it within 48 hours. Our team decides.',
    keywords: 'damage claim broken dispute',
  },
  {
    id: 'checkin-photos',
    topic: 'deposit',
    question: 'Should I take photos when I arrive?',
    answer: 'It helps. In the first 30 minutes of your booking you can add check-in photos on the booking page. Only our team sees them, and they protect you if there is a damage question later.',
    keywords: 'photos check-in arrive proof',
  },
  // ---------------------------------------------------------------- at the space
  {
    id: 'booking-code',
    topic: 'at-space',
    question: 'What do I show at the space?',
    answer: 'Your booking code (like ES-AB12CD) on the booking page. The space only gets your first name and this code.',
    keywords: 'code arrive entry show',
  },
  {
    id: 'key',
    topic: 'at-space',
    question: 'How do I get the key or get in?',
    answer: 'Once your booking is confirmed, its page shows "Key and entry": who to collect the key from and where. Trouble getting in? Chat with our team.',
    keywords: 'key entry gate caretaker',
  },
  {
    id: 'not-ready',
    topic: 'at-space',
    question: 'The space is not clean or not ready.',
    answer: 'Report it on the booking page from 15 minutes before to 30 minutes after the start, with 1 to 3 photos. Our team checks it and can refund you fully or partly.',
    keywords: 'dirty not clean not ready report problem',
  },
  {
    id: 'contact-owner',
    topic: 'at-space',
    question: 'How do I contact the space owner?',
    answer: 'For your safety and privacy, all contact goes through our team. Chat with us and we will reach the owner for you.',
    keywords: 'contact owner phone number call',
  },
  // ---------------------------------------------------------------- account
  {
    id: 'delete-account',
    topic: 'account',
    question: 'How do I delete my account?',
    answer: 'Go to Profile and settings and choose Delete account. You are signed out at once; signing in again within 14 days cancels it. After that your personal data and files are removed.',
    keywords: 'delete account remove data',
    link: { href: '/account', label: 'Profile and settings' },
  },
  {
    id: 'privacy',
    topic: 'account',
    question: 'What do you do with my data?',
    answer: 'We collect only what we need to run your bookings. Owners see only your first name and booking code. Read our privacy policy for details.',
    keywords: 'privacy data personal',
    link: { href: '/privacy', label: 'Privacy policy' },
  },
  {
    id: 'report-safety',
    topic: 'account',
    question: 'How do I report a safety problem?',
    answer: 'Use "Report a problem". Reports are confidential and reviewed quickly by our safety team.',
    keywords: 'safety harassment report unsafe',
    link: { href: '/report', label: 'Report a problem' },
  },
  // ---------------------------------------------------------------- owners: listing
  {
    id: 'owner-list',
    topic: 'owner-listing',
    question: 'How do I list my space?',
    answer: 'In your Space dashboard add a space, fill in Details, opening hours, your expected rates and photos, upload your verification documents, then tap "Send for review". You can change it only while it is a draft.',
    keywords: 'list add space new owner',
    link: { href: '/owner/studios', label: 'My spaces' },
  },
  {
    id: 'owner-review',
    topic: 'owner-listing',
    question: 'What happens after I send my space for review?',
    answer: 'Our verification team checks your documents and every detail and visits the space. Then it goes for final approval and goes live. If anything is needed, it comes back to you as a draft with the reasons.',
    keywords: 'review verification approval site visit',
  },
  {
    id: 'owner-change',
    topic: 'owner-listing',
    question: 'How do I change my space after it is live?',
    answer: 'Write to our team in "Messages with our team" on the space page and we will make the change for you.',
    keywords: 'edit change live locked update',
  },
  {
    id: 'owner-close',
    topic: 'owner-listing',
    question: 'I sold my space or stopped renting it.',
    answer: 'Use "Close a space" in your dashboard. It leaves search at once; bookings already made still go ahead. When it closes you get a closing statement with your earnings month by month.',
    keywords: 'close sold stop renting',
    link: { href: '/owner/close', label: 'Close a space' },
  },
  // ---------------------------------------------------------------- owners: bookings & payouts
  {
    id: 'owner-payouts',
    topic: 'owner-bookings',
    question: 'When do I get paid?',
    answer: 'Every Monday we pay you for the bookings of the previous week (Monday to Sunday), by bank transfer. Your dashboard shows each payout and its booking count.',
    keywords: 'payout paid money weekly bank',
    link: { href: '/owner/earnings', label: 'Earnings' },
  },
  {
    id: 'owner-requests',
    topic: 'owner-bookings',
    question: 'How do I answer booking and reschedule requests?',
    answer: 'Open Bookings → Requests. Approve or decline each one before the deadline shown; unanswered booking requests are declined automatically and the customer is refunded.',
    keywords: 'request approve decline reschedule',
    link: { href: '/owner/bookings', label: 'Bookings' },
  },
  {
    id: 'owner-cleaning',
    topic: 'owner-bookings',
    question: 'What if my space is not ready for a customer?',
    answer: 'Customers can report it with photos. If our team upholds the report, the customer is refunded and you are not paid for that booking. Use your cleaning time between bookings to keep it ready.',
    keywords: 'cleaning dirty report dispute',
  },
  {
    id: 'owner-damage',
    topic: 'owner-bookings',
    question: 'A customer damaged something. What do I do?',
    answer: 'Report it on the booking within 24 hours after it ends, with photos (and a bill if you have one). Our team handles it with the customer; any compensation is added to your weekly payout.',
    keywords: 'damage broken claim compensation',
  },
];

/** Topics and questions a visitor may see (owners also see owner topics; booking topics once bookings are open). */
export function faqFor(isOwner: boolean, bookingsOpen = true): { topics: FaqTopic[]; items: FaqItem[] } {
  const topics = FAQ_TOPICS.filter((t) => (t.audience === 'everyone' || isOwner) && (bookingsOpen || !t.bookingsOnly));
  const ids = new Set(topics.map((t) => t.id));
  return { topics, items: FAQ_ITEMS.filter((i) => ids.has(i.topic)) };
}
