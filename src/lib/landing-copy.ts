/** All wording on the public landing page. It must describe only what the product does today. */
export const LANDING_COPY = {
  meta: {
    title: "Skedjual — Online bookings for service businesses",
    description: "Give clients a booking page they can use any time. Skedjual sends the confirmations and reminders, and keeps your bookings, clients and team in one place.",
  },
  cta: "Request access",
  demo: "Try live demo",
  hero: {
    title: ["Your clients book.", "You just show up."],
    text: "Your own booking page, automatic confirmations and reminders, and every appointment in one place.",
    tour: "Take a closer look",
    alt: "The Skedjual Today screen, with the next client, today's appointments and bookings waiting to be confirmed",
    caption: "Real Skedjual screen, sample data",
  },
  today: { title: "Open it. Know your day.", text: "Who's next, what's waiting for you, and what's coming up. All on the first screen.", link: "Explore the live demo" },
  story: {
    kicker: "ONE BOOKING, START TO FINISH",
    title: ["From their phone", "to your day."],
    text: "No calls, no back and forth. This is what your clients see, and what you see.",
    steps: [
      { title: "They pick a time", text: "Clients open your link, choose a service and a person, and see which times are free.", image: "book-phone", alt: "A booking page on a phone, showing days and free times" },
      { title: "They get a ticket", text: "The details and a QR code to show on arrival. They can cancel from the same page.", image: "ticket-phone", alt: "A booking ticket on a phone, with the appointment details and a QR code" },
      { title: "You see it in Today", text: "The booking is in your day, with the client's name, service and number.", image: "today-phone", alt: "The Today screen on a phone, showing the next client" },
    ],
  },
  features: {
    kicker: "THE PLATFORM",
    title: ["All the moving parts.", "One calmer day."],
    text: "Built around the way service businesses actually work.",
    label: "Explore platform features",
    items: [
      { id: "bookings", label: "Bookings", title: "Every booking, already organized.", text: "Bookings are listed by day, with one clear next step for each: confirm, remind or mark done.", points: ["Clients book online, or you add them yourself", "Search by name, phone, email or booking code", "Services with a time, a date only, or no schedule"] },
      { id: "clients", label: "Clients", title: "Know who's walking in.", text: "Every booking builds the client's history, so their visits and spending stay together.", points: ["Visits and total spend for each client", "Bring your list in from a CSV file", "Search, edit and organize"] },
      { id: "team", label: "Your team", title: "The right people, seeing the right things.", text: "Add the people clients book with, and invite the ones who need to sign in. You choose what each can see.", points: ["Ready-made roles, or custom access", "Their own hours and services", "Limit anyone to one location"] },
      { id: "locations", label: "Locations", title: "More locations. Still one view.", text: "Each location keeps its own services, team and hours. You still see the whole business together.", points: ["Clients choose a location first", "Services grouped your way", "Filter your day by location"] },
    ],
  },
  audience: {
    kicker: "WHO IT'S FOR",
    title: ["If people book", "your time, it fits."],
    items: [
      { title: "Salons & spas", text: "Clients pick their stylist, and long appointments block the right amount of time.", examples: ["Colour & highlights", "Gel manicure", "Hot stone massage"] },
      { title: "Clinics", text: "Your front desk handles bookings and check-in, with only the access you give them.", examples: ["Consultation", "Follow-up visit", "Laser session"] },
      { title: "Studios", text: "Classes with limited places, instructors, attendance and session packages.", examples: ["Reformer pilates", "Beginner yoga", "Ten-class package"] },
      { title: "Trainers & coaches", text: "Share one link and let clients choose from the hours you want to work.", examples: ["Personal training", "Assessment", "Online coaching"] },
    ],
  },
  film: { title: "See it in 20 seconds.", play: "Play the film", label: "Skedjual launch film" },
  details: [
    { title: "Keep everyone in the loop.", text: "Clients get a confirmation and a reminder by email. Your team hears about new bookings too." },
    { title: "Flexible by nature.", text: "Set hours, durations and how many people can book at once, for each service." },
    { title: "Yours, not ours.", text: "Pick a look for your booking page and add your logo. Clients see your business, not ours." },
  ],
  how: {
    kicker: "GETTING STARTED",
    title: ["What happens after", "you request access."],
    steps: [
      { title: "Tell us who you are", text: "Your name, your business, and the email and password you'll sign in with." },
      { title: "We review it", text: "We look at every request ourselves. Once you're approved, you can sign in." },
      { title: "Share your link", text: "Add your services and hours, then send clients your booking page." },
    ],
  },
  faq: {
    title: "A few good questions.",
    items: [
      { q: "Can I keep my existing client list?", a: "Yes. Import your clients from a CSV file. When one of them books again, the booking joins their history." },
      { q: "Can my services have different schedules?", a: "Yes. Each service can have its own hours, and so can each person on your team. A service can also take a date only, or no schedule at all." },
      { q: "Can my team use the dashboard?", a: "Yes. Invite people by email from Settings, and choose which pages and locations each of them can see." },
      { q: "Do my clients need an account or an app?", a: "No. They open your link in any browser, pick a time and leave their details." },
      { q: "Can I try it before I ask for access?", a: "Yes. The live demo is the real dashboard with a sample business, and it needs no sign-up." },
    ],
  },
  closing: { title: ["Your next booking", "could book itself."], text: "Send a request, and we'll review it and open your account.", question: "Have a question? Let's talk." },
} as const;
